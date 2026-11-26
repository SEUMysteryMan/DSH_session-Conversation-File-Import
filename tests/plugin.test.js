import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { apply } from '../index.js'
import { sessionText } from './fixtures.js'

const limits = {
  maxUploadBytes: 4 * 1024 * 1024,
  maxLogBytes: 4 * 1024 * 1024,
  maxExtractedBytes: 4 * 1024 * 1024,
  maxEvents: 1000,
}

async function fixture() {
  let route
  let tool
  const effects = []
  const stored = new Map()
  const attached = []
  const workspace = {
    id: 'workspace-target',
    path: 'F:\\target-workspace',
    title: 'Target',
    async status() { return 'ok' },
    async attachSession(id) { attached.push(String(id)) },
  }
  const ctx = {
    sessionPersistence: {
      async create(header) {
        const record = { header, events: [], flushed: false, closed: false }
        stored.set(String(header.id), record)
        return {
          async append(events) { record.events.push(...events) },
          async flush() { record.flushed = true },
          async close() { record.closed = true },
        }
      },
    },
    workspaceRegistry: {
      get: id => id === workspace.id ? workspace : undefined,
      resolveByPath: async path => path === workspace.path ? workspace : undefined,
    },
    connection: {
      fetch: {
        register(value) {
          route = value
          return async () => {}
        },
      },
    },
    tools: {
      register(value) {
        tool = value
        return () => {}
      },
    },
    get(name) {
      if (name === 'attachments') return undefined
      if (name === 'sessionProjectionCache') return { coldSnapshot() {} }
      return undefined
    },
    effect(callback) { effects.push(callback()); return () => {} },
    logger: { warn() {}, error() {} },
  }
  apply(ctx, limits)
  assert.ok(route)
  assert.ok(tool)
  return {
    route,
    tool,
    stored,
    attached,
    workspace,
    async close() {
      for (const effect of effects) {
        const dispose = await effect
        if (typeof dispose === 'function') await dispose()
      }
    },
  }
}

test('browser route and Agent tool execute the same import operation', async () => {
  const app = await fixture()
  const temp = await mkdtemp(join(process.cwd(), 'tests', '.tmp-session-import-'))
  try {
    const text = sessionText()
    const bytes = new TextEncoder().encode(text)
    const query = new URLSearchParams({ workspaceId: app.workspace.id, name: 'session.v4.jsonl' })
    const response = await app.route.fetch(new Request(`http://local/api/session-file-import?${query}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream' },
      body: bytes,
    }))
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.equal(payload.ok, true)

    const filePath = join(temp, 'session.v4.jsonl')
    await writeFile(filePath, text, 'utf8')
    const toolResult = await app.tool.execute({ path: filePath }, {
      signal: new AbortController().signal,
      agent: { session: { header: { cwd: app.workspace.path } } },
    })
    assert.equal(toolResult.eventCount, payload.value.eventCount)
    assert.equal(toolResult.sourceSessionId, payload.value.sourceSessionId)
    assert.equal(toolResult.attachmentsSkipped, payload.value.attachmentsSkipped)
    assert.notEqual(toolResult.sessionId, payload.value.sessionId)
    assert.equal(app.stored.size, 2)
    assert.deepEqual(new Set(app.attached), new Set([toolResult.sessionId, payload.value.sessionId]))
    for (const record of app.stored.values()) {
      assert.equal(record.events.length, 8)
      assert.equal(record.flushed, true)
      assert.equal(record.closed, true)
      assert.equal(record.header.cwd, app.workspace.path)
    }
    assert.match(app.tool.output.render({}, toolResult)[0].text, /Created Session/u)
  } finally {
    await rm(temp, { recursive: true, force: true })
    await app.close()
  }
})

test('GET exposes upload limits without creating a Session', async () => {
  const app = await fixture()
  try {
    const response = await app.route.fetch(new Request(`http://local/api/session-file-import?${randomUUID()}`))
    const payload = await response.json()
    assert.equal(response.status, 200)
    assert.deepEqual(payload, {
      ok: true,
      value: {
        maxUploadBytes: limits.maxUploadBytes,
        maxLogBytes: limits.maxLogBytes,
        maxEvents: limits.maxEvents,
      },
    })
    assert.equal(app.stored.size, 0)
  } finally {
    await app.close()
  }
})
