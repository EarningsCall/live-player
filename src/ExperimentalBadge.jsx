/** For a part of the API that may still change. `note` shows when you point at the badge. */
export default function ExperimentalBadge({ note = 'The live transcript is experimental. It may change.' }) {
  return (
    <span className="experimental" title={note}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path className="liquid" d="M4.9 10h6.2l1.9 3.2a.9.9 0 0 1-.8 1.3H3.8a.9.9 0 0 1-.8-1.3z" />
        <circle cx="6.9" cy="11" r="0.9" />
        <circle cx="9.2" cy="11" r="0.7" />
        <path className="glass" d="M5.7 1.5h4.6M6.6 1.5v4.7L2.7 13a1 1 0 0 0 .9 1.5h8.8a1 1 0 0 0 .9-1.5L9.4 6.2V1.5" />
      </svg>
      Experimental
    </span>
  )
}
