const LIVE_CALLS_URL = 'https://api.earningscall.dev/v4/live'

// #region list-calls
/** The calls that are live now. The key `demo` always gets one call, which is always live. */
export async function fetchLiveCalls(apiKey) {
  // Without no-store, a browser can answer from its cache for a minute, even after the key changed.
  const response = await fetch(LIVE_CALLS_URL, { headers: { 'x-api-key': apiKey }, cache: 'no-store' })
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({})) // Not every error has a JSON body.
    throw new Error(error ?? `HTTP ${response.status}`)
  }
  const { events } = await response.json()
  return events
}
// #endregion
