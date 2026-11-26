import { randomUUID } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { basename } from 'node:path'
import Schema from '@deepseek-ai/schemastery'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { importSession } from './lib/import.js'
import { SessionImportError } from './lib/session.js'

const ROUTE = '/api/session-file-import'

export const name = 'session-file-importer'
export const inject = ['connection', 'sessionPersistence', 'workspaceRegistry', 'tools']

export const Config = Schema.object({
  maxUploadBytes: Schema.natural().min(1).default(64 * 1024 * 1024)
    .description('Largest uploaded file, in bytes.'),
  maxLogBytes: Schema.natural().min(1).default(128 * 1024 * 1024)
    .description('Largest uncompressed session log, in bytes.'),
  maxExtractedBytes: Schema.natural().min(1).default(512 * 1024 * 1024)
    .description('Largest total size of attachment entries extracted from one ZIP.'),
  maxEvents: Schema.natural().min(1).default(200_000)
    .description('Largest number of events accepted in one imported session.'),
})

/** One process-wide import slot shared by the browser route and Agent tool. */
function createClaimGate() {
  let active
  return {
    claim() {
      if (active !== undefined) return undefined
      const controller = new AbortController()
      const { promise: settled, resolve: settle } = Promise.withResolvers()
      active = { controller, settled }
      let released = false
      return {
        signal: controller.signal,
        release() {
          if (released) return
          released = true
          active = undefined
          settle()
        },
      }
    },
    async close() {
      const current = active
      if (current === undefined) return
      current.controller.abort()
      await current.settled
    },
  }
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    },
  })
}

function failure(error, logger) {
  if (error instanceof SessionImportError) {
    if (error.code !== 'busy') logger.warn(`session-file-importer: ${error.code}: ${error.message}`)
    const status = error.code === 'busy' ? 409 : error.code.startsWith('workspace-') ? 400 : 422
    return json({ ok: false, error: { code: error.code, message: error.message } }, status)
  }
  logger.error('session-file-importer: import failed', error)
  return json({ ok: false, error: { code: 'internal', message: 'The session import failed unexpectedly' } }, 500)
}

async function readBounded(request, limit, signal) {
  const declaredText = request.headers.get('content-length')
  const declared = declaredText === null ? Number.NaN : Number(declaredText)
  if (Number.isFinite(declared) && declared > limit) {
    await request.body?.cancel()
    throw new SessionImportError('too-large', `The file exceeds ${limit} bytes`)
  }
  let buffer = new Uint8Array(Number.isSafeInteger(declared) && declared >= 0 ? declared : 0)
  let total = 0
  if (request.body !== null) {
    const reader = request.body.getReader()
    const stop = () => { reader.cancel(signal.reason).catch(() => undefined) }
    signal.addEventListener('abort', stop, { once: true })
    try {
      for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
        const end = total + chunk.value.byteLength
        if (end > limit) {
          await reader.cancel()
          throw new SessionImportError('too-large', `The file exceeds ${limit} bytes`)
        }
        if (end > buffer.byteLength) {
          const grown = new Uint8Array(Math.min(limit, Math.max(end, buffer.byteLength * 2, 64 * 1024)))
          grown.set(buffer.subarray(0, total))
          buffer = grown
        }
        buffer.set(chunk.value, total)
        total = end
      }
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
  signal.throwIfAborted()
  return total === buffer.byteLength ? buffer : buffer.subarray(0, total)
}

export function apply(ctx, config) {
  const gate = createClaimGate()
  const dependencies = {
    sessionPersistence: ctx.sessionPersistence,
    workspaceRegistry: ctx.workspaceRegistry,
    projectionCache: ctx.get('sessionProjectionCache'),
    attachments: ctx.get('attachments'),
    limits: config,
    createId: () => randomUUID(),
    warn: message => { ctx.logger.warn(message) },
  }

  ctx.effect(() => ctx.connection.fetch.register({
    path: ROUTE,
    methods: ['GET', 'POST'],
    requestBody: 'streaming',
    async fetch(request) {
      if (request.method === 'GET') {
        return json({
          ok: true,
          value: {
            maxUploadBytes: config.maxUploadBytes,
            maxLogBytes: config.maxLogBytes,
            maxEvents: config.maxEvents,
          },
        })
      }
      if (request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase() !== 'application/octet-stream') {
        return json({ ok: false, error: { code: 'content-type', message: 'Content-Type must be application/octet-stream' } }, 415)
      }
      const claim = gate.claim()
      if (claim === undefined) {
        await request.body?.cancel()
        return json({ ok: false, error: { code: 'busy', message: 'Another session import is running' } }, 409)
      }
      const signal = AbortSignal.any([claim.signal, request.signal])
      try {
        const url = new URL(request.url)
        const workspaceId = url.searchParams.get('workspaceId')
        if (workspaceId === null || workspaceId === '') {
          await request.body?.cancel()
          throw new SessionImportError('workspace-not-found', 'workspaceId is required')
        }
        const bytes = await readBounded(request, config.maxUploadBytes, signal)
        const result = await importSession(dependencies, {
          bytes,
          fileName: url.searchParams.get('name') ?? 'session.jsonl',
          workspaceId,
          signal,
        })
        return json({ ok: true, value: result })
      } catch (error) {
        if (signal.aborted && !(error instanceof SessionImportError)) {
          return json({ ok: false, error: { code: 'cancelled', message: 'The import was cancelled' } }, 400)
        }
        return failure(error, ctx.logger)
      } finally {
        claim.release()
      }
    },
  }), 'session-file-importer: upload route')

  ctx.effect(() => () => gate.close(), 'session-file-importer: running import')

  ctx.tools.register(defineTool({
    name: 'session_import',
    description: 'Import a DSH session JSONL, JSON, or session-log ZIP file from an absolute Host path as a new conversation. The original session is unchanged. ZIP import restores the main conversation and available attachments; subagent logs are not imported.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute path of the .jsonl, .json, or .zip session file.' },
      workspaceId: { type: 'string', description: 'Workspace receiving the new conversation. Omit to use the current Session workspace.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          sessionId: { type: 'string', required: true },
          workspaceId: { type: 'string', required: true },
          workspaceTitle: { type: 'string', required: true },
          sourceSessionId: { type: 'string', required: true },
          sourceVersion: { type: 'integer', required: true },
          title: { oneOf: [{ type: 'string' }, { type: 'null' }], required: true },
          eventCount: { type: 'integer', required: true },
          subagentCount: { type: 'integer', required: true },
          attachmentsRestored: { type: 'integer', required: true },
          attachmentsSkipped: { type: 'integer', required: true },
          zipped: { type: 'boolean', required: true },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: `Created Session ${value.sessionId} in ${value.workspaceTitle} with ${value.eventCount} events. ${value.attachmentsRestored} attachments restored; ${value.attachmentsSkipped} references not restored. ${value.subagentCount} subagent logs omitted.`,
      }],
    },
    presentCall: args => ({ card: 'generic', title: 'Import session file', kind: 'other', rawInput: args }),
    async execute(args, exec) {
      const claim = gate.claim()
      if (claim === undefined) throw new SessionImportError('busy', 'Another session import is running')
      try {
        const signal = AbortSignal.any([claim.signal, exec.signal])
        let workspaceId = args.workspaceId
        if (workspaceId === undefined) {
          const cwd = exec.agent?.session.header.cwd
          if (cwd !== undefined) workspaceId = (await ctx.workspaceRegistry.resolveByPath(cwd))?.id
        }
        if (workspaceId === undefined) {
          throw new SessionImportError('workspace-not-found', 'No current Workspace could be resolved; pass workspaceId explicitly')
        }
        const info = await stat(args.path)
        if (!info.isFile()) throw new SessionImportError('invalid-file', `${args.path} is not a file`)
        if (info.size > config.maxUploadBytes) {
          throw new SessionImportError('too-large', `The file exceeds ${config.maxUploadBytes} bytes`)
        }
        const bytes = await readFile(args.path, { signal })
        return await importSession(dependencies, {
          bytes,
          fileName: basename(args.path),
          workspaceId,
          signal,
        })
      } finally {
        claim.release()
      }
    },
  }))
}
