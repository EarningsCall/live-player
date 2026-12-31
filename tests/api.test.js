import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { fetchLiveCalls } from '../src/api.js'

const answerWith = (response) => mock.method(globalThis, 'fetch', async () => response)

test('gives the calls', async () => {
  const { mock: sent } = answerWith(Response.json({ events: [{ symbol: 'AAPL' }] }))
  assert.deepEqual(await fetchLiveCalls('demo'), [{ symbol: 'AAPL' }])
  const { headers, cache } = sent.calls[0].arguments[1]
  assert.equal(headers['x-api-key'], 'demo')
  assert.equal(cache, 'no-store') // The browser must not show one key's calls to another key.
})

test("an error has the API's own message", async () => {
  answerWith(Response.json({ error: 'Invalid API Key' }, { status: 401 }))
  await assert.rejects(fetchLiveCalls('bad'), { message: 'Invalid API Key' })
})

test('an error that is not JSON has its status', async () => {
  answerWith(new Response('<html>Bad gateway</html>', { status: 502 }))
  await assert.rejects(fetchLiveCalls('demo'), { message: 'HTTP 502' })
})
