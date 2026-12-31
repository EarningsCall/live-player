import { memo, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { clearCalls, dropConnection, getCalls, isConnectionDown, shortUrl, subscribe, toCurl } from './calls'
import CopyButton from './CopyButton'

const DROP_MS = 10_000
const MAX_BODY_CHARACTERS = 6_000

/** Every call that the page makes, in order. `following` says if a transcript is being followed. */
export default function ApiLog({ following }) {
  const calls = useSyncExternalStore(subscribe, getCalls)
  const dropped = useSyncExternalStore(subscribe, isConnectionDown)
  const [frozen, setFrozen] = useState(null)
  const [open, setOpen] = useState(false) // matters only on a small screen
  const list = useRef(null)
  const atEnd = useRef(true)
  const shown = frozen ?? calls
  const total = shown.reduce((sum, call) => sum + (call.divider ? 0 : call.count), 0)

  useEffect(() => {
    if (atEnd.current) list.current.scrollTop = list.current.scrollHeight
  }, [shown.length])

  const onScroll = ({ currentTarget: box }) => {
    atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40
  }

  return (
    <aside className={`log ${open ? 'open' : ''}`} aria-label="API calls" data-part="API calls">
      <div className="log-header">
        <h2>API calls <small>{total}</small></h2>
        <button type="button" className="small log-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? 'Close' : 'Open'}
        </button>
        <button type="button" className="small" onClick={() => setFrozen(frozen ? null : calls)}>
          {frozen ? 'Resume' : 'Pause'}
        </button>
        <button type="button" className="small" onClick={() => { setFrozen(null); clearCalls() }}>Clear</button>
      </div>
      <ol ref={list} onScroll={onScroll}>
        {shown.length === 0 && <li className="log-empty">Nothing sent yet.</li>}
        {shown.map((call) => <Call key={call.id} call={call} />)}
      </ol>
      {following && (
        <div className="log-footer">
          <button type="button" className="small" disabled={dropped} onClick={() => dropConnection(DROP_MS)}>
            {dropped ? 'Connection dropped...' : 'Drop the connection'}
          </button>
          <span>See how the transcript catches up.</span>
        </div>
      )}
    </aside>
  )
}

const Call = memo(function Call({ call }) {
  const [open, setOpen] = useState(false)
  const state = call.ok ? '' : 'bad'
  if (call.divider) return <li className={`log-divider ${state}`}>{call.title}</li>
  return (
    <li>
      <details onToggle={({ currentTarget }) => setOpen(currentTarget.open)}>
        <summary>
          <span className="call-title">{call.title}</span>
          {call.status && <span className={`call-status ${state}`}>{call.status}</span>}
          {call.count > 1 && <span className="call-count" title="Times sent">x{call.count}</span>}
          <span className="call-summary"><b>{call.part}</b> {call.summary}</span>
        </summary>
        {open && <CallDetails call={call} />}
      </details>
    </li>
  )
})

function CallDetails({ call: { request, response, at, count } }) {
  return (
    <div className="call-details">
      <p>{count > 1 ? 'Last sent' : 'Sent'} at {at.toLocaleTimeString()}</p>
      {request && (
        <>
          <pre>
            {`${request.method ?? 'WebSocket'} ${shortUrl(request.url)}`}
            {headerLines(request.headers)}
            {request.body && `\n\n${pretty(request.body)}`}
          </pre>
          {request.method && <CopyButton name="curl" text={toCurl(request)} label="Copy as curl" />}
        </>
      )}
      {response && (
        <pre>
          {[response.status && `HTTP ${response.status}${headerLines(response.headers)}`, response.body && pretty(response.body)]
            .filter(Boolean).join('\n\n')}
        </pre>
      )}
    </div>
  )
}

const headerLines = (headers = {}) => Object.entries(headers).map(([name, value]) => `\n${name}: ${value}`).join('')

/** JSON with each word of a transcript on one line. */
function pretty(body) {
  const text = JSON.stringify(body, null, 2).replace(/\{\s+"w":[^}]*\}/g, (word) => word.replace(/\s+/g, ' '))
  const more = text.length - MAX_BODY_CHARACTERS
  return more > 0 ? `${text.slice(0, MAX_BODY_CHARACTERS)}\n... and ${more.toLocaleString()} more characters` : text
}
