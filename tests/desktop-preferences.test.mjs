import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DesktopSettings } from '../dist/desktop/desktop-preferences.js'

function registry(blocked = '') {
  const shortcuts = new Map()
  return {
    callbacks: shortcuts,
    register(key, callback) {
      if (key === blocked || shortcuts.has(key)) return false
      shortcuts.set(key, callback)
      return true
    },
    unregister: key => shortcuts.delete(key),
    isRegistered: key => shortcuts.has(key),
  }
}

test('shortcuts detect conflicts and preserve the previous registration', t => {
  const folder = mkdtempSync(join(tmpdir(), 'halo-keyboard-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const keyboard = registry('CommandOrControl+Alt+K')
  const action = () => {}
  const settings = new DesktopSettings(join(folder, 'settings.json'), keyboard, { assistant: action, palette: action, stealth: action })
  assert.equal(settings.readState().registered.assistant, true)
  assert.equal(settings.setShortcut('assistant', 'CommandOrControl+Shift+K').ok, false)
  assert.equal(settings.setShortcut('assistant', 'CommandOrControl+Alt+K').ok, false)
  assert.equal(settings.setShortcut('stealth', 'CommandOrControl+Shift+K').ok, false)
  assert.equal(settings.readState().shortcuts.assistant, 'CommandOrControl+Shift+Space')
  assert.ok(keyboard.isRegistered('CommandOrControl+Shift+Space'))
})

test('window preference and shortcut replacements survive reopening', t => {
  const folder = mkdtempSync(join(tmpdir(), 'halo-keyboard-save-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'settings.json')
  let called = 0
  const actions = { assistant: () => called++, palette: () => {}, stealth: () => called++ }
  const keyboard = registry()
  writeFileSync(path, JSON.stringify({ alwaysOnTop: true, shortcuts: { assistant: 'CommandOrControl+Shift+Space', palette: '' } }))
  const initial = new DesktopSettings(path, keyboard, actions)
  assert.equal(initial.readState().shortcuts.palette, '')
  assert.equal(initial.readState().shortcuts.stealth, '')
  assert.equal(initial.setShortcut('assistant', 'CommandOrControl+Alt+H').ok, true)
  assert.equal(keyboard.isRegistered('CommandOrControl+Shift+Space'), false)
  keyboard.callbacks.get('CommandOrControl+Alt+H')()
  assert.equal(called, 1)
  assert.equal(initial.setAlwaysOnTop(false).ok, true)
  assert.equal(initial.setShortcut('palette', '').ok, true)
  assert.equal(initial.setShortcut('stealth', 'CommandOrControl+Alt+K').ok, true)
  keyboard.callbacks.get('CommandOrControl+Alt+K')()
  assert.equal(called, 2)
  const reopened = new DesktopSettings(path, registry(), actions)
  assert.deepEqual(reopened.readState(), {
    alwaysOnTop: false,
    shortcuts: { assistant: 'CommandOrControl+Alt+H', palette: '', stealth: 'CommandOrControl+Alt+K' },
    registered: { assistant: true, palette: false, stealth: true },
  })
})
