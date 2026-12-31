# Live earnings calls: audio and transcript

An example web app for the [EarningsCall API](https://earningscall.biz/docs). It plays a live
earnings call and shows the transcript as people speak, with the name of each speaker.

**[Open the demo](https://earningscall.github.io/live-player/)**. It works at any time and needs no
API key.

| Mode | What it does | API key |
|---|---|---|
| Demo call | Replays a past call at normal speed, as if it were live | Not needed |
| Live calls | Lists the calls that are live now, and follows the one you choose | Needed |

## Run it on your computer

You need Node.js 20 or later.

```bash
git clone https://github.com/EarningsCall/live-player.git
cd live-player
npm install
npm run dev
```

Then open http://localhost:5173/live-player/.

## Add a live transcript to your own app

Copy [`src/liveTranscript.js`](src/liveTranscript.js). It has no dependencies.

```js
import { followLiveTranscript } from './liveTranscript.js'

const response = await fetch('https://api.earningscall.dev/v4/live', { headers: { 'x-api-key': API_KEY } })
const { events } = await response.json()
const event = events.find((candidate) => candidate.live_transcript)
if (!event) throw new Error('No call is live now')

const printed = new Set()
const stop = followLiveTranscript(event.live_transcript, (transcript) => {
  // `transcript` is everything said so far, so print only the segments that are new.
  for (const { segment_index, words } of transcript.segments) {
    if (printed.has(segment_index)) continue
    printed.add(segment_index)
    for (const word of words) {
      const name = transcript.speakers[word.speaker]?.name
        ?? (word.speaker ? `Speaker ${word.speaker}` : 'Unknown speaker')
      console.log(name, word.w)
    }
  }
})
```

**Keep your API key on your server.** Anyone can read a key that is inside a public web page. Let
your server call `/live`, and send only the `live_transcript` links to the browser. Those links
need no key.

## How the live transcript works

> The live transcript is experimental, and its format may change.

### 1. Find a live call

`GET https://api.earningscall.dev/v4/live` lists the calls that are live now. Each one has these links:

```json
{
  "symbol": "AAPL",
  "streaming_url": "https://earningscall.biz/live/{token}/playlist.m3u8",
  "live_transcript": {
    "token": "{token}",
    "poll_url": "https://earningscall.biz/a3/live-transcript/{token}",
    "websocket_url": "wss://earningscall.biz/websocket",
    "websocket_action": "live-transcript"
  }
}
```

### 2. Get the text

The text comes in segments of 6 seconds. `GET {poll_url}?cursor=0` returns everything so far:

```json
{
  "status": "active",
  "next_cursor": 2,
  "stream_started_at": 1798637873.889,
  "speakers": { "1": { "name": "Tim Cook", "title": "Chief Executive Officer" } },
  "segments": [
    { "segment_index": 0, "words": [{ "w": "Thank", "start": 1.2, "end": 1.44, "speaker": 1 }] },
    { "segment_index": 1, "words": [] }
  ]
}
```

| Field | Meaning |
|---|---|
| `status` | `active`, then `ended` or `failed`. Nothing new comes after those two. |
| `next_cursor` | Send this as `cursor` next time, to get only what is new |
| `stream_started_at` | When the audio stream began, in seconds since 1970. It can be `null`. |
| `speakers` | Who each speaker number is. Always the full list, so replace the one you have. |
| `words[].start`, `words[].end` | Seconds from the start of the stream |
| `words[].speaker` | The number of the person who said the word. It is left out when it is not known. |

A `404` means that there is no transcript:

- **At the start of a call** that is normal. Nobody has spoken yet, so try again after a few seconds.
- **If it lasts for minutes,** the call may never have one. Some calls have these links and only audio.
- **After you have received text,** the transcript is gone. This happens when a call is recorded
  again: `/live` then has new links for it.

**Names come from software that listens to the call, and it makes mistakes.** A person is "Speaker 3"
until the call makes clear who they are, usually when somebody introduces them. A name can also
change later. That is why the app looks up the name each time it draws a word.

The demo call has the same kind of mistakes, with one exception: we corrected the spelling of
people's and firms' names by hand. On a live call, expect some names to be misspelled.

### 3. Get it faster with a WebSocket

Polling is enough for many apps. To get each segment as soon as it is ready, connect to
`websocket_url` and send:

```json
{ "action": "live-transcript", "op": "subscribe", "token": "{token}" }
```

Each message then has the same format as the answer to a poll. Four things to know, all handled in
`src/liveTranscript.js`:

- **The first answer says if the server will send segments.** If `push` is `false`, keep polling.
- **A message can get lost.** Look for gaps in `segment_index`, and get what is missing by polling.
- **A segment can arrive twice, or late.** Store segments by `segment_index`.
- **The server closes every connection after 2 hours.** Connect again, and poll once to catch up.

### 4. Highlight the word being heard

The text arrives before the listener hears it, because an audio player keeps a buffer of about 18
seconds. To find the word being heard, use the clock time that is written into the audio stream.
With [hls.js](https://github.com/video-dev/hls.js):

```js
// Both are null until the audio has started.
if (hls.playingDate && transcript.streamStartedAt !== null) {
  const heard = hls.playingDate.getTime() / 1000 - transcript.streamStartedAt
  const isNow = word.start <= heard && heard < word.end
}
```

Don't use the player's `currentTime` on a live call. It starts near 0 for a listener who joins in
the middle.

## The code

| File | What it does |
|---|---|
| `src/liveTranscript.js` | Follows a live transcript: polling, WebSocket, gaps and reconnecting |
| `src/demo.js` | Replays the recorded call in demo mode |
| `src/blocks.js` | Turns segments into paragraphs |
| `src/TranscriptPanel.jsx` | Shows the transcript and the speakers |
| `src/StreamPlayer.jsx` | Plays the audio with hls.js, and knows which moment is being heard |
| `src/EventList.jsx` | Gets the calls that are live now |
| `public/demo/live-transcript.json` | The recorded transcript for demo mode |

`npm test` runs the tests, and `npm run build` makes a production build in `dist/`. Every push to
`master` publishes the demo page.

The published demo page counts visits with PostHog, without cookies. The app's own code has no
tracking, so a copy that you run sends us no visit data.

## License

MIT. See [LICENSE](LICENSE).
