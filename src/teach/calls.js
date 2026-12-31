// Records the calls that this page really makes to EarningsCall, so that the page can show them.
//
// It wraps the browser's own fetch and WebSocket. So the example code in src/ has no logging in it,
// and a row in the log is a request that was sent, not a description of one.

const MAX_ROWS = 200
const OUR_HOSTS = /(^|\.)earningscall\.(biz|dev)$/
const READABLE_HEADERS = ['x-ratelimit-remaining', 'x-request-id', 'retry-after']

let rows = []
let nextId = 1
let connectionIsDown = false
let restoreTimer
let lastSpeakers = {} // { token, names, number }
let count = 0 // numbers the polls and the pushes, in the order they were sent
const openSockets = new Set()
const listeners = new Set()

export const getCalls = () => rows
export const isConnectionDown = () => connectionIsDown
export const subscribe = (listener) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
const publish = (nextRows) => {
  rows = nextRows.slice(-MAX_ROWS)
  listeners.forEach((listener) => listener())
}
export const clearCalls = () => publish([])

/**
 * Add a row: { part, title, summary, status, ok, request, response }.
 *
 * A call that repeats with the same result has a `group`. It updates its row and counts up, because
 * an hour of polling would otherwise be more than a thousand rows.
 */
export function addCall(call) {
  const row = { ok: true, ...call, at: new Date(), count: 1 }
  // Never look back past a row that says the connection was dropped or came back.
  const from = rows.findLastIndex((earlier) => earlier.divider) + 1
  const index = call.group ? rows.findIndex((earlier, i) => i >= from && earlier.group === call.group) : -1
  if (index === -1) return publish([...rows, { ...row, id: nextId++ }])
  return publish(rows.with(index, { ...row, id: rows[index].id, count: rows[index].count + 1 }))
}

const isOurs = (url) => OUR_HOSTS.test(new URL(url).hostname)
const isTranscript = (url) => new URL(url).pathname.includes('/live-transcript/')
const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`

/** The headers as we may show them. The visitor's key is replaced here, before anything is stored. */
const safeHeaders = (headers = {}) => Object.fromEntries(Object.entries(headers).map(
  ([name, value]) => [name, name === 'x-api-key' && value !== 'demo' ? 'YOUR_API_KEY' : value],
))

const describeAnswer = ({ url, headers }, status, body) => {
  const { pathname, search } = new URL(url)
  if (pathname.endsWith('/live')) {
    return {
      part: 'Calls',
      title: `GET ${pathname}`,
      summary: body?.events ? plural(body.events.length, 'live call') : body?.error,
      group: `live ${status} ${headers['x-api-key']}`,
    }
  }
  const segments = body?.segments
  return {
    part: 'Transcript',
    title: `GET poll_url${search}`,
    summary: segments
      ? segments.length ? `${plural(segments.length, 'new segment')}, next_cursor ${body.next_cursor}` : 'nothing new'
      : status === 404 ? 'no transcript yet' : undefined,
    // Keep a row for each answer that brings more than usual: the first one, and the one that
    // catches up after a lost connection.
    group: segments?.length > 1 ? undefined : `poll ${status}`,
  }
}

/** Polls and the WebSocket send the same messages. Give a row to a new name, and to the end. */
const addChanges = (token, message, number) => {
  const names = message.speakers ?? {}
  const over = message.status === 'ended' || message.status === 'failed'
  const before = lastSpeakers.token === token ? lastSpeakers : null
  // A slow poll can finish after a newer push, with older names. The names at the end are final.
  if (!before || number > before.number || over) {
    lastSpeakers = { token, names, number }
    Object.entries(before ? names : {}).forEach(([speaker, { name }]) => {
      const old = before.names[speaker]?.name ?? `Speaker ${speaker}`
      if (old !== name) addCall({ part: 'Speakers', title: `speakers["${speaker}"].name`, summary: `${old} is now ${name}` })
    })
  }
  if (over) {
    addCall({ part: 'Transcript', title: `"status": "${message.status}"`, summary: 'polling stops', group: 'over' })
  }
}

/** Start recording. `target` is `window`; a test can pass its own. */
export function recordCalls(target = globalThis) {
  const { fetch: realFetch, WebSocket: RealWebSocket } = target

  target.fetch = async (url, options = {}) => {
    if (!isOurs(url)) return realFetch.call(target, url, options)
    const request = { method: 'GET', url, headers: safeHeaders(options.headers) }
    const failed = (reason) => addCall({
      ...describeAnswer(request), request, ok: false, status: 'failed', summary: reason, group: `failed ${new URL(url).pathname}`,
    })
    if (connectionIsDown && isTranscript(url)) {
      failed('no connection')
      throw new TypeError('The connection was dropped with the button on this page')
    }
    count += 1
    const number = count
    let response
    try {
      response = await realFetch.call(target, url, options)
    } catch (error) {
      failed(error.message)
      throw error
    }
    const headers = Object.fromEntries(READABLE_HEADERS.filter((name) => response.headers.has(name))
      .map((name) => [name, response.headers.get(name)]))
    // Read a copy, and don't make the app wait for it. Some answers, such as a 404, have no JSON.
    response.clone().json().catch(() => null).then((body) => {
      const { status, ok } = response
      addCall({ ...describeAnswer(request, status, body), request, status, ok, response: { status, headers, body } })
      if (body?.segments) addChanges(new URL(url).pathname.split('/').pop(), body, number)
    })
    return response
  }

  target.WebSocket = class extends RealWebSocket {
    constructor(url, protocols) {
      super(url, protocols)
      if (!isOurs(url)) return
      const part = 'Transcript'
      openSockets.add(this)
      this.addEventListener('open', () => addCall({ part, title: 'WebSocket', summary: 'connected', status: 'open', request: { url } }))
      this.addEventListener('close', ({ code }) => {
        openSockets.delete(this)
        addCall({ part, title: 'WebSocket', summary: `code ${code}`, status: 'closed', ok: !connectionIsDown, group: 'socket closed' })
      })
      this.addEventListener('message', ({ data }) => {
        const body = JSON.parse(data)
        const pushed = body.segments
        addCall({
          part,
          title: 'WebSocket received',
          summary: pushed ? plural(pushed.length, 'pushed segment') : 'push' in body ? `"push": ${body.push}` : body.message,
          ok: body.status !== 'error',
          response: { body },
          group: pushed ? 'pushed' : undefined,
        })
        if (pushed) {
          count += 1
          addChanges(this.token, body, count)
        }
      })
      if (connectionIsDown) this.close()
    }

    send(data) {
      super.send(data)
      const body = JSON.parse(data)
      this.token = body.token
      addCall({ part: 'Transcript', title: 'WebSocket sent', summary: `"op": "${body.op}"`, request: { url: this.url, body } })
    }
  }
}

/** Cut the transcript's connection, to show how the app recovers. Nothing else is touched. */
export function dropConnection(milliseconds) {
  connectionIsDown = true
  addCall({ divider: true, ok: false, title: `You dropped the connection for ${milliseconds / 1000} seconds` })
  openSockets.forEach((socket) => socket.close())
  clearTimeout(restoreTimer) // from an earlier drop, which would end this one too soon
  restoreTimer = setTimeout(() => {
    connectionIsDown = false
    addCall({ divider: true, title: 'The connection is back. The next poll asks for what was missed.' })
  }, milliseconds)
}

/** The token of a call is long, and only its start matters to a reader. */
export const shortUrl = (url) => url.replace(/\/([A-Za-z0-9]{8})[A-Za-z0-9_-]{8,}(?=[/?]|$)/g, '/$1...')

export const toCurl = ({ url, headers = {} }) => [
  'curl', ...Object.entries(headers).map(([name, value]) => `-H '${name}: ${value}'`), `'${url}'`,
].join(' ')
