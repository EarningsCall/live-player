import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import snippets, { cutRegions } from '../snippets.js'

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

test('cuts the marked lines, moves them to the left, and knows their line numbers', () => {
  const source = 'one\n  // #region part\n  if (a) {\n    b()\n  }\n  // #endregion\nlast'
  assert.deepEqual(cutRegions(source), [{ name: 'part', firstLine: 3, lastLine: 5, code: 'if (a) {\n  b()\n}' }])
})

test('finds the pieces in a file with Windows line endings', () => {
  assert.equal(cutRegions('// #region part\r\na()\r\n// #endregion\r\n')[0].code, 'a()')
})

test('a piece without an end stops the build', () => {
  assert.throws(() => cutRegions('// #region part\na()'), /part has no #endregion/)
})

test('links to master when there is no git history, as in a ZIP from GitHub', async (t) => {
  const { GITHUB_SHA, GIT_DIR } = process.env
  t.after(() => {
    delete process.env.GIT_DIR
    Object.assign(process.env, GITHUB_SHA && { GITHUB_SHA }, GIT_DIR && { GIT_DIR })
  })
  delete process.env.GITHUB_SHA
  process.env.GIT_DIR = '/does-not-exist'
  const module = await snippets().load.call({ addWatchFile() {} }, '\0virtual:snippets')
  assert.match(module, /live-player\/blob\/master\/src\/api\.js#L/)
})

test('every piece of code that a label asks for exists, and is in the file that it names', async () => {
  const plugin = snippets()
  const module = await plugin.load.call({ addWatchFile() {} }, plugin.resolveId('virtual:snippets'))
  const found = JSON.parse(module.replace('export default ', ''))
  const asked = ['src/App.jsx', 'src/TranscriptPanel.jsx']
    .flatMap((file) => [...read(file).matchAll(/\['[^']+', '([a-z-]+)'\]/g)].map((match) => match[1]))
  assert.deepEqual(asked.sort(), Object.keys(found).sort())
  Object.values(found).forEach(({ file, code, url }) => {
    const [, first, last] = url.match(/#L(\d+)-L(\d+)$/).map(Number)
    const lines = read(file).split('\n').slice(first - 1, last)
    assert.deepEqual(code.split('\n').map((line) => line.trim()), lines.map((line) => line.trim()))
  })
})

test('the program in the README is the example that the page runs', () => {
  const example = read('examples/print-transcript.js').replace('../src/liveTranscript.js', './liveTranscript.js')
  assert.ok(read('README.md').includes(example))
})
