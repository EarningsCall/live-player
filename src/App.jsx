import { Fragment, useRef, useState } from 'react'
import EventList from './EventList'
import StreamPlayer from './StreamPlayer'
import TranscriptPanel from './TranscriptPanel'
import ApiLog from './teach/ApiLog'
import Part, { Teaching } from './teach/Part'
import Playground from './teach/Playground'
import Tour from './teach/Tour'

function App() {
  const [mode, setMode] = useState('demo')
  const [apiKey, setApiKey] = useState('')
  const [selectedEvent, setSelectedEvent] = useState(null)
  const [teaching, setTeaching] = useState(true) // "Show code and calls"
  const [tour, setTour] = useState(null) // when it was started
  const [program, setProgram] = useState(null) // what the visitor wrote in the editor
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

  const startTour = () => {
    changeMode('demo')
    setTeaching(true)
    setTour(Date.now())
  }

  return (
    <Teaching.Provider value={teaching}>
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
          <div className="teach-controls">
            <label>
              <input type="checkbox" checked={teaching} onChange={({ target }) => setTeaching(target.checked)} />
              Show code and calls
            </label>
            <button type="button" className="small" onClick={startTour}>Take the tour</button>
          </div>
        </header>

        <div className={`workspace ${teaching ? 'teaching' : ''}`}>
          <main>
            {/* The keys keep React from reusing a part of one screen, with its open code, in the other. */}
            {selectedEvent ? (
              <Fragment key="call">
                <button type="button" className="back" onClick={() => setSelectedEvent(null)}>Back to the list</button>
                <Part name="Player" says={<><code>streaming_url</code>, played with hls.js</>} code={[['Play', 'play']]}>
                  <StreamPlayer event={selectedEvent} heardRef={heardRef} />
                </Part>
                <TranscriptPanel event={selectedEvent} heardRef={heardRef} />
              </Fragment>
            ) : (
              <Fragment key="list">
                {demo ? (
                  <p className="notice">
                    This is a past call that our API plays as if it were live, at any time of the day. It
                    uses the same requests as a real call, with the API key <code>demo</code>.
                  </p>
                ) : (
                  <Part
                    name="API key"
                    says={<>sent as <code>x-api-key</code>. In your product, call <code>/live</code> from your server.</>}
                    code={[['Your server', 'server']]}
                  >
                    <form className="notice key-form" onSubmit={submitKey}>
                      <label htmlFor="key">Your EarningsCall API key</label>
                      <input
                        id="key"
                        name="key"
                        defaultValue={apiKey}
                        autoComplete="off"
                        autoCapitalize="none"
                        spellCheck={false}
                        required
                      />
                      <button type="submit">Show live calls</button>
                      <small>
                        The key is sent only to api.earningscall.dev, and is forgotten when you close this page.
                      </small>
                    </form>
                  </Part>
                )}
                {(demo || apiKey) && (
                  <Part name="Calls" says={<><code>GET /live</code></>} code={[['List the calls', 'list-calls']]}>
                    <EventList
                      key={demo ? 'demo' : apiKey}
                      demo={demo}
                      apiKey={demo ? 'demo' : apiKey}
                      onSelectEvent={setSelectedEvent}
                    />
                  </Part>
                )}
              </Fragment>
            )}
            {teaching && <Playground edited={program} onEdit={setProgram} />}
          </main>
          {teaching && <ApiLog following={Boolean(selectedEvent?.live_transcript)} />}
        </div>
        {/* The key makes a second click on "Take the tour" start again at the first step. */}
        {tour && <Tour key={tour} onClose={() => setTour(null)} />}
      </div>
    </Teaching.Provider>
  )
}

export default App
