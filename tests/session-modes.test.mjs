import assert from 'node:assert/strict'
import { test } from 'node:test'
import { modeInstructions, sessionNotesPrompt } from '../dist/session-modes.js'
import { SESSION_MODES } from '../dist/shared.js'
import { buildReplyContext, contextWithinBudget } from '../dist/context-engine.js'
import { generateReply } from '../dist/desktop/provider-api.js'

test('all six session modes provide distinct session notes prompts', () => {
  assert.equal(SESSION_MODES.length, 6)
  const prompts = SESSION_MODES.map(mode => sessionNotesPrompt(mode.value))
  assert.equal(new Set(prompts).size, 6)
  assert.match(sessionNotesPrompt('meeting'), /Decisions, Action items/)
  assert.match(sessionNotesPrompt('study'), /practice questions/)
  assert.match(modeInstructions({ id: 'interview' }), /practice/)
})

test('custom mode preferences are counted in the context budget', () => {
  const mode = { id: 'custom', custom: { instructions: 'x'.repeat(1000), length: 'detailed' } }
  const history = Array.from({ length: 4 }, () => [
    { role: 'user', text: 'u'.repeat(2000) }, { role: 'assistant', text: 'a'.repeat(3000) },
  ]).flat()
  const result = buildReplyContext('p'.repeat(6000), history, [], true, 'standard', mode)
  assert.ok(contextWithinBudget(result.context, result.messages))
  assert.deepEqual(result.context.mode, mode)
})

test('custom preferences remain user content and mode instructions stay separately scoped', async t => {
  const custom = 'Use terminology familiar to a new member of our team.'
  const context = { style: 'standard', excerpts: [], mode: { id: 'custom', custom: { instructions: custom, length: 'brief' } } }
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const body = JSON.parse(options.body)
    assert.match(body.instructions, /Keep the response brief/)
    assert.ok(!body.instructions.includes(custom))
    assert.equal(JSON.parse(body.input[0].content).customPreferences, custom)
    return new Response('data: {"type":"response.output_text.delta","delta":"Test reply"}\n\ndata: {"type":"response.completed"}\n\n')
  })
  const messages = [{ role: 'user', text: 'Explain this.' }]
  const result = await generateReply('openai', 'fixture', 'fixture-key', messages, new AbortController().signal, () => {}, 4096, undefined, context)
  assert.equal(result.text, 'Test reply')
})
