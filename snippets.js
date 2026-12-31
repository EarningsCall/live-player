// Cuts the code that the page shows out of the files that really run, when the page is built. So
// the code on the page cannot differ from the code that runs.
//
// In a source file, mark a piece with `// #region name` and `// #endregion`.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHighlighter } from 'shiki'

const FILES = [
  'src/api.js',
  'src/liveTranscript.js',
  'src/StreamPlayer.jsx',
  'src/TranscriptPanel.jsx',
  'examples/server.mjs',
]
const VIRTUAL_ID = 'virtual:snippets'
const REPOSITORY = 'https://github.com/EarningsCall/live-player'

/** The marked pieces of one file: [{ name, firstLine, lastLine, code }]. Lines count from 1. */
export function cutRegions(source) {
  const lines = source.split(/\r?\n/) // Git on Windows can change the line endings.
  const regions = []
  lines.forEach((line, index) => {
    const name = line.match(/^\s*\/\/ #region (\S+)$/)?.[1]
    if (!name) return
    const length = lines.slice(index).findIndex((later) => /^\s*\/\/ #endregion$/.test(later))
    if (length === -1) throw new Error(`#region ${name} has no #endregion`)
    const body = lines.slice(index + 1, index + length)
    const indents = body.filter((text) => text.trim()).map((text) => text.search(/\S/))
    const indent = Math.min(...indents)
    regions.push({
      name,
      firstLine: index + 2,
      lastLine: index + length,
      code: body.map((text) => text.slice(indent)).join('\n'),
    })
  })
  return regions
}

// Links to the exact version that is published, so that the line numbers stay right.
const version = () => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return 'master' // GitHub's "Download ZIP" has no git history, and git may not be installed.
  }
}

/** Vite plugin: `import snippets from 'virtual:snippets'` gives { [name]: { file, code, html, url } }. */
export default function snippets() {
  return {
    name: 'snippets',
    resolveId: (id) => (id === VIRTUAL_ID ? `\0${VIRTUAL_ID}` : undefined),
    async load(id) {
      if (id !== `\0${VIRTUAL_ID}`) return undefined
      const highlighter = await createHighlighter({ themes: ['github-dark-default'], langs: ['jsx'] })
      const found = {}
      for (const file of FILES) {
        const path = fileURLToPath(new URL(file, import.meta.url))
        this.addWatchFile(path)
        for (const { name, firstLine, lastLine, code } of cutRegions(readFileSync(path, 'utf8'))) {
          found[name] = {
            file,
            code,
            html: highlighter.codeToHtml(code, { lang: 'jsx', theme: 'github-dark-default' }),
            url: `${REPOSITORY}/blob/${version()}/${file}#L${firstLine}-L${lastLine}`,
          }
        }
      }
      highlighter.dispose()
      return `export default ${JSON.stringify(found)}`
    },
  }
}
