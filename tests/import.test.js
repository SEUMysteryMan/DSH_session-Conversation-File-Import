import assert from 'node:assert/strict'
import { test } from 'node:test'
import { importSession } from '../lib/import.js'
import { assertSessionArtifact, rewriteSessionIdentity } from '../lib/session.js'
import { sessionRows, sessionText } from './fixtures.js'

const limits = {
  maxUploadBytes: 4 * 1024 * 1024,
  maxLogBytes: 4 * 1024 * 1024,
  maxExtractedBytes: 4 * 1024 * 1024,
  maxEvents: 1000,
}

test('import writes an independent cold Session and attaches it to the Workspace', async () => {
  const calls = []
  const workspace = {
    id: 'workspace-target',
    path: 'F:\\target-workspace',
    title: 'Target',
    async status() { return 'ok' },
    async attachSession(id) { calls.push(['attach', String(id)]) },
  }
  const handle = {
    async append(events) { calls.push(['append', events.length]) },
    async flush() { calls.push(['flush']) },
    async close() { calls.push(['close']) },
  }
  const result = await importSession({
    workspaceRegistry: { get: id => id === workspace.id ? workspace : undefined },
    sessionPersistence: {
      async create(header, options) {
        calls.push(['create', header, options.inheritedEventCount])
        return handle
      },
    },
    projectionCache: {
      coldSnapshot(header, inherited, events) { calls.push(['projection', header.id, inherited, events.length]) },
    },
    limits,
    createId: () => 'new-session-id',
    warn: () => {},
  }, {
    bytes: new TextEncoder().encode(sessionText()),
    fileName: 'session.v4.jsonl',
    workspaceId: workspace.id,
    signal: new AbortController().signal,
  })
  assert.equal(result.sessionId, 'new-session-id')
  assert.equal(result.sourceSessionId, 'source-session')
  assert.equal(result.eventCount, 8)
  const create = calls.find(call => call[0] === 'create')
  assert.equal(create[1].id, 'new-session-id')
  assert.equal(create[1].cwd, workspace.path)
  assert.equal(create[1].version, 4)
  assert.equal(create[1].parentSession, undefined)
  assert.equal(create[1].origin, undefined)
  assert.equal(create[1].agentPreset, undefined)
  assert.equal(create[1].delegationDepth, undefined)
  assert.deepEqual(calls.filter(call => ['append', 'flush', 'close', 'attach'].includes(call[0])).map(call => call[0]), [
    'append', 'flush', 'close', 'attach',
  ])
  assert.ok(calls.some(call => call[0] === 'projection'))
})

test('a missing Workspace is rejected before persistence', async () => {
  let created = false
  await assert.rejects(importSession({
    workspaceRegistry: { get: () => undefined },
    sessionPersistence: { create: async () => { created = true } },
    limits,
    createId: () => 'unused',
  }, {
    bytes: new TextEncoder().encode(sessionText()),
    workspaceId: 'missing',
    signal: new AbortController().signal,
  }), error => error.code === 'workspace-not-found')
  assert.equal(created, false)
})

test('rewrites delivery markers and job ownership to the new Session identity', async () => {
  const rows = sessionRows()
  const sourceId = rows[0].id
  rows.push({
    type: 'session-log-deepseek/delivery-accepted',
    seq: rows.length - 1,
    time: 1_700_000_010_000,
    data: { sessionId: sourceId, sessionFormatVersion: 4, throughSeq: 0 },
  })
  rows.push({
    type: 'job/registered',
    seq: rows.length - 1,
    time: 1_700_000_011_000,
    data: {
      jobId: 'pwsh-imported',
      owner: sourceId,
      kind: 'pwsh',
      label: 'test',
      startedAt: 1_700_000_011_000,
      toolCall: { callId: 'call-imported', rootCallId: 'call-imported' },
    },
  })
  rows.push({
    type: 'job/settled',
    seq: rows.length - 1,
    time: 1_700_000_012_000,
    data: {
      jobId: 'pwsh-imported',
      owner: sourceId,
      kind: 'pwsh',
      label: 'test',
      startedAt: 1_700_000_011_000,
      toolCall: { callId: 'call-imported', rootCallId: 'call-imported' },
      finishedAt: 1_700_000_012_000,
      status: 'completed',
      cause: 'producer',
      producerReported: true,
      detail: 'exit code: 0',
    },
  })
  const newHeader = {
    version: 4,
    id: 'new-session-id',
    createdAt: rows[0].createdAt,
    cwd: 'F:\\target-workspace',
    isSeeded: false,
  }
  const sourceEvents = rows.slice(1)
  assert.throws(
    () => assertSessionArtifact(newHeader, sourceEvents, 0),
    error => /wrong Session/u.test(error.message),
    'an unrewritten delivery marker must fail current-generation validation',
  )
  const rewritten = rewriteSessionIdentity(sourceEvents, sourceId, newHeader.id)
  assert.doesNotThrow(() => assertSessionArtifact(newHeader, rewritten, 0))

  let stored
  const workspace = {
    id: 'workspace-target',
    path: newHeader.cwd,
    title: 'Target',
    async status() { return 'ok' },
    async attachSession() {},
  }
  const result = await importSession({
    workspaceRegistry: { get: id => id === workspace.id ? workspace : undefined },
    sessionPersistence: {
      async create() {
        return {
          async append(events) { stored = events },
          async flush() {},
          async close() {},
        }
      },
    },
    limits,
    createId: () => newHeader.id,
  }, {
    bytes: new TextEncoder().encode(`${rows.map(row => JSON.stringify(row)).join('\n')}\n`),
    workspaceId: workspace.id,
    signal: new AbortController().signal,
  })
  assert.equal(result.sessionId, newHeader.id)
  assert.ok(stored)
  assert.equal(JSON.stringify(stored).includes(sourceId), false)
  const delivery = stored.find(event => event.type === 'session-log-deepseek/delivery-accepted')
  assert.equal(delivery.data.sessionId, newHeader.id)
  const jobs = stored.filter(event => event.type === 'job/registered' || event.type === 'job/settled')
  assert.equal(jobs.length, 2)
  assert.ok(jobs.every(event => event.data.owner === newHeader.id))
})
