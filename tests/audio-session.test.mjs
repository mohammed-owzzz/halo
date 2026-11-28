import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AudioSession, supportsSystemAudio } from '../dist/desktop/audio-session.js'
import { transcribeGroq } from '../dist/desktop/provider-api.js'

function webm() {
  const bytes = new Uint8Array(16)
  bytes.set([0x1a, 0x45, 0xdf, 0xa3])
  return bytes
}

test('system audio is available on Windows and macOS with the native picker', () => {
  for (const version of ['15.0', '15.2.1', '26.1']) assert.equal(supportsSystemAudio('darwin', version), true)
  for (const version of ['13.7.1', '14.2', '']) assert.equal(supportsSystemAudio('darwin', version), false)
  assert.equal(supportsSystemAudio('win32', '10.0.19045'), true)
  assert.equal(supportsSystemAudio('linux', '26.1'), false)
})

test('audio requires the matching explicit source grant and bounds data', async () => {
  const capture = new AudioSession()
  const upload = () => assert.fail('Unexpected audio upload')
  assert.equal(capture.begin('one', 'microphone'), true)
  assert.equal(capture.begin('two', 'system'), false)
  assert.equal(capture.claim('system'), undefined)
  assert.equal(capture.claim('microphone', 'stale'), undefined)
  assert.equal((await capture.submit('one', webm(), upload)).ok, false)
  assert.ok(capture.claim('microphone', 'one'))
  assert.equal(capture.claim('microphone', 'one'), undefined)
  assert.equal((await capture.submit('two', webm(), upload)).ok, false)
  assert.equal((await capture.submit('one', new Uint8Array(16), upload)).ok, false)
  assert.equal((await capture.submit('one', new Uint8Array(2_000_000), upload)).ok, false)
})

test('one audio segment uploads at a time, and ending capture aborts it', async () => {
  const capture = new AudioSession()
  capture.begin('one', 'system')
  const run = capture.claim('system')
  assert.ok(capture.isCurrent(run))
  const pending = capture.submit('one', webm(), (_bytes, signal) => new Promise(resolve => {
    signal.addEventListener('abort', () => resolve({ ok: false, error: { message: 'Stopped' } }), { once: true })
  }))
  assert.equal((await capture.submit('one', webm(), () => assert.fail())).ok, false)
  capture.end('two')
  assert.ok(capture.isCurrent(run))
  capture.end('one')
  assert.equal((await pending).ok, false)
  assert.equal(capture.isCurrent(run), false)
  assert.equal(capture.begin('two', 'microphone'), true)
})

test('speech requests send a bounded WebM segment to Groq and return trimmed text', async t => {
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.href, 'https://api.groq.com/openai/v1/audio/transcriptions')
    assert.equal(init.headers.Authorization, 'Bearer test-fixture-key')
    assert.equal(init.redirect, 'error')
    assert.equal(init.body.get('model'), 'whisper-large-v3-turbo')
    const file = init.body.get('file')
    assert.equal(file.type, 'audio/webm')
    assert.equal(file.name, 'segment.webm')
    assert.deepEqual(new Uint8Array(await file.arrayBuffer()), webm())
    return Response.json({ text: '  Fixture transcript.  ' })
  })
  assert.equal(await transcribeGroq('test-fixture-key', webm(), new AbortController().signal), 'Fixture transcript.')
})
