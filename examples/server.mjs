// Keeps your API key on your server. Run it with: EARNINGSCALL_API_KEY=... node examples/server.mjs
import { createServer } from 'node:http'

const LIVE_CALLS_URL = 'https://api.earningscall.dev/v4/live'
const PORT = process.env.PORT ?? 3000

// #region server
// Your page asks your server for the live calls, and only your server knows the key. The links in
// the answer need no key, so the browser can use them directly.
createServer(async (request, response) => {
  if (request.url !== '/live-calls') return response.writeHead(404).end()
  try {
    const answer = await fetch(LIVE_CALLS_URL, {
      headers: { 'x-api-key': process.env.EARNINGSCALL_API_KEY },
    })
    const body = await answer.text()
    response.writeHead(answer.status, { 'content-type': 'application/json' }).end(body)
  } catch {
    // Without this, one lost connection to the API would stop your server.
    response.writeHead(502, { 'content-type': 'application/json' }).end('{"error":"Could not reach the EarningsCall API"}')
  }
}).listen(PORT)
// #endregion
