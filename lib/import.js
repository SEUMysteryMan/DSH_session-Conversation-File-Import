import {
  SESSION_FORMAT_VERSION,
  Session,
  SessionId,
  SessionLogOffset,
} from '@deepseek-ai/dsh-session'
import { readSessionFile, rewriteSessionIdentity, assertSessionArtifact, SessionImportError } from './session.js'

/** Write one uploaded session as an independent cold Session in a Workspace. */
export async function importSession(deps, request) {
  const { bytes, fileName, workspaceId, signal = new AbortController().signal } = request
  const workspace = deps.workspaceRegistry.get(workspaceId)
  if (workspace === undefined) {
    throw new SessionImportError('workspace-not-found', `Workspace ${workspaceId} does not exist`)
  }
  if (typeof workspace.status === 'function' && await workspace.status() !== 'ok') {
    throw new SessionImportError('workspace-not-found', `Workspace directory ${workspace.path} is unavailable`)
  }
  const prepared = await readSessionFile({
    bytes,
    fileName,
    attachments: deps.attachments,
    limits: deps.limits,
    signal,
    warn: deps.warn,
  })
  const id = SessionId(deps.createId())
  const inheritedEventCount = SessionLogOffset(prepared.inheritedEventCount)
  const header = {
    version: SESSION_FORMAT_VERSION,
    id,
    createdAt: prepared.header.createdAt,
    cwd: workspace.path,
    isSeeded: prepared.header.isSeeded,
  }
  // Delivery markers and historical job ownership refer to the source Session
  // by its exact id. Rewrite those references before validating the new graph.
  const events = rewriteSessionIdentity(prepared.events, prepared.sourceSessionId, String(id))
  assertSessionArtifact(header, events, inheritedEventCount)
  // Validate the complete graph before creating durable state. Parent/subagent
  // lineage and the source preset are deliberately not carried to the new root.
  Session.create(id, events, header, inheritedEventCount)
  signal.throwIfAborted()
  const handle = await deps.sessionPersistence.create(header, { signal, inheritedEventCount })
  try {
    await handle.append(events, { signal })
    await handle.flush({ signal })
  } finally {
    await handle.close()
  }
  deps.projectionCache?.coldSnapshot(header, inheritedEventCount, events)
  try {
    await workspace.attachSession(id)
  } catch (error) {
    throw new SessionImportError(
      'workspace-attach-failed',
      `Session ${id} was stored but could not be attached to the workspace: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    )
  }
  signal.throwIfAborted()
  return {
    sessionId: String(id),
    workspaceId: String(workspace.id),
    workspaceTitle: workspace.title,
    sourceSessionId: prepared.sourceSessionId,
    sourceVersion: prepared.sourceVersion,
    title: prepared.title ?? null,
    eventCount: prepared.eventCount,
    subagentCount: prepared.subagentCount,
    attachmentsRestored: prepared.attachmentsRestored,
    attachmentsSkipped: prepared.attachmentsSkipped,
    zipped: prepared.zipped,
  }
}
