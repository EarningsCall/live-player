import { createContext, useContext, useState } from 'react'
import snippets from 'virtual:snippets'
import CopyButton from './CopyButton'

/** Is "Show code and calls" on? */
export const Teaching = createContext(true)

/**
 * A part of the screen, with a label that says which API call or field is behind it.
 * `code` lists the snippets that make it work: [['Tab name', 'snippet name']].
 */
export default function Part({ name, says, code, children }) {
  const teaching = useContext(Teaching)
  // The children keep their place when the labels are off, so the audio plays on.
  return (
    <div className="part" data-part={name}>
      {teaching && <p className="label"><b>{name}</b> <span>{says}</span></p>}
      {children}
      {teaching && code && <CodeBox name={name} code={code} />}
    </div>
  )
}

/** What a click does, next to the button. */
export function Hint({ children }) {
  return useContext(Teaching) ? <span className="hint">{children}</span> : null
}

function CodeBox({ name, code }) {
  const [chosen, setChosen] = useState(code[0][1])
  const { file, html, url, code: text } = snippets[chosen]
  return (
    <details className="code">
      <summary>Code: {name}</summary>
      <div className="code-bar">
        {code.length > 1 && (
          <div className="tabs" role="group" aria-label={`Code: ${name}`}>
            {code.map(([label, snippet]) => (
              <button key={snippet} type="button" aria-pressed={snippet === chosen} onClick={() => setChosen(snippet)}>
                {label}
              </button>
            ))}
          </div>
        )}
        <a href={url}>{file}</a>
        <CopyButton name={chosen} text={text} label="Copy" />
      </div>
      <div className="code-text" tabIndex={0} dangerouslySetInnerHTML={{ __html: html }} />
    </details>
  )
}
