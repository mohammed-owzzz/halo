import { useEffect, useState } from 'react'
import { Keyboard } from 'lucide-react'
import { isShortcut, SHORTCUT_OPTIONS } from '../shared'
import type { DesktopBridge, DesktopPreferences, ShortcutAction } from '../shared'
import { Select, Toggle } from './components'

type Settings = DesktopPreferences & { registered: Record<ShortcutAction, boolean> }
const shortcutLabels = {
  assistant: 'Show or hide floating assistant',
  palette: 'Open command palette',
  stealth: 'Toggle Stealth Mode',
}

export function DesktopControls({ desktop }: { desktop?: DesktopBridge }) {
  const [settings, setSettings] = useState<Settings>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!desktop) return
    let alive = true
    const refresh = () => void desktop.desktopPreferences().then(value => {
      if (alive) setSettings(value)
    }).catch(() => { if (alive) setNotice('Couldn’t read desktop settings.') })
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      alive = false
      window.removeEventListener('focus', refresh)
    }
  }, [desktop])

  async function update(result: ReturnType<DesktopBridge['setDesktopShortcut']>) {
    if (!desktop) return
    setBusy(true)
    setNotice('')
    try {
      const next = await result
      if (!next.ok) setNotice(next.error.message)
      setSettings(await desktop.desktopPreferences())
    } catch {
      setNotice('Couldn’t update the desktop setting.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="showcase-panel preview-stack">
      <h2><Keyboard size={17} aria-hidden="true" />Window and shortcuts</h2>
      <Toggle checked={settings?.alwaysOnTop ?? true} disabled={!desktop || !settings || busy} onChange={value => {
        if (desktop) void update(desktop.setAssistantAlwaysOnTop(value))
      }}>Keep floating assistant on top</Toggle>
      {(['assistant', 'palette', 'stealth'] as const).map(action => (
        <div key={action}>
          <Select label={shortcutLabels[action]}
            options={SHORTCUT_OPTIONS} value={settings?.shortcuts[action] ?? ''} disabled={!desktop || !settings || busy}
            onChange={value => { if (desktop && isShortcut(value)) void update(desktop.setDesktopShortcut(action, value)) }} />
          <p className="form-details">{!settings ? '' : !settings.shortcuts[action] ? 'Off' : settings.registered[action] ? 'Registered' : 'Unavailable on this computer'}</p>
        </div>
      ))}
      <p className="provider-feedback" role="status">{notice}</p>
    </section>
  )
}
