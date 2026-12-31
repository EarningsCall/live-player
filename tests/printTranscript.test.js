import assert from 'node:assert/strict'
import { mock, test } from 'node:test'

const word = (w, speaker) => ({ w, start: 0, end: 1, speaker })

test('the example program prints each speaker on a new line, and everything in order', async () => {
  mock.timers.enable({ apis: ['setTimeout', 'setInterval'] }) // The program runs until it is stopped.
  let socket
  globalThis.WebSocket = class { constructor() { socket = this } close() {} }
  let segments = [
    { segment_index: 0, words: [word('Your', 1), word('host.', 1), word('Good', 2), word('day.', 2), word('Hm.', null)] },
    { segment_index: 1, words: [] },
  ]
  mock.method(globalThis, 'fetch', async (url) => Response.json(url.endsWith('/v4/live')
    ? { events: [{ live_transcript: { token: 'T', poll_url: 'https://earningscall.biz/T', websocket_url: 'wss://earningscall.biz/websocket' } }] }
    : { status: 'active', speakers: { 2: { name: 'Ann Lee' } }, segments }))
  const lines = []
  mock.method(console, 'log', (line) => lines.push(line))
  const printed = () => lines.splice(0)
  await import('../examples/print-transcript.js')
  const settle = () => new Promise((resolve) => { setImmediate(resolve) })
  await settle()
  assert.deepEqual(printed(), ['Speaker 1: Your host.', 'Ann Lee: Good day.', 'Unknown speaker: Hm.'])

  // Segment 3 arrives over the WebSocket, but segment 2 was lost. A poll gets it.
  const late = [{ segment_index: 2, words: [word('Two.', 1)] }, { segment_index: 3, words: [word('Three.', 1)] }]
  socket.onmessage({ data: JSON.stringify({ status: 'active', speakers: {}, segments: [late[1]] }) })
  assert.deepEqual(printed(), [])
  segments = late
  mock.timers.tick(3_000)
  await settle()
  assert.deepEqual(printed(), ['Speaker 1: Two.', 'Speaker 1: Three.'])
})
