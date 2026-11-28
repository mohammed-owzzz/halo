import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ScreenSelection } from '../dist/desktop/screen-selection.js'
import { generateReply } from '../dist/desktop/provider-api.js'

const screenshot = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])
const messages = [
  { role: 'user', text: 'Previous question' },
  { role: 'assistant', text: 'Previous answer' },
  { role: 'user', text: 'What is visible?' },
]

test('a screenshot grant returns only the selected source and can be used once', () => {
  const selection = new ScreenSelection()
  const first = { id: 'window:1:0', name: 'Window one' }
  const second = { id: 'screen:2:0', name: 'Screen two' }
  assert.deepEqual(selection.setSources([first, second]), [
    { value: first.id, label: `Window · ${first.name}` },
    { value: second.id, label: `Display · ${second.name}` },
  ])
  assert.equal(selection.take(), undefined)
  assert.equal(selection.prepare(first.id), true)
  assert.equal(selection.prepare(second.id), true)
  assert.equal(selection.take(), second)
  assert.equal(selection.take(), undefined)
  selection.clear()
  assert.equal(selection.authorized, false)
  assert.equal(selection.prepare(first.id), false)
})

test('a canceled or expired source selection cannot be captured', t => {
  const selection = new ScreenSelection()
  t.mock.method(Date, 'now', () => 0)
  selection.setSources([{ id: 'screen:1:0', name: 'Screen' }])
  assert.equal(selection.prepare('screen:1:0'), true)
  t.mock.method(Date, 'now', () => 120_001)
  assert.equal(selection.take(), undefined)
  selection.setSources([{ id: 'screen:1:0', name: 'Screen' }])
  selection.clear()
  assert.equal(selection.prepare('screen:1:0'), false)
})

test('Gemini sends the screenshot only with the final user message', async t => {
  const deltas = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    assert.equal(url.origin, 'https://generativelanguage.googleapis.com')
    assert.deepEqual(JSON.parse(init.body).contents, [
      { role: 'user', parts: [{ text: 'Previous question' }] },
      { role: 'model', parts: [{ text: 'Previous answer' }] },
      { role: 'user', parts: [{ text: 'What is visible?' }, { inlineData: { mimeType: 'image/jpeg', data: Buffer.from(screenshot).toString('base64') } }] },
    ])
    return new Response('data: {"candidates":[{"content":{"parts":[{"text":"A window."}]},"finishReason":"STOP"}]}\n\n')
  })
  const result = await generateReply('gemini', 'gemini-fixture', 'fixture-key', messages, new AbortController().signal, text => deltas.push(text), 4096, screenshot)
  assert.deepEqual(result, { text: 'A window.', tokens: 0 })
  assert.deepEqual(deltas, ['A window.'])
})

test('other providers are rejected before any screenshot upload', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected upload'))
  await assert.rejects(generateReply('groq', 'fixture', 'fixture-key', messages, new AbortController().signal, () => {}, 4096, screenshot), /Select Google/)
})
