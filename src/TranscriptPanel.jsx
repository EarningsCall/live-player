import { memo, useEffect, useMemo, useRef, useState } from 'react'
import { followDemoTranscript } from './demo'
import { EMPTY_TRANSCRIPT, followLiveTranscript } from './liveTranscript'
import { formatTime, toBlocks } from './blocks'
import ExperimentalBadge from './ExperimentalBadge'

const COLORS = ['#60a5fa', '#34d399', '#fbbf24', '#f472b6', '#a78bfa', '#fb923c', '#22d3ee', '#a3e635']
const colorOf = (speaker) => COLORS[(speaker - 1) % COLORS.length]

const CONNECTION_TEXT = {
  demo: 'Demo: replaying a past call',
  push: 'Live over WebSocket',
  polling: 'Live, polling every 3 seconds',
  offline: 'Connection lost. Trying again...',
  unavailable: 'No transcript available',
}
const STATUS_TEXT = { ended: 'The call has ended', failed: 'The live transcript stopped early' }

/** `heardRef.current(streamStartedAt)` says how far into the call the listener is, in seconds. */
export default function TranscriptPanel({ event, demo, heardRef }) {
  const [transcript, setTranscript] = useState(EMPTY_TRANSCRIPT)
  const [connection, setConnection] = useState(demo ? 'demo' : 'polling')
  const [heard, setHeard] = useState(null)
  const [following, setFollowing] = useState(true)
  const scroller = useRef(null)
  const links = event.live_transcript

  useEffect(() => {
    if (!demo && !links) return undefined
    const onChange = (nextTranscript, nextConnection) => {
      setTranscript(nextTranscript)
      setConnection(nextConnection)
    }
    return demo ? followDemoTranscript(onChange) : followLiveTranscript(links, onChange)
  }, [demo, links])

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

  if (!demo && !links) {
    return <p className="notice">This call has no live transcript. You can still listen to it.</p>
  }

  return (
    <div className="call">
      <section className="transcript" aria-label="Live transcript">
        <div className="transcript-header">
          <div className="transcript-title">
            <h2>Live transcript</h2>
            {(demo || links.experimental) && <ExperimentalBadge note={links?.note} />}
          </div>
          <span className={`connection ${connection}`}>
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

      <aside className="side">
        <Speakers transcript={transcript} />
        <LastMessage message={transcript.lastMessage} />
      </aside>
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

// The first message to someone who joins late holds the whole call, so write it out only when asked.
const LastMessage = memo(function LastMessage({ message }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="message" onToggle={({ currentTarget }) => setOpen(currentTarget.open)}>
      <summary>Last message from the API</summary>
      {open && <pre>{JSON.stringify(message, null, 2)}</pre>}
    </details>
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
