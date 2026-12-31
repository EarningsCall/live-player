import { useEffect, useState } from 'react'

/** `name` says what is copied. .github/pages/count-visits.js counts it on the published page. */
export default function CopyButton({ name, text, label }) {
  const [result, setResult] = useState(null)

  useEffect(() => {
    if (!result) return undefined
    const timer = setTimeout(() => setResult(null), 2_000)
    return () => clearTimeout(timer)
  }, [result])

  const copy = () => navigator.clipboard.writeText(text).then(
    () => setResult('Copied'),
    () => setResult('Could not copy'), // the visitor or the browser said no
  )

  return <button type="button" className="small" data-copy={name} onClick={copy}>{result ?? label}</button>
}
