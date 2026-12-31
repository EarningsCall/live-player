import Hls from 'hls.js'
import { addCall } from './calls'

const part = 'Player'
const nameOf = (url) => url.split('/').pop()
const get = (url) => ({ method: 'GET', url })

/** hls.js loads the audio by itself, so ask it what it loaded. */
export function recordAudio(hls) {
  hls.on(Hls.Events.LEVEL_LOADED, (_, { details }) => addCall({
    part,
    title: `GET ${nameOf(details.url)}`,
    summary: `lists ${details.fragments.length} audio files`,
    status: 200,
    request: get(details.url),
    group: 'playlist',
  }))
  hls.on(Hls.Events.FRAG_LOADED, (_, { frag }) => addCall({
    part,
    title: `GET ${nameOf(frag.url)}`,
    summary: `${Math.round(frag.duration)} seconds of audio`,
    status: 200,
    request: get(frag.url),
    group: 'audio',
  }))
  hls.on(Hls.Events.ERROR, (_, { url, frag, response, details }) => {
    const failedUrl = url ?? frag?.url
    if (!failedUrl) return // not a request: for example, the player ran out of audio
    addCall({
      part, title: `GET ${nameOf(failedUrl)}`, summary: details, ok: false, status: response?.code || 'failed', request: get(failedUrl), group: `audio ${details}`,
    })
  })
}

/** Some browsers, such as Safari on older iPhones, play the stream without hls.js. */
export const noteNativeAudio = (url) => addCall({
  part, title: 'streaming_url', summary: 'this browser loads the audio by itself, so we cannot list the files', request: get(url),
})
