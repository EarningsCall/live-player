import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { clearCalls, dropConnection, getCalls, isConnectionDown, recordCalls, shortUrl, toCurl } from '../src/teach/calls.js'

const LIVE = 'https://api.earningscall.dev/v4/live'
const POLL = 'https://earningscall.biz/a3/live-transcript/abcdefghijklmnop'
const words = (count, from = 0) => Array.from({ length: count }, (_, i) => ({ segment_index: from + i, words: [] }))

let page
let answer
const settle = () => new Promise((resolve) => { setImmediate(resolve) })
const get = async (url, headers) => {
  const response = await page.fetch(url, headers && { headers })
  await settle()
  return response
}
class FakeSocket extends EventTarget {
  constructor(url) { super(); this.url = url }
  send() {}
  close() { this.dispatchEvent(Object.assign(new Event('close'), { code: 1005 })) }
  receive(body) { this.dispatchEvent(Object.assign(new Event('message'), { data: JSON.stringify(body) })) }
}
const titles = () => getCalls().map(({ title, status, count }) => `${title} ${status} x${count}`)

beforeEach(() => {
  clearCalls()
  answer = { status: 200, body: {} }
  page = {
    fetch: async (url) => new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'x-request-id': `id of ${url}` } }),
    WebSocket: FakeSocket,
  }
  recordCalls(page)
})
afterEach(() => mock.timers.reset())

test('a row is the request that was sent and the answer that came back', async () => {
  answer.body = { events: [{ symbol: 'AAPL' }] }
  const response = await get(LIVE, { 'x-api-key': 'demo' })
  assert.deepEqual(await response.json(), answer.body) // the app can still read it
  const [row] = getCalls()
  assert.deepEqual(row.request, { method: 'GET', url: LIVE, headers: { 'x-api-key': 'demo' } })
  assert.deepEqual(row.response, { status: 200, headers: { 'x-request-id': `id of ${LIVE}` }, body: answer.body })
  assert.equal(row.summary, '1 live call')
  assert.equal(toCurl(row.request), `curl -H 'x-api-key: demo' '${LIVE}'`)
})

test('the API key of a visitor is never stored', async () => {
  await get(LIVE, { 'x-api-key': 'SECRET' })
  assert.ok(!JSON.stringify(getCalls()).includes('SECRET'))
  assert.equal(toCurl(getCalls()[0].request), `curl -H 'x-api-key: YOUR_API_KEY' '${LIVE}'`)
})

test('requests to other companies are not listed', async () => {
  await get('https://us.i.posthog.com/i/v0/e/')
  await get('https://notearningscall.biz/')
  assert.equal(getCalls().length, 0)
})

test('polls share a row, but the first answer and a new kind of result get their own', async () => {
  answer.body = { status: 'active', next_cursor: 5, segments: words(5) }
  await get(`${POLL}?cursor=0`)
  answer.body = { status: 'active', next_cursor: 5, segments: [] }
  await get(`${POLL}?cursor=5`)
  answer.body = { status: 'active', next_cursor: 6, segments: words(1, 5) }
  await get(`${POLL}?cursor=5`)
  answer = { status: 404, body: {} }
  await get(`${POLL}?cursor=6`)
  assert.deepEqual(titles(), ['GET poll_url?cursor=0 200 x1', 'GET poll_url?cursor=5 200 x2', 'GET poll_url?cursor=6 404 x1'])
})

test('a new name and the end of the call get a row', async () => {
  answer.body = { status: 'active', next_cursor: 1, segments: words(1), speakers: {} }
  await get(`${POLL}?cursor=0`)
  answer.body = { status: 'active', next_cursor: 2, segments: words(1, 1), speakers: { 3: { name: 'Tim Cook' } } }
  await get(`${POLL}?cursor=1`)
  answer.body = { status: 'ended', next_cursor: 2, segments: [], speakers: { 3: { name: 'Tim Cook' } } }
  await get(`${POLL}?cursor=2`)
  const summaries = getCalls().map(({ title, summary }) => `${title}: ${summary}`)
  assert.deepEqual(summaries.slice(1), ['speakers["3"].name: Speaker 3 is now Tim Cook', '"status": "ended": polling stops'])
})

test('a slow poll does not make an old name look new', async () => {
  const token = 'another-call-1234'
  const named = (name) => ({ status: 'active', next_cursor: 1, segments: words(1), speakers: { 3: { name } } })
  let finish
  page = {
    fetch: () => new Promise((resolve) => { finish = (body) => resolve(new Response(JSON.stringify(body))) }),
    WebSocket: FakeSocket,
  }
  recordCalls(page)
  const socket = new page.WebSocket('wss://earningscall.biz/websocket')
  socket.send(JSON.stringify({ op: 'subscribe', token }))
  socket.receive(named('Speaker three'))

  const poll = get(`https://earningscall.biz/a3/live-transcript/${token}?cursor=0`)
  socket.receive(named('Tim Cook'))
  finish(named('Speaker three')) // asked before the push, and answered after it
  await poll
  socket.receive(named('Tim Cook'))
  const changes = getCalls().filter(({ part }) => part === 'Speakers').map(({ summary }) => summary)
  assert.deepEqual(changes, ['Speaker three is now Tim Cook'])
})

test('dropping the connection fails the polls and closes the socket, for a while', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  const socket = new page.WebSocket('wss://earningscall.biz/websocket')
  let closed = false
  socket.addEventListener('close', () => { closed = true })
  dropConnection(10_000)
  assert.ok(closed)
  assert.ok(isConnectionDown())
  await assert.rejects(page.fetch(`${POLL}?cursor=5`), TypeError)
  assert.ok((await page.fetch(LIVE)).ok) // Only the transcript is cut off.
  mock.timers.tick(10_000)
  assert.ok(!isConnectionDown())
  assert.ok((await page.fetch(`${POLL}?cursor=5`)).ok)
})

test('a second drop lasts as long as the first, also when the first is not over', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  dropConnection(10_000)
  mock.timers.tick(6_000)
  dropConnection(10_000)
  mock.timers.tick(6_000) // The first drop would have ended by now.
  await assert.rejects(page.fetch(POLL), TypeError)
  mock.timers.tick(4_000)
  assert.ok((await page.fetch(POLL)).ok)
})

test('the socket shows what was sent and received', () => {
  const socket = new page.WebSocket('wss://earningscall.biz/websocket')
  socket.dispatchEvent(new Event('open'))
  socket.send(JSON.stringify({ action: 'live-transcript', op: 'subscribe', token: 'abc' }))
  socket.receive({ subscribed: true, push: false })
  socket.receive({ status: 'error', message: 'Unknown token' })
  assert.deepEqual(getCalls().map(({ summary, ok }) => [summary, ok]), [
    ['connected', true], ['"op": "subscribe"', true], ['"push": false', true], ['Unknown token', false],
  ])
})

test('a long token is shortened on the screen', () => {
  assert.equal(shortUrl(`${POLL}?cursor=5`), 'https://earningscall.biz/a3/live-transcript/abcdefgh...?cursor=5')
  assert.equal(shortUrl(LIVE), LIVE)
})
