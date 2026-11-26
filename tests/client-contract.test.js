import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

const root = new URL('../', import.meta.url)

async function read(relative) {
  return await readFile(new URL(relative, root), 'utf8')
}

function parseDictionary(source, name) {
  const marker = `const ${name} = `
  const start = source.indexOf(marker)
  assert.ok(start >= 0, `${name} dictionary is present`)
  const valueStart = start + marker.length
  const end = source.indexOf('\n\n    const ', valueStart)
  assert.ok(end > valueStart, `${name} dictionary is closed`)
  return Function(`"use strict"; return (${source.slice(valueStart, end).trim()})`)()
}

test('client dictionaries stay complete and cover every rendered key', async () => {
  const source = await read('client.js')
  const zh = parseDictionary(source, 'zh')
  const en = parseDictionary(source, 'en')
  assert.deepEqual(Object.keys(en).sort(), Object.keys(zh).sort())
  const referenced = new Set([...source.matchAll(/'(?:action|dialog|file|workspace|running|result|error)\.[^']+'/gu)]
    .map(match => match[0].slice(1, -1)))
  for (const key of referenced) assert.ok(Object.hasOwn(zh, key), `missing zh key ${key}`)
})

test('client uses theme tokens and host surfaces without package imports or portals', async () => {
  const source = await read('client.js')
  const css = /const CSS = `([\s\S]*?)`\n/u.exec(source)?.[1]
  assert.ok(css, 'CSS block is present')
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b/iu)
  assert.doesNotMatch(source, /@deepseek-ai\/dsh-client/u)
  assert.doesNotMatch(source, /createPortal|document\.body/u)
  assert.match(source, /'aria-modal': 'true'/u)
  assert.match(source, /role: 'alert'/u)
  assert.match(source, /role: 'status'/u)
  assert.match(source, /'sidebar\.session\.action'/u)
  assert.match(source, /'shell\.overlay'/u)
})

test('manifest exports every required local display and runtime resource', async () => {
  const pkg = JSON.parse(await read('package.json'))
  assert.equal(pkg.exports['./client'], './client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  assert.equal(pkg.exports['./locale/*.json'], './locale/*.json')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.equal(pkg.dsh.client.platform, 'web')
  for (const expected of ['index.js', 'client.js', 'lib', 'cordis.patch.yml', 'icon.svg', 'README.md']) {
    assert.ok(pkg.files.includes(expected), `files includes ${expected}`)
  }
  for (const locale of ['zh', 'en']) {
    const meta = JSON.parse(await read(`locale/${locale}.json`)).meta
    assert.ok(typeof meta.title === 'string' && meta.title.length > 0)
    assert.ok(typeof meta.description === 'string' && meta.description.length > 0)
  }
})
