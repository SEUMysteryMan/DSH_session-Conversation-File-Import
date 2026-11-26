import { unzipSync } from 'fflate'
import { KNOWN_SESSION_EVENT_TYPES } from '@deepseek-ai/dsh-session'
import { createSessionFormatCatalogWithChildren } from '@deepseek-ai/dsh-session-format-catalog'
import { assertReleasedV4Relationships } from '@deepseek-ai/dsh-session-format-v3-to-v4'

const MAIN_LOG_NAME = /^session(?:\.v[1-9][0-9]*)?\.jsonl$/u
const SUBAGENT_LOG_NAME = /^subagents\/.+\/session(?:\.v[1-9][0-9]*)?\.jsonl$/u
const MEDIA_TYPES = new Map([
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
])

/** A safe, user-reportable import failure. */
export class SessionImportError extends Error {
  constructor(code, message, options) {
    super(message, options)
    this.name = 'SessionImportError'
    this.code = code
  }
}

function fail(code, message, cause) {
  return new SessionImportError(code, message, cause === undefined ? undefined : { cause })
}

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}

function decodeUtf8(bytes, label) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/u, '')
  } catch (error) {
    throw fail('invalid-file', `${label} is not valid UTF-8`, error)
  }
}

function parseJson(text, label) {
  try {
    return JSON.parse(text)
  } catch (error) {
    throw fail('invalid-file', `${label} is not valid JSON`, error)
  }
}

/** Convert supported JSON and JSONL spellings into physical header/event rows. */
export function sessionRowsFromText(text, maxEvents = 200_000) {
  const trimmed = text.trim()
  if (trimmed === '') throw fail('empty-file', 'The selected file is empty')
  let rows
  const parseLines = () => trimmed.split(/\r?\n/u).map((line, index) => {
    if (line.trim() === '') throw fail('invalid-file', `Session log line ${index + 1} is empty`)
    return parseJson(line, `Session log line ${index + 1}`)
  })
  if (trimmed.startsWith('[')) {
    const parsed = parseJson(trimmed, 'Session file')
    if (!Array.isArray(parsed)) throw fail('invalid-file', 'Session JSON must be an array')
    rows = parsed
  } else if (trimmed.startsWith('{')) {
    let parsed
    try {
      parsed = JSON.parse(trimmed)
    } catch {
      rows = parseLines()
    }
    if (parsed !== undefined) {
      if (isRecord(parsed) && isRecord(parsed.header) && Array.isArray(parsed.events)) {
        rows = [{
          type: 'session',
          delegationDepth: 0,
          ...parsed.header,
        }, ...parsed.events]
      } else if (isRecord(parsed) && parsed.type === 'session') {
        rows = [parsed]
      } else {
        throw fail('invalid-file', 'Session JSON must contain { header, events } or a session header')
      }
    }
  } else {
    rows = parseLines()
  }
  if (rows.length === 0 || !isRecord(rows[0]) || rows[0].type !== 'session') {
    throw fail('invalid-file', 'The first record must be a DSH session header')
  }
  if (rows.length - 1 > maxEvents) {
    throw fail('too-many-events', `The session contains more than ${maxEvents} events`)
  }
  for (let index = 1; index < rows.length; index += 1) {
    if (!isRecord(rows[index])) throw fail('invalid-file', `Session event ${index} is not a JSON object`)
  }
  return rows
}

/** Restore one physical event stream through DSH's released format catalog. */
export function restoreSessionRows(rows) {
  try {
    // A standalone file deliberately supplies no child evidence. ZIP subagent
    // logs are reported separately and never silently guessed into the parent.
    const catalog = createSessionFormatCatalogWithChildren([])
    const restore = catalog.createRestore(rows[0], {
      recovery: 'strict',
      validation: 'transformed',
    })
    for (let index = 1; index < rows.length; index += 1) restore.decodeRow(rows[index])
    const artifact = restore.finish()
    assertReleasedV4Relationships(artifact, KNOWN_SESSION_EVENT_TYPES)
    return artifact
  } catch (error) {
    if (error instanceof SessionImportError) throw error
    throw fail('unsupported-session', `The session log cannot be restored: ${errorMessage(error)}`, error)
  }
}

/**
 * Replace exact Session-id references in copied metadata. Delivery generation
 * markers and historical job ownership carry the source Session id; leaving
 * them unchanged makes the copied log fail current-generation validation.
 * @param events - complete event log copied from the source Session.
 * @param from - source Session id.
 * @param to - new Session id.
 * @returns a detached event log with exact identity references replaced.
 */
export function rewriteSessionIdentity(events, from, to) {
  if (from === to) return events
  const visit = value => {
    if (typeof value === 'string') return value === from ? to : value
    if (Array.isArray(value)) return value.map(visit)
    if (isRecord(value)) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, visit(item)]))
    return value
  }
  return events.map(event => visit(event))
}

/**
 * Revalidate a detached artifact after its identity references were rewritten.
 * @param header - the new Session header.
 * @param events - the rewritten event log.
 * @param inheritedEventCount - inherited prefix length.
 */
export function assertSessionArtifact(header, events, inheritedEventCount) {
  try {
    assertReleasedV4Relationships({ header, events, inheritedEventCount }, KNOWN_SESSION_EVENT_TYPES)
  } catch (error) {
    if (error instanceof SessionImportError) throw error
    throw fail('unsupported-session', `The imported session identity cannot be validated: ${errorMessage(error)}`, error)
  }
}

function looksLikeZip(bytes) {
  return bytes.byteLength >= 4
    && bytes[0] === 0x50 && bytes[1] === 0x4b
    && ((bytes[2] === 3 && bytes[3] === 4) || (bytes[2] === 5 && bytes[3] === 6) || (bytes[2] === 7 && bytes[3] === 8))
}

function inspectZip(bytes) {
  const entries = []
  try {
    unzipSync(bytes, {
      filter(entry) {
        entries.push({ name: entry.name, originalSize: entry.originalSize })
        return false
      },
    })
  } catch (error) {
    throw fail('invalid-archive', `The ZIP archive cannot be read: ${errorMessage(error)}`, error)
  }
  const names = new Set()
  for (const entry of entries) {
    if (names.has(entry.name)) throw fail('invalid-archive', `The ZIP contains duplicate entry ${entry.name}`)
    names.add(entry.name)
  }
  return entries
}

function unzipSelected(bytes, selected, maxBytes, tooLargeCode) {
  let total = 0
  try {
    return unzipSync(bytes, {
      filter(entry) {
        if (!selected.has(entry.name)) return false
        total += entry.originalSize
        if (total > maxBytes) throw fail(tooLargeCode, `Selected ZIP entries exceed ${maxBytes} uncompressed bytes`)
        return true
      },
    })
  } catch (error) {
    if (error instanceof SessionImportError) throw error
    throw fail('invalid-archive', `A ZIP entry cannot be decompressed: ${errorMessage(error)}`, error)
  }
}

function attachmentKey(type, attachment) {
  return `${type}:${String(attachment.attachmentId)}${type === 'file' ? `:${String(attachment.name ?? '')}` : ''}`
}

function collectAttachments(value, found = new Map()) {
  if (Array.isArray(value)) {
    for (const item of value) collectAttachments(item, found)
    return found
  }
  if (!isRecord(value)) return found
  if ((value.type === 'image' || value.type === 'file')
    && isRecord(value.attachment) && typeof value.attachment.attachmentId === 'string') {
    found.set(attachmentKey(value.type, value.attachment), {
      type: value.type,
      attachment: value.attachment,
    })
  }
  for (const item of Object.values(value)) collectAttachments(item, found)
  return found
}

function safeFileName(name) {
  const sanitized = String(name).replace(/[\\/\u0000-\u001f\u007f]/gu, '_')
  return sanitized === '.' || sanitized === '..' || sanitized === '' ? 'file' : sanitized
}

function archivePathOf(ref) {
  const id = String(ref.attachment.attachmentId)
  if (ref.type === 'image') {
    const extension = [...MEDIA_TYPES].find(([, mediaType]) => mediaType === ref.attachment.mediaType)?.[0]
    return extension === undefined ? undefined : `media/${id}${extension}`
  }
  const digest = id.replace(/^sha256:/u, '')
  return `files/${digest.slice(0, 2)}/${digest}/${safeFileName(ref.attachment.name)}`
}

function remapAttachments(value, replacements) {
  if (Array.isArray(value)) return value.map(item => remapAttachments(item, replacements))
  if (!isRecord(value)) return value
  if ((value.type === 'image' || value.type === 'file') && isRecord(value.attachment)) {
    const replacement = replacements.get(attachmentKey(value.type, value.attachment))
    if (replacement !== undefined) return { ...value, attachment: replacement }
  }
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, remapAttachments(item, replacements)]))
}

async function restoreArchiveAttachments(artifact, zipBytes, attachments, limits, signal, warn) {
  const references = [...collectAttachments(artifact.events).values()]
  const replacements = new Map()
  if (references.length === 0) return { events: artifact.events, restored: 0, skipped: 0 }
  if (zipBytes === undefined || attachments === undefined) {
    return { events: artifact.events, restored: 0, skipped: references.length }
  }
  const paths = new Map()
  for (const ref of references) {
    const path = archivePathOf(ref)
    if (path !== undefined) paths.set(attachmentKey(ref.type, ref.attachment), path)
  }
  const entries = unzipSelected(zipBytes, new Set(paths.values()), limits.maxExtractedBytes, 'attachments-too-large')
  let restored = 0
  let skipped = 0
  for (const ref of references) {
    signal?.throwIfAborted()
    const key = attachmentKey(ref.type, ref.attachment)
    const path = paths.get(key)
    const data = path === undefined ? undefined : entries[path]
    if (data === undefined) {
      skipped += 1
      continue
    }
    try {
      let replacement
      if (ref.type === 'image') {
        replacement = await attachments.saveImage({
          data,
          mediaType: ref.attachment.mediaType,
          name: ref.attachment.name,
        })
      } else {
        replacement = await attachments.saveFile({ data, name: ref.attachment.name })
      }
      replacements.set(key, replacement)
      restored += 1
    } catch (error) {
      signal?.throwIfAborted()
      skipped += 1
      warn?.(`session-file-importer: could not restore attachment ${path}: ${errorMessage(error)}`)
    }
  }
  return {
    events: artifact.events.map(event => remapAttachments(event, replacements)),
    restored,
    skipped,
  }
}

function titleOf(events) {
  for (let index = events.length - 1; index >= 0; index -= 1) {
    const event = events[index]
    if (event.type === 'session/title' && typeof event.data?.title === 'string') return event.data.title
  }
  return undefined
}

/** Parse and validate one uploaded file, restoring any attachments carried by a DSH ZIP. */
export async function readSessionFile(options) {
  const { bytes, fileName = 'session.jsonl', attachments, limits, signal, warn } = options
  signal?.throwIfAborted()
  if (!(bytes instanceof Uint8Array)) throw new TypeError('bytes must be a Uint8Array')
  if (bytes.byteLength === 0) throw fail('empty-file', 'The selected file is empty')
  if (bytes.byteLength > limits.maxUploadBytes) {
    throw fail('too-large', `The file exceeds ${limits.maxUploadBytes} bytes`)
  }
  const zipped = looksLikeZip(bytes)
  let logBytes = bytes
  let metadata
  let mainLog
  if (zipped) {
    metadata = inspectZip(bytes)
    const roots = metadata.filter(entry => MAIN_LOG_NAME.test(entry.name))
    if (roots.length !== 1) {
      throw fail('missing-session', 'The ZIP must contain exactly one root session[.vN].jsonl log')
    }
    mainLog = roots[0]
    if (mainLog.originalSize > limits.maxLogBytes) {
      throw fail('log-too-large', `The session log exceeds ${limits.maxLogBytes} bytes`)
    }
    const entries = unzipSelected(bytes, new Set([mainLog.name]), limits.maxLogBytes, 'log-too-large')
    logBytes = entries[mainLog.name]
  } else if (bytes.byteLength > limits.maxLogBytes) {
    throw fail('log-too-large', `The session log exceeds ${limits.maxLogBytes} bytes`)
  }
  const text = decodeUtf8(logBytes, mainLog?.name ?? fileName)
  const rows = sessionRowsFromText(text, limits.maxEvents)
  const artifact = restoreSessionRows(rows)
  const restored = await restoreArchiveAttachments(
    artifact,
    zipped ? bytes : undefined,
    attachments,
    limits,
    signal,
    warn,
  )
  signal?.throwIfAborted()
  return {
    header: artifact.header,
    events: restored.events,
    inheritedEventCount: artifact.inheritedEventCount,
    sourceSessionId: String(artifact.header.id),
    sourceVersion: rows[0].version,
    title: titleOf(restored.events),
    eventCount: restored.events.length,
    subagentCount: zipped ? metadata.filter(entry => SUBAGENT_LOG_NAME.test(entry.name)).length : 0,
    attachmentsRestored: restored.restored,
    attachmentsSkipped: restored.skipped,
    zipped,
  }
}
