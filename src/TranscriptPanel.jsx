import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { EMPTY_TRANSCRIPT, followLiveTranscript } from './liveTranscript'
import { formatTime, toBlocks } from './blocks'
import ExperimentalBadge from './ExperimentalBadge'
import Part from './teach/Part'

const COLORS = ['#60a5fa', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#22d3ee', '#a3e635']
const colorOf = (speaker) => COLORS[(speaker - 1) % COLORS.length]

const CONNECTION_TEXT = {
  push: 'Live over WebSocket',
  polling: 'Live, polling every 3 seconds',
  offline: 'Connection lost. Trying again...',
  unavailable: 'No transcript available',
}
const CODE = [
  ['Follow a call', 'follow'],
  ['Poll', 'poll'],
  ['WebSocket', 'websocket'],
  ['Highlight the word', 'heard'],
]
const STATUS_TEXT = { ended: 'The call has ended', failed: 'The live transcript stopped early' }

/** `heardRef.current(streamStartedAt)` says how far into the call the listener is, in seconds. */
export default function TranscriptPanel({ event, heardRef }) {
  const [transcript, setTranscript] = useState(EMPTY_TRANSCRIPT)
  const [connection, setConnection] = useState('polling')
  const [heard, setHeard] = useState(null)
  const [following, setFollowing] = useState(true)
  const scroller = useRef(null)
  const links = event.live_transcript

  // #region follow
  useEffect(() => {
    if (!links) return undefined
    // This returns the function that stops, and React calls it when the listener leaves the call.
    return followLiveTranscript(links, (nextTranscript, nextConnection) => {
      setTranscript(nextTranscript)
      setConnection(nextConnection)
    })
  }, [links])
  // #endregion

  useEffect(() => {
    const timer = setInterval(() => setHeard(heardRef.current(transcript.streamStartedAt)), 200)
    return () => clearInterval(timer)
  }, [heardRef, transcript.streamStartedAt])

  const blocks = useMemo(() => toBlocks(transcript.segments), [transcript.segments])

  useEffect(() => {
    if (following) scroller.current?.scrollTo({ top: scroller.current.scrollHeight })
  }, [blocks, following])

  const onScroll = ({ currentTarget: box }) => {
    setFollowing(box.scrollHeight - box.scrollTop - box.clientHeight < 60)
  }

  if (!links) {
    return <p className="notice">This call has no live transcript. You can still listen to it.</p>
  }

  return (
    <div className="call">
      <Part name="Transcript" says={<><code>poll_url?cursor=N</code>, and a WebSocket</>} code={CODE}>
        <section className="transcript" aria-label="Live transcript">
          <div className="transcript-header">
            <div className="transcript-title">
              <h2>Live transcript</h2>
              {links.experimental && <ExperimentalBadge note={links.note} />}
            </div>
            <span className={`connection ${connection}`} role="status">
              {STATUS_TEXT[transcript.status] ?? CONNECTION_TEXT[connection]}
            </span>
          </div>
          <div className="transcript-text" ref={scroller} onScroll={onScroll} tabIndex={0}>
            {blocks.length === 0 && (
              <p className="waiting">
                {connection === 'unavailable'
                  ? 'This call may have no transcript. You can still listen to it.'
                  : 'Waiting for the first words...'}
              </p>
            )}
            {blocks.map((block) => {
              const start = block.words[0].start
              const end = block.words[block.words.length - 1].end
              // Only the paragraph being heard gets the exact time, so only that one draws again.
              const progress = heard === null || heard >= end ? 'heard' : heard < start ? 'ahead' : heard
              return (
                <Block
                  key={start}
                  words={block.words}
                  speaker={block.speaker}
                  startsTurn={block.startsTurn}
                  name={transcript.speakers[block.speaker]?.name}
                  title={transcript.speakers[block.speaker]?.title}
                  progress={progress}
                />
              )
            })}
          </div>
          {!following && (
            <button type="button" className="jump" onClick={() => setFollowing(true)}>Jump to latest</button>
          )}
        </section>
      </Part>

      <Part name="Speakers" says={<><code>speakers[n].name</code>, which can change during the call</>}>
        <Speakers transcript={transcript} />
      </Part>
    </div>
  )
}

const Block = memo(function Block({ words, speaker, startsTurn, name, title, progress }) {
  const text = typeof progress === 'number'
    ? words.map((word, index) => (
      <span key={index} className={progress < word.start ? 'ahead' : progress < word.end ? 'now' : undefined}>
        {word.w}{' '}
      </span>
    ))
    : words.map((word) => word.w).join(' ')

  return (
    <div className="block">
      {startsTurn && (
        <p className="speaker" style={speaker && { color: colorOf(speaker) }}>
          {name ?? (speaker ? `Speaker ${speaker}` : 'Unknown speaker')}
          {title && <span className="speaker-title">{title}</span>}
        </p>
      )}
      <p className={progress === 'ahead' ? 'ahead' : undefined}>
        <time>{formatTime(words[0].start)}</time>
        {text}
      </p>
    </div>
  )
})

function Speakers({ transcript }) {
  const numbers = useMemo(() => {
    const seen = new Set()
    transcript.segments.forEach(({ words }) => words.forEach(({ speaker }) => speaker && seen.add(speaker)))
    return [...seen].sort((a, b) => a - b)
  }, [transcript.segments])

  return (
    <section className="speakers">
      <h2>Speakers</h2>
      {numbers.length === 0 && <p className="waiting">Nobody identified yet.</p>}
      <ul>
        {numbers.map((number) => (
          <li key={number}>
            <span className="number" style={{ backgroundColor: colorOf(number) }}>{number}</span>
            <span>
              {transcript.speakers[number]?.name ?? `Speaker ${number}`}
              <small>{transcript.speakers[number]?.title}</small>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
