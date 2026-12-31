import assert from 'node:assert/strict'
import { once } from 'node:events'
import { Server } from 'node:http'
import { mock, test } from 'node:test'

test('the server example adds the key, and passes the answer on', async () => {
  const realFetch = globalThis.fetch
  let sent
  globalThis.fetch = async (url, options) => {
    sent = { url, options }
    return new Response('{"error":"Invalid API Key"}', { status: 401 })
  }
  // The example runs until it is stopped. Let the test end anyway.
  let server
  const { listen } = Server.prototype
  mock.method(Server.prototype, 'listen', function listenUntilTheTestEnds(...options) {
    server = listen.apply(this, options).unref()
    return server
  })
  process.env.EARNINGSCALL_API_KEY = 'SECRET'
  process.env.PORT = '0' // any free port
  await import('../examples/server.mjs')
  if (!server.listening) await once(server, 'listening')
  const address = `http://localhost:${server.address().port}`
  const response = await realFetch(`${address}/live-calls`)
  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'Invalid API Key' })
  assert.deepEqual(sent, { url: 'https://api.earningscall.dev/v4/live', options: { headers: { 'x-api-key': 'SECRET' } } })
  assert.equal((await realFetch(`${address}/other`)).status, 404)

  // Without a connection to the API, it says so and stays up.
  globalThis.fetch = async () => { throw new TypeError('fetch failed') }
  assert.equal((await realFetch(`${address}/live-calls`)).status, 502)
  assert.equal((await realFetch(`${address}/live-calls`)).status, 502)
})
