import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PresenterMode } from '../dist/desktop/presenter-mode.js'

test('Presenter Mode marks capture blocked before invoking its suspension callback', () => {
  const events = []
  const presenter = new PresenterMode(() => { events.push(presenter.active) })
  assert.equal(presenter.active, false)
  assert.equal(presenter.setActive(true), true)
  assert.equal(presenter.setActive(true), true)
  assert.deepEqual(events, [true])
  assert.equal(presenter.setActive(false), false)
  assert.deepEqual(events, [true])
  assert.equal(presenter.setActive(true), true)
  assert.deepEqual(events, [true, true])
})
