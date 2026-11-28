import assert from 'node:assert/strict'
import { test } from 'node:test'
import { discoverModels, generateReply, providerFailure, verifyChatModels } from '../dist/desktop/provider-api.js'

const messages = [{ role: 'user', text: 'Fixture prompt' }]
const key = 'fixture-key-not-a-real-key'
const signal = () => new AbortController().signal
const event = value => `data: ${typeof value === 'string' ? value : JSON.stringify(value)}\r\n\r\n`

function stream(events) {
  const bytes = new TextEncoder().encode(events.join(''))
  return new Response(new ReadableStream({
    start(controller) {
      for (const byte of bytes) controller.enqueue(Uint8Array.of(byte))
      controller.close()
    },
  }), { headers: { 'Content-Type': 'text/event-stream' } })
}

test('Gemini discovers eligible models and follows page tokens', async t => {
  let count = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://generativelanguage.googleapis.com')
    assert.equal(options.headers['x-goog-api-key'], key)
    assert.ok(!url.href.includes(key))
    count++
    if (count === 1) return Response.json({
      models: [
        { name: 'models/gemini-fixture', displayName: 'Gemini fixture', supportedGenerationMethods: ['generateContent'] },
        { name: 'models/gemini-embedding', supportedGenerationMethods: ['embedContent'] },
      ],
      nextPageToken: 'next fixture',
    })
    assert.equal(url.searchParams.get('pageToken'), 'next fixture')
    return Response.json({ models: [{ name: 'models/imagen-fixture', supportedGenerationMethods: ['generateContent'] }] })
  })
  assert.deepEqual(await discoverModels('gemini', key), [{ value: 'gemini-fixture', label: 'Gemini fixture' }])
  assert.equal(count, 2)
})

test('Groq discovers active text models', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://api.groq.com/openai/v1/models')
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    return Response.json({ data: [{ id: 'vendor/chat' }, { id: 'whisper-large-v3' }, { id: 'inactive', active: false }] })
  })
  assert.deepEqual(await discoverModels('groq', key), [{ value: 'vendor/chat', label: 'vendor/chat' }])
})

test('Gemini parses fragmented UTF-8 events and skips thought parts', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.searchParams.get('alt'), 'sse')
    assert.equal(options.redirect, 'error')
    assert.deepEqual(JSON.parse(options.body).contents, [{ role: 'user', parts: [{ text: messages[0].text }] }])
    return stream([
      event({ candidates: [{ content: { parts: [{ text: 'internal', thought: true }, { text: 'Café' }] } }] }),
      event({ candidates: [{ content: { parts: [{ text: ' ready' }] }, finishReason: 'STOP' }], usageMetadata: { totalTokenCount: 42 } }),
    ])
  })
  const received = []
  const reply = await generateReply('gemini', 'gemini-fixture', key, messages, signal(), text => received.push(text))
  assert.deepEqual(received, ['Café', ' ready'])
  assert.deepEqual(reply, { text: 'Café ready', tokens: 42 })
})

test('Groq streams completion deltas and reports token usage', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.href, 'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(JSON.parse(options.body).stream, true)
    return stream([
      event({ choices: [{ delta: { content: 'Hello' } }] }),
      event({ choices: [{ delta: { content: ' there' }, finish_reason: 'stop' }], x_groq: { usage: { total_tokens: 55 } } }),
      event('[DONE]'),
    ])
  })
  const received = []
  const reply = await generateReply('groq', 'vendor/chat', key, messages, signal(), text => received.push(text))
  assert.deepEqual(reply, { text: 'Hello there', tokens: 55 })
  assert.equal(received.join(''), reply.text)
})

test('drops error payloads and exposes only the rate-limit cooldown', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(key, { status: 429, headers: { 'Retry-After': '12' } }))
  await assert.rejects(generateReply('groq', 'vendor/chat', key, messages, signal(), () => {}), error => {
    const failure = providerFailure(error)
    return failure.retryAfterSeconds === 12 && !failure.message.includes(key)
  })
})

test('an incomplete stream preserves published text and reports interruption', async t => {
  t.mock.method(globalThis, 'fetch', async () => stream([event({ choices: [{ delta: { content: 'Partial' } }] })]))
  const received = []
  await assert.rejects(generateReply('groq', 'vendor/chat', key, messages, signal(), text => received.push(text)), /interrupted/)
  assert.deepEqual(received, ['Partial'])
})

test('stopping a request aborts the provider fetch', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
  }))
  const cancellation = new AbortController()
  const pending = generateReply('gemini', 'gemini-fixture', key, messages, cancellation.signal, () => {})
  cancellation.abort()
  await assert.rejects(pending, /Request stopped/)
})

test('Gemini exposes only models that complete a text stream for this key', async t => {
  const ids = ['gemini-3-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite']
  const checked = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (options.method !== 'POST') {
      return Response.json({ models: ids.map(id => ({ name: 'models/' + id, supportedGenerationMethods: ['generateContent'] })) })
    }
    const id = url.pathname.split('/').at(-1).split(':')[0]
    checked.push(id)
    const payload = JSON.parse(options.body)
    assert.equal(payload.contents[0].parts[0].text, 'Reply with only OK.')
    assert.equal(payload.generationConfig.maxOutputTokens, 256)
    if (id === ids[0]) return new Response('', { status: 429 })
    if (id === ids[1]) return new Response('', { status: 404 })
    return stream([event({ candidates: [{ content: { parts: [{ text: 'OK' }] }, finishReason: 'STOP' }] })])
  })
  assert.deepEqual((await verifyChatModels('gemini', key)).map(model => model.value), [ids[2]])
  assert.equal(checked.length, 3)
})

test('Groq checks previously verified models first and caps quota use', async t => {
  const ids = Array.from({ length: 8 }, (_, i) => 'fixture-chat-' + i)
  const checked = []
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options.method !== 'POST') return Response.json({ data: ids.map(id => ({ id })) })
    const payload = JSON.parse(options.body)
    checked.push(payload.model)
    assert.equal(payload.max_completion_tokens, 256)
    if (payload.model === ids[0]) return stream([event({ choices: [{ delta: { content: 'OK' }, finish_reason: 'stop' }] })])
    return new Response('', { status: 403 })
  })
  assert.deepEqual(await verifyChatModels('groq', key, [{ value: ids[0], label: ids[0] }]), [{ value: ids[0], label: ids[0] }])
  assert.equal(checked.length, 5)
  assert.equal(checked[0], ids[0])
})

test('the verification pass stops on a rejected API key', async t => {
  let probes = 0
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    if (options.method !== 'POST') return Response.json({ data: [{ id: 'fixture-1' }, { id: 'fixture-2' }] })
    probes++
    return new Response('', { status: 401 })
  })
  await assert.rejects(verifyChatModels('groq', key), /rejected the key/)
  assert.equal(probes, 1)
})

test('OpenAI checks eligible Responses API models and keeps only working ones', async t => {
  const checked = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer ' + key)
    if (options.method !== 'POST') {
      assert.equal(url.href, 'https://api.openai.com/v1/models')
      return Response.json({ data: ['gpt-5-mini', 'gpt-5', 'gpt-4o-realtime-preview', 'gpt-image-1', 'whisper-1'].map(id => ({ id })) })
    }
    assert.equal(url.href, 'https://api.openai.com/v1/responses')
    const body = JSON.parse(options.body)
    checked.push(body.model)
    assert.equal(body.store, false)
    assert.equal(body.stream, true)
    assert.equal(body.max_output_tokens, 256)
    assert.deepEqual(body.input, [{ role: 'user', content: 'Reply with only OK.' }])
    if (body.model === 'gpt-5') return new Response('', { status: 404 })
    return stream([
      event({ type: 'response.output_text.delta', delta: 'OK' }),
      event({ type: 'response.completed', response: { usage: { total_tokens: 21 } } }),
    ])
  })
  assert.deepEqual((await verifyChatModels('openai', key)).map(model => model.value), ['gpt-5-mini'])
  assert.deepEqual(checked, ['gpt-5-mini', 'gpt-5'])
})

test('Claude paginates the model list and excludes models that cannot stream text', async t => {
  const checked = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(options.headers['x-api-key'], key)
    assert.equal(options.headers['anthropic-version'], '2023-06-01')
    if (options.method !== 'POST') {
      assert.equal(url.pathname, '/v1/models')
      if (!url.searchParams.has('after_id')) return Response.json({
        data: [{ id: 'claude-haiku-fixture', display_name: 'Claude Haiku test' }],
        has_more: true, last_id: 'claude-haiku-fixture',
      })
      assert.equal(url.searchParams.get('after_id'), 'claude-haiku-fixture')
      return Response.json({ data: [{ id: 'claude-sonnet-fixture' }], has_more: false })
    }
    assert.equal(url.href, 'https://api.anthropic.com/v1/messages')
    const body = JSON.parse(options.body)
    checked.push(body.model)
    assert.equal(body.max_tokens, 256)
    if (body.model === 'claude-sonnet-fixture') return new Response('', { status: 403 })
    return stream([
      event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'OK' } }),
      event({ type: 'message_stop' }),
    ])
  })
  assert.deepEqual(await verifyChatModels('claude', key), [{ value: 'claude-haiku-fixture', label: 'Claude Haiku test' }])
  assert.deepEqual(checked, ['claude-haiku-fixture', 'claude-sonnet-fixture'])
})

test('Claude streams text only and combines input and output usage', async t => {
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    const payload = JSON.parse(options.body)
    assert.deepEqual(payload.messages, [{ role: 'user', content: messages[0].text }])
    return stream([
      event({ type: 'message_start', message: { usage: { input_tokens: 11, output_tokens: 1 } } }),
      event({ type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'internal reasoning' } }),
      event({ type: 'content_block_delta', delta: { type: 'text_delta', text: 'Café' } }),
      event({ type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 6 } }),
      event({ type: 'message_stop' }),
    ])
  })
  const deltas = []
  assert.deepEqual(await generateReply('claude', 'claude-fixture', key, messages, signal(), text => deltas.push(text)), { text: 'Café', tokens: 17 })
  assert.deepEqual(deltas, ['Café'])
})

test('OpenAI ignores reasoning events and reads total usage from the completed response', async t => {
  t.mock.method(globalThis, 'fetch', async () => stream([
    event({ type: 'response.reasoning_summary_text.delta', delta: 'internal summary' }),
    event({ type: 'response.output_text.delta', delta: 'First ' }),
    event({ type: 'response.output_text.delta', delta: 'second' }),
    event({ type: 'response.completed', response: { usage: { total_tokens: 33 } } }),
  ]))
  const deltas = []
  assert.deepEqual(await generateReply('openai', 'gpt-fixture', key, messages, signal(), text => deltas.push(text)), { text: 'First second', tokens: 33 })
  assert.deepEqual(deltas, ['First ', 'second'])
})
