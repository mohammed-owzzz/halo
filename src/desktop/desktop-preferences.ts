import { dirname } from 'node:path'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { isShortcut } from '../shared.js'
import type { DesktopPreferences, Result, Shortcut, ShortcutAction } from '../shared.js'

type ShortcutRegistry = {
  register(value: string, callback: () => void): boolean
  unregister(value: string): void
  isRegistered(value: string): boolean
}

const actions: ShortcutAction[] = ['assistant', 'palette', 'stealth']
const defaults: DesktopPreferences = {
  alwaysOnTop: true,
  shortcuts: { assistant: 'CommandOrControl+Shift+Space', palette: 'CommandOrControl+Shift+K', stealth: '' },
}

export class DesktopSettings {
  private values: DesktopPreferences

  constructor(private readonly path: string, private readonly registry: ShortcutRegistry, private readonly dispatch: Record<ShortcutAction, () => void>) {
    this.values = this.read()
    for (const action of actions) {
      const shortcut = this.values.shortcuts[action]
      if (shortcut) this.register(action, shortcut)
    }
  }

  private read() {
    try {
      const saved = JSON.parse(readFileSync(this.path, 'utf8'))
      const assistant = saved.shortcuts?.assistant
      const palette = saved.shortcuts?.palette
      const stealth = saved.shortcuts?.stealth ?? ''
      if (typeof saved.alwaysOnTop === 'boolean' && isShortcut(assistant) && isShortcut(palette) && isShortcut(stealth)) {
        const assigned = [assistant, palette, stealth].filter(Boolean)
        if (new Set(assigned).size === assigned.length) return { alwaysOnTop: saved.alwaysOnTop, shortcuts: { assistant, palette, stealth } }
      }
    } catch {
      return defaults
    }
    return defaults
  }

  private register(action: ShortcutAction, value: Shortcut) {
    try {
      return this.registry.register(value, this.dispatch[action])
    } catch {
      return false
    }
  }

  private save(values: DesktopPreferences) {
    const tmp = `${this.path}.${randomUUID()}`
    try {
      mkdirSync(dirname(this.path), { recursive: true, mode: 0o700 })
      writeFileSync(tmp, JSON.stringify(values), { flag: 'wx', mode: 0o600 })
      renameSync(tmp, this.path)
      this.values = values
      return true
    } catch {
      return false
    } finally {
      try { rmSync(tmp, { force: true }) } catch { /* A failed cleanup must not change the settings result. */ }
    }
  }

  readState() {
    const { assistant, palette, stealth } = this.values.shortcuts
    return { ...this.values, registered: {
      assistant: !!assistant && this.registry.isRegistered(assistant),
      palette: !!palette && this.registry.isRegistered(palette),
      stealth: !!stealth && this.registry.isRegistered(stealth),
    } }
  }

  setShortcut(action: ShortcutAction, value: Shortcut): Result<null> {
    const previous = this.values.shortcuts[action]
    if (value && actions.some(other => other !== action && this.values.shortcuts[other] === value)) return { ok: false, error: { message: 'That shortcut is already assigned in Halo.' } }
    if (previous === value) {
      if (!value || this.registry.isRegistered(value) || this.register(action, value)) return { ok: true, value: null }
      return { ok: false, error: { message: 'The shortcut is unavailable on this computer.' } }
    }
    if (value && !this.register(action, value)) return { ok: false, error: { message: 'The shortcut is unavailable on this computer.' } }
    if (!this.save({ ...this.values, shortcuts: { ...this.values.shortcuts, [action]: value } })) {
      if (value) this.registry.unregister(value)
      return { ok: false, error: { message: 'Couldn’t save the shortcut.' } }
    }
    if (previous) this.registry.unregister(previous)
    return { ok: true, value: null }
  }

  setAlwaysOnTop(value: boolean): Result<null> {
    return this.save({ ...this.values, alwaysOnTop: value })
      ? { ok: true, value: null }
      : { ok: false, error: { message: 'Couldn’t save the window preference.' } }
  }
}
