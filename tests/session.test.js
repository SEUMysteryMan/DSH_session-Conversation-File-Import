import assert from 'node:assert/strict'
import { test } from 'node:test'
import { zipSync } from 'fflate'
import { readSessionFile, sessionRowsFromText } from '../lib/session.js'
import { FILE_DIGEST, sessionRows, sessionText } from './fixtures.js'

const limits = {
  maxUploadBytes: 4 * 1024 * 1024,
  maxLogBytes: 4 * 1024 * 1024,
  maxExtractedBytes: 4 * 1024 * 1024,
  maxEvents: 1000,
}

const encoder = new TextEncoder()

function contentBlocks(prepared, type) {
  const blocks = []
  const visit = value => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item)
    } else if (value && typeof value === 'object') {
      if (value.type === type) blocks.push(value)
      for (const item of Object.values(value)) visit(item)
    }
  }
  visit(prepared.events)
  return blocks
}

test('JSONL and JSON wrapper describe the same session', async () => {
  const text = sessionText()
  const fromJsonl = await readSessionFile({ bytes: encoder.encode(text), limits })
  const wrapped = JSON.stringify({ header: sessionRows()[0], events: sessionRows().slice(1) }, null, 2)
  const fromJson = await readSessionFile({ bytes: encoder.encode(wrapped), fileName: 'session.json', limits })
  assert.equal(fromJsonl.eventCount, 8)
  assert.equal(fromJson.eventCount, fromJsonl.eventCount)
  assert.equal(fromJson.title, 'Imported test conversation')
  assert.equal(fromJson.sourceSessionId, 'source-session')
  assert.equal(fromJson.sourceVersion, 4)
  assert.equal(fromJson.zipped, false)
})

test('standalone logs retain but report unavailable attachment bytes', async () => {
  const prepared = await readSessionFile({
    bytes: encoder.encode(sessionText({ withAttachments: true })),
    limits,
  })
  assert.equal(prepared.attachmentsRestored, 0)
  assert.equal(prepared.attachmentsSkipped, 2)
  assert.equal(contentBlocks(prepared, 'file')[0].attachment.attachmentId, `sha256:${FILE_DIGEST}`)
})

test('DSH ZIP restores and remaps main-session attachments and counts subagents', async () => {
  const archive = zipSync({
    'session.v4.jsonl': encoder.encode(sessionText({ withAttachments: true })),
    [`files/aa/${FILE_DIGEST}/note.txt`]: encoder.encode('abc'),
    'media/image-source.png': new Uint8Array([1, 2, 3]),
    'subagents/child/session.v4.jsonl': encoder.encode(sessionText()),
  })
  const prepared = await readSessionFile({
    bytes: archive,
    fileName: 'dsh-session-source.zip',
    limits,
    attachments: {
      async saveFile({ data, name }) {
        assert.equal(new TextDecoder().decode(data), 'abc')
        return { attachmentId: 'sha256:remapped-file', name, bytes: data.byteLength }
      },
      async saveImage({ data, mediaType, name }) {
        assert.equal(mediaType, 'image/png')
        return { attachmentId: 'remapped-image', mediaType, bytes: data.byteLength, width: 1, height: 1, name }
      },
    },
  })
  assert.equal(prepared.zipped, true)
  assert.equal(prepared.subagentCount, 1)
  assert.equal(prepared.attachmentsRestored, 2)
  assert.equal(prepared.attachmentsSkipped, 0)
  assert.equal(contentBlocks(prepared, 'file')[0].attachment.attachmentId, 'sha256:remapped-file')
  assert.equal(contentBlocks(prepared, 'image')[0].attachment.attachmentId, 'remapped-image')
})

test('missing ZIP attachments keep original references and are reported', async () => {
  const archive = zipSync({ 'session.v4.jsonl': encoder.encode(sessionText({ withAttachments: true })) })
  const prepared = await readSessionFile({
    bytes: archive,
    limits,
    attachments: { saveFile: async () => assert.fail('must not save'), saveImage: async () => assert.fail('must not save') },
  })
  assert.equal(prepared.attachmentsSkipped, 2)
  assert.equal(contentBlocks(prepared, 'file')[0].attachment.attachmentId, `sha256:${FILE_DIGEST}`)
})

test('malformed and foreign files fail without inventing a session', async () => {
  await assert.rejects(readSessionFile({ bytes: encoder.encode('not a session'), limits }), error => error.code === 'invalid-file')
  await assert.rejects(readSessionFile({ bytes: encoder.encode('{"type":"session","version":99}'), limits }), error => error.code === 'unsupported-session')
  const websiteExport = zipSync({ 'manifest.json': encoder.encode('{}') })
  await assert.rejects(readSessionFile({ bytes: websiteExport, limits }), error => error.code === 'missing-session')
})

test('event budget is enforced before restoration', () => {
  assert.throws(() => sessionRowsFromText(sessionText(), 2), error => error.code === 'too-many-events')
})

test('different limits report precise failure codes', async () => {
  const text = sessionText({ withAttachments: true })
  await assert.rejects(readSessionFile({
    bytes: encoder.encode(text),
    limits: { ...limits, maxUploadBytes: 10 },
  }), error => error.code === 'too-large')
  await assert.rejects(readSessionFile({
    bytes: encoder.encode(text),
    limits: { ...limits, maxLogBytes: 10 },
  }), error => error.code === 'log-too-large')
  await assert.rejects(readSessionFile({
    bytes: encoder.encode(text),
    limits: { ...limits, maxEvents: 2 },
  }), error => error.code === 'too-many-events')
  const archive = zipSync({
    'session.v4.jsonl': encoder.encode(text),
    [`files/aa/${FILE_DIGEST}/note.txt`]: encoder.encode('abc'),
    'media/image-source.png': new Uint8Array([1, 2, 3]),
  })
  await assert.rejects(readSessionFile({
    bytes: archive,
    limits: { ...limits, maxExtractedBytes: 1 },
    attachments: { saveFile: async () => assert.fail('must not save'), saveImage: async () => assert.fail('must not save') },
  }), error => error.code === 'attachments-too-large')
})
