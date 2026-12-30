// Demo mode: a past call, replayed as if it were live. It needs no API key and works at any time.
//
// The audio is EarningsCall's public demo stream. The transcript was made from that audio by the
// same software that transcribes live calls, and is stored in public/demo/live-transcript.json.
// The only change made by hand is the spelling of names of people and firms.
// Its messages have the shape of the real API's, so everything after this file is the same code
// for the demo and for a live call.

import { addMessage, EMPTY_TRANSCRIPT } from './liveTranscript.js'

const SEGMENT_SECONDS = 6
// On a live call, a segment's text is ready about 2 seconds after its last word...
const TEXT_DELAY_SECONDS = 2
// ...while the listener hears the audio about 18 seconds late, because the player keeps a buffer.
// So on a live call, the text is ahead of the sound.
const AUDIO_DELAY_SECONDS = 18
const RETRY_MS = 3_000

// The call in the demo stream, in the format of GET /live.
export const DEMO_EVENT = {
  exchange: 'NASDAQ',
  symbol: 'AAPL',
  year: 2025,
  quarter: 4,
  company_name: 'Apple Inc.',
  event_date: '2025-10-30T17:00:00-04:00',
  streaming_url: 'https://earningscall.biz/live-demo/dynamic-playlist/playlist.m3u8',
  live_transcript: null,
}

/** The message a live call would send for segments `from` up to, but not including, `to`. */
export function demoMessage(recording, from, to, streamStartedAt) {
  const known = recording.names.filter((change) => change.after_segment < to)
  return {
    status: to === recording.segments.length ? 'ended' : 'active',
    next_cursor: to,
    stream_started_at: streamStartedAt,
    speakers: known.length ? known[known.length - 1].speakers : {},
    segments: recording.segments.slice(from, to),
  }
}

/** Does what followLiveTranscript() does, with the recorded call. */
export function followDemoTranscript(onChange) {
  const streamStartedAt = Date.now() / 1000 - AUDIO_DELAY_SECONDS
  let transcript = EMPTY_TRANSCRIPT
  let timer

  const replay = (recording) => {
    const sent = transcript.segments.length
    const elapsed = Date.now() / 1000 - streamStartedAt - TEXT_DELAY_SECONDS
    const ready = Math.min(Math.floor(elapsed / SEGMENT_SECONDS), recording.segments.length)
    if (ready > sent) {
      transcript = addMessage(transcript, demoMessage(recording, sent, ready, streamStartedAt))
      onChange(transcript, 'demo')
    }
    if (ready === recording.segments.length) clearInterval(timer)
  }

  const canceled = new AbortController()
  const load = async () => {
    try {
      const url = `${import.meta.env.BASE_URL}demo/live-transcript.json`
      const response = await fetch(url, { signal: canceled.signal })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const recording = await response.json()
      replay(recording)
      timer = setInterval(() => replay(recording), 500)
    } catch (error) {
      if (canceled.signal.aborted) return
      console.warn('Could not load the demo transcript. Trying again.', error)
      onChange(transcript, 'offline')
      timer = setTimeout(load, RETRY_MS)
    }
  }
  load()

  return () => {
    canceled.abort()
    clearTimeout(timer)
    clearInterval(timer)
  }
}
