import { useEffect, useState } from 'react'

const STEPS = [
  {
    target: '[data-part="Calls"]',
    text: 'This list is the answer to one request, GET /v4/live. Each call in it has the links to its audio and its transcript.',
  },
  {
    openLog: true,
    target: '[data-part="API calls"]',
    text: 'Every request that this page sends to the API appears here. Click a row to see what was sent and what came back.',
  },
  {
    openCall: true,
    target: '[data-part="Player"]',
    text: 'You are now in a call. Its streaming_url is a normal HLS audio stream, so any HLS player can play it.',
  },
  {
    target: '[data-part="Transcript"]',
    text: 'The page asks poll_url for new text every 3 seconds. The cursor is the number of the first piece it does not have yet.',
  },
  {
    target: '[data-part="Transcript"] .code',
    text: 'Open the code under any part. It is cut from the source of this page, so it is the code that is running now.',
  },
  {
    openLog: true,
    target: '.log-footer',
    text: 'Drop the connection and watch the log. The page asks again with the same cursor, so no words are lost.',
  },
  {
    target: '.playground',
    text: 'Here you can change a small program and run it. It works with the key "demo", or with your own.',
  },
]

/** Points at each part of the page in turn. */
export default function Tour({ onClose }) {
  const [number, setNumber] = useState(0)
  const [noCall, setNoCall] = useState(false)
  const step = STEPS[number]

  useEffect(() => {
    // On a small screen the list of API calls is a closed bar. Open it for this step only.
    const bar = step.openLog && document.querySelector('.log-toggle[aria-expanded="false"]')
    if (bar) bar.click()
    let target
    const pointAt = () => {
      target = document.querySelector(step.target)
      if (!target) return
      observer.disconnect()
      target.classList.add('toured')
      target.scrollIntoView({ block: 'center' })
    }
    // A call can take a moment to open, so wait until its part of the page is there.
    const observer = new MutationObserver(pointAt)
    observer.observe(document.body, { childList: true, subtree: true })
    pointAt()
    return () => {
      observer.disconnect()
      target?.classList.remove('toured')
      if (bar?.getAttribute('aria-expanded') === 'true') bar.click() // unless the visitor closed it
    }
  }, [step])

  const next = () => {
    if (number === STEPS.length - 1) return onClose()
    const { openCall, target } = STEPS[number + 1]
    if (openCall && !document.querySelector(target)) {
      const card = document.querySelector('[data-event-card]')
      if (!card) return setNoCall(true)
      card.click()
    }
    setNoCall(false)
    return setNumber(number + 1)
  }

  return (
    <section className="tour" aria-label="Tour">
      <p aria-live="polite">
        {noCall ? 'The next step needs a call, and the list has none yet. If it shows an error, press Retry there. Then press Next.' : step.text}
      </p>
      <div>
        <small>{number + 1} of {STEPS.length}</small>
        <button type="button" className="small" onClick={onClose}>Close</button>
        <button type="button" className="small primary" onClick={next}>
          {number === STEPS.length - 1 ? 'Done' : 'Next'}
        </button>
      </div>
    </section>
  )
}
