import assert from 'node:assert/strict'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { formatTime, toBlocks } from '../src/blocks.js'
import { addMessage, EMPTY_TRANSCRIPT, followLiveTranscript, nextCursor } from '../src/liveTranscript.js'

const LINKS = {
  token: 'abc',
  poll_url: 'https://example.test/a3/live-transcript/abc',
  websocket_url: 'wss://example.test/websocket',
  websocket_action: 'live-transcript',
}
const segment = (index, text = `word${index}`, speaker = 1) => ({
  segment_index: index,
  words: text.split(' ').map((w, i) => ({ w, start: index * 6 + i, end: index * 6 + i + 1, speaker })),
})
const message = (segments, extra = {}) => ({
  status: 'active', next_cursor: 0, stream_started_at: 100, speakers: {}, segments, ...extra,
})
const indexes = (transcript) => transcript.segments.map((s) => s.segment_index)

// A server with segments, and a socket the test can speak through.
let server
let sockets
class FakeSocket {
  sent = []
  constructor() { sockets.push(this) }
  send(data) { this.sent.push(JSON.parse(data)) }
  close() { this.onclose?.() }
  receive(data) { this.onmessage({ data: JSON.stringify(data) }) }
}
const settle = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve() }
const wait = async (milliseconds) => { mock.timers.tick(milliseconds); await settle() }

beforeEach(() => {
  sockets = []
  server = { segments: [], status: 'active', httpStatus: 200, cursors: [] }
  mock.timers.enable({ apis: ['setTimeout', 'Date'] })
  globalThis.WebSocket = FakeSocket
  globalThis.fetch = async (url) => {
    const cursor = Number(new URL(url).searchParams.get('cursor'))
    server.cursors.push(cursor)
    const body = message(server.segments.slice(cursor), { status: server.status })
    return { ok: server.httpStatus === 200, status: server.httpStatus, json: async () => body }
  }
})
afterEach(() => { mock.timers.reset(); mock.restoreAll() })

const follow = () => {
  const seen = {}
  seen.stop = followLiveTranscript(LINKS, (transcript, connection) => Object.assign(seen, { transcript, connection }))
  return seen
}

test('segments can arrive twice, and in any order', () => {
  let transcript = addMessage(EMPTY_TRANSCRIPT, message([segment(1), segment(0)]))
  transcript = addMessage(transcript, message([segment(1)]))
  assert.deepEqual(transcript.segments, [segment(0), segment(1)])
})

test('a new list of names replaces the old one', () => {
  let transcript = addMessage(EMPTY_TRANSCRIPT, message([], { speakers: { 1: { name: 'Tim' }, 2: { name: 'Al' } } }))
  transcript = addMessage(transcript, message([], { speakers: { 1: { name: 'Tim Cook' } } }))
  assert.deepEqual(transcript.speakers, { 1: { name: 'Tim Cook' } })
})

test('a late message does not make a finished call live again', () => {
  const ended = addMessage(EMPTY_TRANSCRIPT, message([], { status: 'ended' }))
  assert.equal(addMessage(ended, message([segment(0)])).status, 'ended')
})

test('the next poll starts at the first gap', () => {
  assert.equal(nextCursor(EMPTY_TRANSCRIPT), 0)
  assert.equal(nextCursor({ segments: [segment(0), segment(1)] }), 2)
  assert.equal(nextCursor({ segments: [segment(0), segment(2)] }), 1)
})

test('polls every 3 seconds, and asks only for what is new', async () => {
  server.segments = [segment(0)]
  const seen = follow()
  await settle()
  server.segments.push(segment(1))
  await wait(3_000)
  assert.deepEqual(indexes(seen.transcript), [0, 1])
  assert.deepEqual(server.cursors, [0, 1])
  assert.equal(seen.connection, 'polling')
  seen.stop()
})

test('shows pushed segments at once, and a poll gets the one that was lost', async () => {
  server.segments = [segment(0)]
  const seen = follow()
  await settle()
  const [socket] = sockets
  socket.onopen()
  assert.deepEqual(socket.sent, [{ action: 'live-transcript', op: 'subscribe', token: 'abc' }])
  socket.receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)
  assert.equal(seen.connection, 'push')

  server.segments = [segment(0), segment(1), segment(2)]
  socket.receive(message([segment(2)])) // segment 1 never came
  assert.deepEqual(indexes(seen.transcript), [0, 2])
  await wait(15_000)
  assert.deepEqual(indexes(seen.transcript), [0, 1, 2])
  seen.stop()
})

test('a slow answer does not bring back older names', async () => {
  const named = (name) => ({ speakers: { 1: { name } } })
  const answers = []
  globalThis.fetch = () => new Promise((resolve) => {
    answers.push((...options) => resolve({ ok: true, status: 200, json: async () => message(...options) }))
  })
  const seen = follow()
  const nameNow = () => seen.transcript.speakers[1].name
  sockets[0].receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)
  assert.equal(answers.length, 2) // Two questions, and no answer yet.

  answers[1]([segment(1)], named('second'))
  await settle()
  answers[0]([segment(0)], named('first'))
  await settle()
  assert.equal(nameNow(), 'second')
  assert.deepEqual(indexes(seen.transcript), [0, 1]) // Its words are kept.

  // A push that comes while we wait for an answer is newer than that answer.
  await wait(15_000)
  sockets[0].receive(message([segment(2)], named('pushed')))
  answers[2]([], named('asked before the push'))
  await settle()
  assert.equal(nameNow(), 'pushed')

  // The next answer is newer again.
  await wait(15_000)
  answers[3]([], named('corrected'))
  await settle()
  assert.equal(nameNow(), 'corrected')
  seen.stop()
})

test('a slow answer that ends the call has the final names', async () => {
  let answer
  globalThis.fetch = () => new Promise((resolve) => {
    answer = (...options) => resolve({ ok: true, status: 200, json: async () => message(...options) })
  })
  const seen = follow()
  sockets[0].receive(message([segment(0)], { speakers: { 1: { name: 'Speaker one' } } }))
  // Asked before the push, but the server answered after it: nothing comes after "ended".
  answer([segment(0)], { status: 'ended', speakers: { 1: { name: 'Tim Cook' } } })
  await settle()
  assert.equal(seen.transcript.status, 'ended')
  assert.equal(seen.transcript.speakers[1].name, 'Tim Cook')
})

test('keeps polling when the server says it will not push', async () => {
  const seen = follow()
  await settle()
  sockets[0].receive({ subscribed: true, push: false, status: 'active', next_cursor: 0 })
  await wait(0)
  assert.equal(seen.connection, 'polling')
  server.segments = [segment(0)]
  await wait(3_000)
  assert.deepEqual(indexes(seen.transcript), [0])
  seen.stop()
})

test('goes back to polling when the socket closes, then connects again', async () => {
  const seen = follow()
  await settle()
  sockets[0].receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)
  sockets[0].onclose()
  await wait(0)
  assert.equal(seen.connection, 'polling')
  await wait(5_000)
  assert.equal(sockets.length, 2)
  seen.stop()
})

test('waits when nobody has spoken yet, and recovers when the network comes back', async () => {
  server.httpStatus = 404
  const seen = follow()
  await settle()
  assert.equal(seen.transcript.status, 'waiting')
  assert.equal(seen.connection, 'polling')

  server.httpStatus = 502
  mock.method(console, 'warn', () => {})
  await wait(3_000)
  assert.equal(seen.connection, 'offline')

  server.httpStatus = 200
  server.segments = [segment(0)]
  await wait(3_000)
  assert.equal(seen.connection, 'polling')
  assert.deepEqual(indexes(seen.transcript), [0])
  seen.stop()
})

// Ticks in small steps, so that every answer arrives before the next timer runs.
const waitLong = async (milliseconds) => {
  for (let passed = 0; passed < milliseconds; passed += 1_000) await wait(1_000)
}

test('says so when a call never gets a transcript, and then asks less often', async () => {
  server.httpStatus = 404
  const seen = follow()
  await settle()
  await waitLong(170_000)
  assert.equal(seen.connection, 'polling')
  await waitLong(20_000)
  assert.equal(seen.connection, 'unavailable')
  const polls = server.cursors.length
  await waitLong(60_000)
  assert.equal(server.cursors.length - polls, 2)

  server.httpStatus = 200
  server.segments = [segment(0)]
  await waitLong(30_000)
  assert.equal(seen.connection, 'polling')
  assert.deepEqual(indexes(seen.transcript), [0])
  seen.stop()
})

test('says so at once when a transcript it was following is gone, and connects less often', async () => {
  server.segments = [segment(0)]
  const seen = follow()
  await settle()
  server.httpStatus = 404
  await wait(3_000)
  assert.equal(seen.connection, 'unavailable')
  assert.deepEqual(indexes(seen.transcript), [0])
  sockets[0].receive({ status: 'error', message: 'Unknown token' })
  await waitLong(29_000)
  assert.equal(sockets.length, 1)
  await waitLong(1_000)
  assert.equal(sockets.length, 2)
  seen.stop()
})

test('a poll cannot wait for an answer forever', async () => {
  // The real AbortSignal.timeout has its own clock. This one runs on the clock of the test.
  mock.method(AbortSignal, 'timeout', (milliseconds) => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException('Too slow', 'TimeoutError')), milliseconds)
    return controller.signal
  })
  mock.method(console, 'warn', () => {})
  let polls = 0
  globalThis.fetch = (_, { signal }) => {
    polls += 1
    return new Promise((_resolve, reject) => { signal.addEventListener('abort', () => reject(signal.reason)) })
  }
  const seen = follow()
  await wait(9_999)
  assert.deepEqual([polls, seen.connection], [1, undefined]) // still waiting
  await wait(1)
  assert.equal(seen.connection, 'offline')
  await wait(3_000)
  assert.equal(polls, 2)
  seen.stop()
})

test('says so when the network goes away, even with an open socket', async () => {
  const seen = follow()
  await settle()
  sockets[0].receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)
  server.httpStatus = 502
  mock.method(console, 'warn', () => {})
  await wait(15_000)
  assert.equal(seen.connection, 'offline')
  sockets[0].receive(message([segment(0)]))
  assert.equal(seen.connection, 'push')
  seen.stop()
})

test('when the call ends, gets the last segments and then stops', async () => {
  const seen = follow()
  await settle()
  sockets[0].receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)
  Object.assign(server, { segments: [segment(0), segment(1)], status: 'ended' })
  sockets[0].receive(message([], { status: 'ended' }))
  await wait(0)
  assert.equal(seen.transcript.status, 'ended')
  assert.deepEqual(indexes(seen.transcript), [0, 1])
  const polls = server.cursors.length
  await wait(60_000)
  assert.equal(server.cursors.length, polls)
  assert.equal(sockets.length, 1)
})

test('an answer from before the end does not stop it before the last segments', async () => {
  const seen = follow()
  await settle()
  sockets[0].receive({ subscribed: true, push: true, status: 'active', next_cursor: 0 })
  await wait(0)

  // A poll leaves while the call is live, and its answer is slow.
  const answerNow = globalThis.fetch
  let answerSlowPoll
  globalThis.fetch = () => new Promise((resolve) => { answerSlowPoll = resolve })
  await wait(15_000)
  globalThis.fetch = answerNow

  // The call ends first, and only then the old answer arrives.
  Object.assign(server, { segments: [segment(0), segment(1)], status: 'ended' })
  sockets[0].receive(message([], { status: 'ended' }))
  answerSlowPoll({ ok: true, status: 200, json: async () => message([segment(0)]) })
  await settle()
  await wait(3_000)
  assert.deepEqual(indexes(seen.transcript), [0, 1])

  const polls = server.cursors.length
  await wait(60_000)
  assert.equal(server.cursors.length, polls)
})

test('paragraphs change with the speaker, and at a sentence end when long', () => {
  const long = Array(80).fill('word').join(' ')
  const blocks = toBlocks([segment(0, 'Hi there.', 1), segment(1, `${long} end.`, 2), segment(2, 'More.', 2)])
  assert.deepEqual(blocks.map((b) => [b.speaker, b.startsTurn, b.words.length]), [[1, true, 2], [2, true, 81], [2, false, 1]])
})

test('words without a speaker start a turn of their own', () => {
  const unlabeled = { segment_index: 1, words: [{ w: 'Why?', start: 6, end: 7 }] }
  const blocks = toBlocks([segment(0, 'We grew.', 1), unlabeled])
  assert.deepEqual(blocks.map((b) => [b.speaker, b.startsTurn]), [[1, true], [undefined, true]])
})

test('times read as minutes, then hours', () => {
  assert.equal(formatTime(65.9), '01:05')
  assert.equal(formatTime(3725), '1:02:05')
})
