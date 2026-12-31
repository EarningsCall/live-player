import { useEffect, useRef, useState } from 'react'
import example from '../../examples/print-transcript.js?raw'
import liveTranscript from '../liveTranscript.js?raw'
import CopyButton from './CopyButton'

const MAX_LINES = 300
// The example imports the file from this repo. In the editor, as in your app, it is next to it.
const EXAMPLE = example.replace('../src/liveTranscript.js', './liveTranscript.js')

/** Runs in the frame before the program does, and sends what it prints to this page. */
const forwardConsole = () => {
  const toText = (value) => {
    if (typeof value !== 'object' || value instanceof Error) return String(value)
    try {
      return JSON.stringify(value)
    } catch {
      return '[object]' // JSON cannot hold an object that contains itself, or a BigInt.
    }
  }
  const send = (kind, values) => parent.postMessage({ kind, text: values.map(toText).join(' ') }, '*')
  for (const kind of ['log', 'warn', 'error']) console[kind] = (...values) => send(kind, values)
  addEventListener('error', ({ message }) => send('error', [message]))
  addEventListener('unhandledrejection', ({ reason }) => send('error', [String(reason)]))
}

const toPage = (program) => {
  const imports = { './liveTranscript.js': `data:text/javascript,${encodeURIComponent(liveTranscript)}` }
  // Inside a page, this text would end the script early, in capitals too.
  const safe = program.replace(/<\/(script)/gi, '<\\/$1')
  return `<script type="importmap">${JSON.stringify({ imports })}</script>`
    + `<script>(${forwardConsole})()</script><script type="module">${safe}</script>`
}

/**
 * Edit the example and run it. The program runs in a sandboxed frame: it can call the API, but it
 * cannot read this page, so it cannot see an API key that was entered here.
 */
export default function Playground({ edited, onEdit }) {
  const program = edited ?? EXAMPLE
  const [running, setRunning] = useState(null) // { id, page }
  const [lines, setLines] = useState([])
  const frame = useRef(null)
  const output = useRef(null)

  useEffect(() => {
    const onMessage = ({ source, data }) => {
      if (source !== frame.current?.contentWindow) return
      if (typeof data?.kind !== 'string' || typeof data.text !== 'string') return // The program can send anything.
      setLines((earlier) => [...earlier, data].slice(-MAX_LINES))
    }
    addEventListener('message', onMessage)
    return () => removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (output.current) output.current.scrollTop = output.current.scrollHeight
  }, [lines])

  const run = () => {
    setLines([])
    setRunning({ id: Date.now(), page: toPage(program) })
  }

  return (
    <details className="code playground">
      <summary>Change the code and run it</summary>
      <div className="code-bar">
        {running
          ? <button type="button" className="small" onClick={() => setRunning(null)}>Stop</button>
          : <button type="button" className="small primary" onClick={run}>Run</button>}
        {running && <button type="button" className="small" onClick={run}>Run again</button>}
        <button type="button" className="small" onClick={() => onEdit(null)} disabled={program === EXAMPLE}>Undo changes</button>
        <CopyButton name="program" text={program} label="Copy" />
      </div>
      <textarea
        aria-label="Program"
        value={program}
        onChange={({ target }) => onEdit(target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        rows={24}
        wrap="off"
      />
      {(running || lines.length > 0) && (
        <pre className="output" ref={output} tabIndex={0} aria-label="What the program prints">
          {lines.length === 0 && 'Running...'}
          {lines.map(({ kind, text }, index) => <span key={index} className={`printed-${kind}`}>{text}{'\n'}</span>)}
        </pre>
      )}
      {running && <iframe key={running.id} ref={frame} title="The running program" sandbox="allow-scripts" srcDoc={running.page} hidden />}
    </details>
  )
}
