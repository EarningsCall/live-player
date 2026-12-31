import { useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import { noteNativeAudio, recordAudio } from './teach/audioCalls'

const RETRY_MS = 3_000
const STATUS_TEXT = { connecting: 'Connecting', connected: 'Connected', error: 'Error' }

/** Plays the call's audio, and tells the transcript which moment of the call is being heard. */
export default function StreamPlayer({ event, heardRef }) {
  const audioRef = useRef(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [status, setStatus] = useState('connecting')
  const [error, setError] = useState(null)
  const [volume, setVolume] = useState(1)
  const streamUrl = event.streaming_url

  useEffect(() => {
    const audio = audioRef.current
    // A browser may refuse to start sound by itself. The Play button still works then.
    const play = () => audio.play().catch((reason) => console.warn('Press Play to listen.', reason))
    // Start the sound again after a problem, unless the listener pressed Pause.
    let wantsSound = true
    const onPlay = () => { wantsSound = true }
    const onPause = () => {
      if (!audio.error) wantsSound = false // On an error, the browser pauses by itself.
    }
    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    const connected = () => {
      setStatus('connected')
      setError(null)
      if (wantsSound) play()
    }
    const failed = (message) => {
      setStatus('error')
      setError(message)
    }
    let retryTimer
    setStatus('connecting')
    setError(null)

    if (!Hls.isSupported()) {
      // Older iPhones play the stream themselves, but don't say which moment is being heard.
      const load = () => { audio.src = streamUrl }
      const onError = () => {
        failed('Could not load the audio. Trying again...')
        retryTimer = setTimeout(load, RETRY_MS)
      }
      load()
      noteNativeAudio(streamUrl)
      audio.addEventListener('loadedmetadata', connected)
      audio.addEventListener('error', onError)
      return () => {
        clearTimeout(retryTimer)
        audio.removeEventListener('play', onPlay)
        audio.removeEventListener('pause', onPause)
        audio.removeEventListener('loadedmetadata', connected)
        audio.removeEventListener('error', onError)
        audio.removeAttribute('src')
      }
    }

    // #region play
    const hls = new Hls({ backBufferLength: 90 })
    hls.loadSource(streamUrl)
    hls.attachMedia(audio)
    hls.on(Hls.Events.MANIFEST_PARSED, connected)
    hls.on(Hls.Events.FRAG_BUFFERED, () => {
      setStatus('connected')
      setError(null)
    })
    hls.on(Hls.Events.ERROR, (_, data) => {
      if (!data.fatal) return
      failed(`${data.type}: ${data.details}`)
      // Wait first. An error that stays would otherwise load the same files again without a pause.
      clearTimeout(retryTimer)
      retryTimer = setTimeout(() => {
        const loaded = hls.levels.length > 0 // Before that, startLoad() does nothing.
        if (loaded && data.type === Hls.ErrorTypes.NETWORK_ERROR) hls.startLoad()
        else if (loaded && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError()
          if (wantsSound) play()
        } else hls.loadSource(streamUrl)
      }, RETRY_MS)
    })
    // #endregion
    recordAudio(hls)

    // #region heard
    // Every word has a time in seconds from the start of the stream. A live player only knows
    // how long it has been playing, so use the clock time that is written into the stream.
    heardRef.current = (streamStartedAt) => {
      if (!hls.playingDate || streamStartedAt === null) return null
      return hls.playingDate.getTime() / 1000 - streamStartedAt
    }
    // #endregion
    return () => {
      clearTimeout(retryTimer)
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      heardRef.current = () => null
      hls.destroy()
    }
  }, [streamUrl, heardRef])

  const togglePlay = () => {
    const audio = audioRef.current
    if (audio.paused) audio.play()
    else audio.pause()
  }

  const changeVolume = ({ target }) => {
    setVolume(target.valueAsNumber)
    audioRef.current.volume = target.valueAsNumber
  }

  return (
    <section className="player" aria-label="Audio player">
      <audio ref={audioRef} onPlay={() => setIsPlaying(true)} onPause={() => setIsPlaying(false)} />
      <button type="button" className="play" onClick={togglePlay} disabled={status !== 'connected' && !isPlaying}>
        {isPlaying ? 'Pause' : 'Play'}
      </button>
      <div className="player-call">
        <h1>{event.company_name}</h1>
        <p>{event.exchange}:{event.symbol}, Q{event.quarter} {event.year} earnings call</p>
      </div>
      <label className="volume">
        Volume
        <input type="range" min="0" max="1" step="0.01" value={volume} onChange={changeVolume} />
      </label>
      <span className={`status ${status}`}>{STATUS_TEXT[status]}</span>
      {error && <p className="player-error">{error}</p>}
    </section>
  )
}
