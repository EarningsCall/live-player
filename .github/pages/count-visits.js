// Counts visits to https://earningscall.github.io/live-player/ in PostHog.
//
// Only deploy.yml adds this file, and only to the published page. The app in src/ has no tracking
// in it, so a copy that you run sends us no visit data.
//
// It sets no cookie, stores nothing in the browser, and never reads the API key field.

const CAPTURE_URL = 'https://us.i.posthog.com/i/v0/e/'
// This key is public by design. It can only send events.
const PROJECT_KEY = 'phc_WgVSA3kzH5x5U9U22VT4OhpYZgv0LjHMDtm2M95G6FD'

// A fork runs the same deploy.yml, and its visitors are not ours to count. PostHog drops the browser
// name from events without a cookie, so robots cannot be filtered out later.
const shouldCount =
  location.host === 'earningscall.github.io' &&
  !navigator.webdriver &&
  !/bot|crawl|spider|headless/i.test(navigator.userAgent)

function send(event, properties) {
  if (!shouldCount) return
  const body = JSON.stringify({
    api_key: PROJECT_KEY,
    event,
    // PostHog replaces this ID with a hash that changes every day, and then drops the address and
    // the browser name that it made the hash from.
    distinct_id: '$posthog_cookieless',
    timestamp: new Date().toISOString(),
    properties: {
      $cookieless_mode: true,
      $process_person_profile: false,
      $raw_user_agent: navigator.userAgent,
      $timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      $host: location.host,
      $current_url: location.origin + location.pathname,
      ...properties,
    },
  })
  // keepalive lets the request finish when a click leaves the page. An ad blocker makes it fail,
  // and the page must work the same without it.
  fetch(CAPTURE_URL, { method: 'POST', body, keepalive: true }).catch(() => {})
}

// Not PostHog's own "$pageview", so that these visits stay apart from our website's.
send('live_player_opened', { $referrer: document.referrer || '$direct' })

// The text of the button that is pressed. A live call needs an API key that works.
const MODES = { 'Demo call': 'demo', 'Live calls': 'live' }

// Once for each call that is opened, when its sound starts. Pause and Play don't count again.
const counted = new WeakSet()
document.addEventListener(
  'playing',
  ({ target }) => {
    if (counted.has(target)) return
    counted.add(target)
    const button = document.querySelector('.modes [aria-pressed="true"]')
    // "unknown" shows up in PostHog if somebody renames a button and forgets this file.
    send('live_player_call_played', { mode: MODES[button?.textContent] ?? 'unknown' })
  },
  true, // Media events don't bubble.
)

const countCodeLink = ({ target }) => {
  if (target.closest('a[href^="https://github.com/EarningsCall/live-player"]')) send('live_player_code_opened')
}
document.addEventListener('click', countCodeLink)
// The middle button opens a link in a new tab. Browsers don't call that a click.
document.addEventListener('auxclick', (event) => {
  if (event.button === 1) countCodeLink(event)
})

// Which piece of code people copy: the name of the piece, "curl" or "program".
document.addEventListener('click', ({ target }) => {
  const button = target.closest('[data-copy]')
  if (button) send('live_player_code_copied', { code: button.dataset.copy })
})
