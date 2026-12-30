import { useRef, useState } from 'react'
import { DEMO_EVENT } from './demo'
import EventList from './EventList'
import StreamPlayer from './StreamPlayer'
import TranscriptPanel from './TranscriptPanel'

function App() {
  const [mode, setMode] = useState('demo')
  const [apiKey, setApiKey] = useState('')
  const [selectedEvent, setSelectedEvent] = useState(null)
  const heardRef = useRef(() => null)
  const demo = mode === 'demo'

  const changeMode = (nextMode) => {
    setMode(nextMode)
    setSelectedEvent(null)
  }

  const submitKey = (submitted) => {
    submitted.preventDefault()
    setApiKey(new FormData(submitted.currentTarget).get('key').trim())
  }

  return (
    <div className="app">
      <header className="header">
        <img src={`${import.meta.env.BASE_URL}logo.png`} alt="EarningsCall" />
        <div className="intro">
          <h1>Live earnings calls: audio and transcript</h1>
          {!selectedEvent && (
            <p>
              Listen to a call and read it as it happens, with the name of each speaker. This is an
              example app for the EarningsCall API.{' '}
              <a href="https://github.com/EarningsCall/live-player">See the code</a>.
            </p>
          )}
        </div>
        <div className="modes" role="group" aria-label="Mode">
          <button type="button" aria-pressed={demo} onClick={() => changeMode('demo')}>Demo call</button>
          <button type="button" aria-pressed={!demo} onClick={() => changeMode('live')}>Live calls</button>
        </div>
      </header>

      {selectedEvent ? (
        <main>
          <button type="button" className="back" onClick={() => setSelectedEvent(null)}>Back to the list</button>
          <StreamPlayer event={selectedEvent} heardRef={heardRef} />
          <TranscriptPanel event={selectedEvent} demo={demo} heardRef={heardRef} />
        </main>
      ) : (
        <main>
          {demo ? (
            <p className="notice">
              The demo replays a past call at normal speed, as if it were live. It works at any time
              and needs no API key.
            </p>
          ) : (
            <form className="notice key-form" onSubmit={submitKey}>
              <label htmlFor="key">Your EarningsCall API key</label>
              <input id="key" name="key" type="password" autoComplete="off" defaultValue={apiKey} required />
              <button type="submit">Show live calls</button>
              <small>
                The key is sent only to api.earningscall.dev, and is forgotten when you close this page.
              </small>
            </form>
          )}
          {(demo || apiKey) && (
            <EventList
              key={demo ? 'demo' : apiKey}
              demoEvent={demo ? DEMO_EVENT : null}
              apiKey={apiKey}
              onSelectEvent={setSelectedEvent}
            />
          )}
        </main>
      )}
    </div>
  )
}

export default App
