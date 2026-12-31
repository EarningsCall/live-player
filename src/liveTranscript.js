// Follow the live transcript of a call. No dependencies: copy this file into your own app.
//
//   const stop = followLiveTranscript(event.live_transcript, (transcript) => render(transcript))
//
// `event` is one of the events that GET https://api.earningscall.dev/v4/live returns.
//
// New text arrives about every 6 seconds. There are two ways to get it, and this uses both:
//   - Polling: GET poll_url?cursor=N returns everything from segment N on. It always works.
//   - WebSocket: the server sends each segment as soon as it is ready. It is faster, but a
//     message can get lost, so we keep polling slowly to fill any gap.

const POLL_MS = 3_000
const POLL_WHILE_PUSHING_MS = 15_000
const RECONNECT_MS = 5_000
const POLL_TIMEOUT_MS = 10_000
// A call can have links and still never have a transcript. After this long without one, ask less often.
const NO_TRANSCRIPT_AFTER_MS = 180_000
const UNAVAILABLE_RETRY_MS = 30_000

export const EMPTY_TRANSCRIPT = {
  status: 'waiting', // then 'active', and 'ended' or 'failed' when the call is over
  streamStartedAt: null, // when the audio stream began, in seconds since 1970
  speakers: {}, // { "1": { name: "Tim Cook", title: "CEO" } }
  segments: [], // [{ segment_index: 0, words: [{ w: "Good", start: 1.2, end: 1.4, speaker: 1 }] }]
}

export const isOver = (transcript) => transcript.status === 'ended' || transcript.status === 'failed'

/** Add one message to the transcript. Polling and the WebSocket send the same shape. */
export function addMessage(transcript, message) {
  // By number, because a segment can arrive twice, or late.
  const segments = new Map(transcript.segments.map((segment) => [segment.segment_index, segment]))
  message.segments.forEach((segment) => segments.set(segment.segment_index, segment))

  return {
    status: isOver(transcript) ? transcript.status : message.status,
    streamStartedAt: message.stream_started_at ?? transcript.streamStartedAt,
    // Always the full list, so replace the old one. A name can appear after the person has
    // started to speak, and it can change.
    speakers: message.speakers ?? {},
    segments: [...segments.values()].sort((a, b) => a.segment_index - b.segment_index),
  }
}

/** The first segment we don't have yet. Asking for it also fills any gap. */
export function nextCursor(transcript) {
  const gap = transcript.segments.findIndex((segment, position) => segment.segment_index !== position)
  return gap === -1 ? transcript.segments.length : gap
}

/**
 * Calls `onChange(transcript, connection)` after every answer from the server. `transcript` is
 * everything said so far, not only what is new, and sometimes nothing is new.
 *
 * `connection` is 'push', 'polling', 'offline' (we cannot reach the server) or 'unavailable' (the
 * server has no transcript for this call). Returns a function that stops everything.
 */
export function followLiveTranscript(links, onChange) {
  let transcript = EMPTY_TRANSCRIPT
  let pushing = false
  let offline = false
  let unavailable = false
  let stopped = false
  let count = 0 // numbers our questions and the server's pushes, in the order they were sent
  let newest = 0 // the highest number that we have an answer for
  const startedAt = Date.now()
  let socket
  let pollTimer
  let reconnectTimer

  const report = () => {
    onChange(transcript, offline ? 'offline' : unavailable ? 'unavailable' : pushing ? 'push' : 'polling')
  }

  const receive = (message, number) => {
    offline = false
    unavailable = false
    // A slow answer can arrive after a newer one. Its segments are still good, but its names are old.
    // If it says that the call is over, its names are the final ones.
    const isLate = number < newest && !isOver(message)
    newest = Math.max(newest, number)
    transcript = addMessage(transcript, isLate ? { ...message, speakers: transcript.speakers } : message)
    report()
  }

  const pollIn = (milliseconds) => {
    clearTimeout(pollTimer)
    if (!stopped) pollTimer = setTimeout(poll, milliseconds)
  }

  // #region poll
  const poll = async () => {
    count += 1
    const number = count
    try {
      const response = await fetch(`${links.poll_url}?cursor=${nextCursor(transcript)}`, {
        signal: AbortSignal.timeout(POLL_TIMEOUT_MS),
      })
      // 404 means that there is no transcript. Before the first words that is normal. Later it means
      // that this call has none, or that the one we were following is gone.
      if (!response.ok && response.status !== 404) throw new Error(`HTTP ${response.status}`)
      const message = response.ok ? await response.json() : null
      if (stopped) return
      offline = false
      if (message) {
        receive(message, number)
      } else {
        unavailable = transcript.segments.length > 0 || Date.now() - startedAt > NO_TRANSCRIPT_AFTER_MS
        report()
      }
      // Stop only when a poll itself says that the call is over: that answer has every segment we
      // were missing. An older answer can arrive after the WebSocket has already said so.
      if (message && isOver(message)) return stop()
    } catch (error) {
      if (stopped) return
      console.warn('Could not get the live transcript. Trying again.', error)
      offline = true
      report()
    }
    const pushIsEnough = pushing && !offline && !isOver(transcript)
    pollIn(unavailable ? UNAVAILABLE_RETRY_MS : pushIsEnough ? POLL_WHILE_PUSHING_MS : POLL_MS)
  }
  // #endregion

  // #region websocket
  const connect = () => {
    socket = new WebSocket(links.websocket_url)
    socket.onopen = () => {
      socket.send(JSON.stringify({ action: links.websocket_action, op: 'subscribe', token: links.token }))
    }
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data)
      if (message.segments) {
        count += 1
        receive(message, count)
        if (isOver(transcript)) pollIn(0)
      } else if (message.subscribed) {
        // `push` says if segments will really be sent. If not, we just keep polling.
        pushing = message.push
        pollIn(0) // get what was said between our last poll and now
      } else if (message.status === 'error') {
        socket.close() // too early: the call has no transcript yet. onclose tries again.
      }
    }
    // Normal on a long call: the server closes every connection after 2 hours.
    socket.onclose = () => {
      if (stopped) return
      pushing = false
      pollIn(0)
      reconnectTimer = setTimeout(connect, unavailable ? UNAVAILABLE_RETRY_MS : RECONNECT_MS)
    }
  }
  // #endregion

  const stop = () => {
    stopped = true
    clearTimeout(pollTimer)
    clearTimeout(reconnectTimer)
    socket.close()
  }

  connect()
  poll()
  return stop
}
