export const FILE_DIGEST = 'a'.repeat(64)

export function sessionRows({ withAttachments = false } = {}) {
  const header = {
    type: 'session',
    version: 4,
    id: 'source-session',
    createdAt: 1_700_000_000_000,
    cwd: 'F:\\source-workspace',
    parentSession: 'old-parent',
    isSeeded: false,
    origin: 'subagent',
    delegationDepth: 2,
    agentPreset: 'missing-preset',
  }
  const content = [{ type: 'text', text: 'hello from the source' }]
  if (withAttachments) {
    content.unshift(
      { type: 'file', attachment: { attachmentId: `sha256:${FILE_DIGEST}`, name: 'note.txt', bytes: 3 } },
      { type: 'image', attachment: { attachmentId: 'image-source', mediaType: 'image/png', bytes: 3, width: 1, height: 1, name: 'pixel.png' } },
    )
  }
  const rows = [header]
  const add = (type, data, extra = {}) => {
    rows.push({ type, seq: rows.length - 1, time: 1_700_000_000_000 + rows.length * 1000, data, ...extra })
  }
  add('turn/start', { turn: 1 })
  add('step/start', { turn: 1, step: 1 })
  add('system/message', {
    turn: 1,
    step: 1,
    message: { id: 'system-1', role: 'system', content: [], source: { kind: 'system-prompt' } },
  }, { surfaceOp: 'append' })
  add('user/message', {
    id: 'user-1', role: 'user', content, source: { kind: 'user' },
  }, { surfaceOp: 'append' })
  add('assistant/message', {
    turn: 1,
    step: 1,
    message: {
      id: 'assistant-1',
      role: 'assistant',
      content: [{ type: 'text', text: 'hello from the assistant' }],
      source: { kind: 'model', provider: 'test', model: 'test-model' },
    },
    stream: [],
  }, { surfaceOp: 'append' })
  add('step/end', { turn: 1, step: 1 })
  add('turn/end', { turn: 1, reason: { kind: 'completed' } })
  add('session/title', { title: 'Imported test conversation', messageSeqs: [], source: { kind: 'user' } })
  return rows
}

export function sessionText(options) {
  return `${sessionRows(options).map(row => JSON.stringify(row)).join('\n')}\n`
}
