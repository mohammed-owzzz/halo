import { useEffect, useState } from 'react'
import { Shield } from 'lucide-react'
import type { DesktopBridge, StealthState } from '../shared'
import { Status, Toggle } from './components'

const capabilityLabels: Record<StealthState['capability'], string> = {
  exclusion: 'Supported Windows capture',
  masking: 'Legacy Windows masking',
  partial: 'Partial on macOS',
  unsupported: 'Unavailable',
}

export function StealthControls({ desktop }: { desktop?: DesktopBridge }) {
  const [state, setState] = useState<StealthState>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (!desktop) return
    let current = true
    let received = false
    const unsubscribe = desktop.onStealthMode(next => {
      received = true
      setState(next)
    })
    void desktop.stealthMode().then(next => {
      if (current && !received) setState(next)
    }).catch(() => { if (current && !received) setNotice('Couldn’t read Stealth Mode.') })
    return () => { current = false; unsubscribe() }
  }, [desktop])

  async function change(enabled: boolean) {
    if (!desktop) return
    setNotice('')
    setBusy(true)
    try {
      await desktop.setStealthMode(enabled)
    } catch {
      setNotice('Couldn’t change Stealth Mode. Try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="showcase-panel preview-stack">
      <h2><Shield size={17} aria-hidden="true" />Stealth Mode</h2>
      <Toggle checked={state?.enabled ?? false} disabled={!state || state.capability === 'unsupported' || busy} onChange={value => void change(value)}>Protect Halo windows from supported capture</Toggle>
      <Status label="Capture protection" value={state ? capabilityLabels[state.capability] : desktop ? 'Checking' : 'Desktop app only'} />
      {state?.capability === 'partial' && <p>ScreenCaptureKit can still capture Halo. Share a specific window, or use the floating assistant shortcut to close its view before sharing.</p>}
      {state?.capability === 'masking' && <p>Supported capture on this version of Windows can show a black rectangle in place of Halo.</p>}
      <p className="provider-feedback" role="status">{notice || (state && !state.applied ? 'Halo couldn’t apply that setting to every window.' : '')}</p>
    </section>
  )
}
