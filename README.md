# Live earnings calls: audio and transcript

An example web app for the [EarningsCall API](https://earningscall.biz/docs). It plays a live
earnings call and shows the transcript as people speak, with the name of each speaker.

**[Open the demo](https://earningscall.github.io/live-player/)**. It works at any time, and shows how
it works while you use it:

- **Labels** say which API call or field is behind each part of the page.
- **API calls** lists every request that the page sends to the API. Click one to see the full answer.
  A program that you run in the editor prints its own output, and its requests are not in the list.
- **Code** under each part is the code that is running, cut from the files in this repo.
- **Drop the connection** shows how the transcript catches up without losing a word.
- **Change the code and run it** lets you try your own changes in the page.

| Mode | What it does | API key |
|---|---|---|
| Demo call | Follows a past call that our API plays as if it were live, at any time | `demo` |
| Live calls | Lists the calls that are live now, and follows the one you choose | Your own |

![A call in the demo, with the API calls listed on the right](docs/demo.png)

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
```

To run this example: `node examples/print-transcript.js`. It needs Node.js 22 or later, which has
`WebSocket` built in.

**Keep your API key on your server.** Anyone can read a key that is inside a public web page. Let
your server call `/live`, and send only the links to the browser. The links need no key.
[`examples/server.mjs`](examples/server.mjs) is a small server that does this.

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
| `src/api.js` | Gets the calls that are live now |
| `src/blocks.js` | Turns segments into paragraphs |
| `src/TranscriptPanel.jsx` | Shows the transcript and the speakers |
| `src/StreamPlayer.jsx` | Plays the audio with hls.js, and knows which moment is being heard |
| `src/EventList.jsx` | Shows the calls to choose from |
| `examples/` | A program that prints a transcript, and a server that keeps your API key |
| `src/teach/` | The labels, the list of API calls, the code editor and the tour. You don't need these in your app. |
| `snippets.js` | Cuts the code on the page out of the source files, at build time |

To show another piece of code on the page, mark it with `// #region name` and `// #endregion`, and
add its name to a `<Part>`.

`npm test` runs the tests, and `npm run build` makes a production build in `dist/`. Every push to
`master` publishes the demo page.

The published demo page counts visits with PostHog, without cookies. The app's own code has no
tracking, so a copy that you run sends us no visit data.

## License

MIT. See [LICENSE](LICENSE).
