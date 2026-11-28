import { test } from 'node:test'
import assert from 'node:assert/strict'
import { quickCaptureContext } from '../dist/quick-capture.js'
import { MAX_EXCERPT_LENGTH } from '../dist/shared.js'

test('screenshot questions prioritize the main content without guessing', () => {
  const request = quickCaptureContext({ screenshot: new Uint8Array([1]) })
  assert.equal(request.label, 'Answer from screenshot')
  assert.match(request.messages[0].text, /Ignore navigation, ads/)
  assert.match(request.messages[0].text, /instead of guessing/)
  assert.deepEqual(request.context.excerpts, [])
})

test('a recording sends bounded transcript excerpts and skips blank speech', () => {
  assert.equal(quickCaptureContext({ transcript: '   ' }), undefined)
  const clip = 'noise '.repeat(1000) + 'What is 2 + 2?'
  const request = quickCaptureContext({ transcript: clip })
  assert.match(request.messages[0].text, /most recent clear question/)
  assert.equal(request.context.excerpts[0].text.length, MAX_EXCERPT_LENGTH)
  assert.match(request.context.excerpts[0].text, /What is 2 \+ 2\?$/)
  assert.doesNotMatch(request.messages[0].text, /What is 2/)
})
