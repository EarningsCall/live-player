import { followLiveTranscript } from '../src/liveTranscript.js'

const API_KEY = 'demo' // works at any time, with one call that is always live

const response = await fetch('https://api.earningscall.dev/v4/live', { headers: { 'x-api-key': API_KEY } })
const { events } = await response.json()
const event = events.find((candidate) => candidate.live_transcript)
if (!event) throw new Error('No call is live now')

let next = 0 // the first segment that is not printed yet
const stop = followLiveTranscript(event.live_transcript, (transcript) => {
  const nameOf = (number) => transcript.speakers[number]?.name ?? (number ? `Speaker ${number}` : 'Unknown speaker')
  // `transcript` is everything said so far, so print only the segments that are new.
  for (const { segment_index, words } of transcript.segments.slice(next)) {
    if (segment_index !== next) break // One is missing. It comes with a later answer.
    next += 1
    const lines = []
    words.forEach(({ w, speaker }, index) => {
      // Start a new line when the speaker changes, which can be in the middle of a segment.
      if (index === 0 || speaker !== words[index - 1].speaker) lines.push(`${nameOf(speaker)}:`)
      lines[lines.length - 1] += ` ${w}`
    })
    lines.forEach((line) => console.log(line))
  }
})
