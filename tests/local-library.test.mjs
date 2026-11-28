import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { LocalLibrary, validateLibraryInput } from '../dist/desktop/local-library.js'

test('saved records survive reopening, are searchable and are removed from the search index', t => {
  const folder = mkdtempSync(join(tmpdir(), 'halo-library-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'halo.sqlite')
  let library = new LocalLibrary(path)
  const project = library.save({ kind: 'project', title: 'Metro Hatch', body: 'The gearbox has six gears.' })
  const chat = library.save({ kind: 'conversation', title: 'Car comparison', body: 'A question about the gearbox.' })
  library.close()

  library = new LocalLibrary(path)
  try {
    assert.deepEqual(library.list('knowledge', 'gear box'), [])
    assert.equal(library.list('knowledge', 'gear')[0].id, project.id)
    assert.equal(library.list('history', 'gear')[0].id, chat.id)
    assert.deepEqual(library.list('knowledge', 'gear', 'document'), [])
    library.save({ kind: 'project', title: 'Metro Hatch', body: 'Available in blue.' }, project.id)
    assert.deepEqual(library.list('knowledge', 'gear'), [])
    assert.equal(library.get(project.id).body, 'Available in blue.')
    assert.equal(library.delete(project.id), true)
    assert.deepEqual(library.list('knowledge', 'blue'), [])
    assert.equal(library.get(chat.id).kind, 'conversation')
    library.clear('history')
    assert.deepEqual([...library.records('history')], [])
  } finally {
    library.close()
  }
})

test('profile upsert replaces the previous voice profile and input validation rejects malformed records', () => {
  const library = new LocalLibrary(':memory:')
  try {
    library.save({ kind: 'voice', title: 'Profile', body: 'Short answers.' })
    library.save({ kind: 'voice', title: 'Profile', body: 'Conversational answers.' })
    assert.equal(library.list('knowledge', '', 'voice').length, 1)
    assert.equal(library.get('voice-profile').body, 'Conversational answers.')
    assert.deepEqual(library.list('knowledge', 'short'), [])
    assert.ok(validateLibraryInput({ kind: 'story', title: ' Test ', body: ' Draft ' }))
    assert.equal(validateLibraryInput({ kind: 'unknown', title: 'Test', body: 'Draft' }), undefined)
    assert.equal(validateLibraryInput({ kind: 'document', title: 'Test', body: 'x'.repeat(132_000) }), undefined)
    assert.equal(validateLibraryInput({ kind: 'document', title: 'Test', body: '  ' }), undefined)
  } finally {
    library.close()
  }
})

test('opening a database from a newer release leaves its schema untouched', t => {
  const folder = mkdtempSync(join(tmpdir(), 'halo-version-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'halo.sqlite')
  const db = new DatabaseSync(path)
  db.exec('PRAGMA user_version = 99')
  db.close()
  assert.throws(() => new LocalLibrary(path), /Unsupported local library version/)
  const reopened = new DatabaseSync(path)
  try {
    assert.equal(reopened.prepare('PRAGMA user_version').get().user_version, 99)
  } finally {
    reopened.close()
  }
})

test('reference retrieval caps results, only includes matching reference content and excludes saved history', () => {
  const library = new LocalLibrary(':memory:')
  try {
    const voice = library.save({ kind: 'voice', title: 'Voice', body: 'Concise sentences.' })
    const example = library.save({ kind: 'example', title: 'Metro gearbox', body: 'I installed the replacement myself.' })
    library.save({ kind: 'session', title: 'Metro gearbox service', body: 'Recorded and saved.' })
    for (let index = 0; index < 5; index++) {
      library.save({ kind: 'project', title: `Project ${index}`, body: 'The Metro gearbox was updated.' })
    }
    const related = library.references('Can you tell me about the Metro gearbox?')
    assert.equal(related.length, 4)
    assert.ok(!related.some(entry => entry.id === voice.id))
    assert.equal(related[0].id, example.id)
    assert.deepEqual(library.references(''), [])
    assert.equal(library.references('Concise sentences')[0].id, voice.id)
    assert.ok(related.every(entry => entry.kind !== 'session'))
  } finally {
    library.close()
  }
})

test('Knowledge migrates existing sources and persists independent answer instructions', t => {
  const folder = mkdtempSync(join(tmpdir(), 'halo-knowledge-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'halo.sqlite')
  const original = new LocalLibrary(path)
  const resume = original.save({ kind: 'document', title: 'Resume', body: 'Built a voting application.' })
  original.close()
  const oldSchema = new DatabaseSync(path)
  oldSchema.exec('DROP TABLE knowledge_settings; PRAGMA user_version = 1')
  oldSchema.close()

  const migrated = new LocalLibrary(path)
  assert.equal(migrated.answerInstructions(), '')
  assert.equal(migrated.get(resume.id).body, resume.body)
  const instructions = 'Use my resume and keep the answer concise.'
  migrated.saveAnswerInstructions(instructions)
  assert.equal(migrated.knowledgeForQuestion('Tell me about yourself', instructions)[0].id, resume.id)
  migrated.delete(resume.id)
  migrated.close()

  const reopened = new LocalLibrary(path)
  try {
    assert.deepEqual(reopened.knowledgeForQuestion('Tell me about yourself', instructions), [])
    assert.equal(reopened.answerInstructions(), instructions)
    reopened.saveAnswerInstructions('')
    assert.equal(reopened.answerInstructions(), '')
  } finally {
    reopened.close()
  }
})
