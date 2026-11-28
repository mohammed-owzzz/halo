import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Maximize2, Minimize2, Pin, ScanLine, AudioLines, Search, X } from 'lucide-react'
import { isProvider, isSessionMode, MAX_PROMPT_LENGTH, PROVIDERS, SESSION_MODES } from '../shared'
import type { DesktopBridge, StealthState, WorkspaceCommand } from '../shared'
import { Button, IconButton, Select } from './components'
import { LiveAssistant } from './provider-controls'
import type { ProviderConnection } from './provider-controls'

export function FloatingAssistant({ desktop, connection }: { desktop: DesktopBridge; connection: ProviderConnection }) {
  const [expanded, setExpanded] = useState(false)
  const [pinned, setPinned] = useState(true)
  const [notice, setNotice] = useState('')
  const [stealthEnabled, setStealthEnabled] = useState(false)
  const [cursorHidden, setCursorHidden] = useState(false)
  const surface = useRef<HTMLDivElement>(null)
  const response = useRef<HTMLDivElement>(null)
  const latest = connection.attempt?.text || connection.conversation.at(-1)?.text
  const pending = !!connection.attempt?.pending
  const connected = connection.statuses[connection.selected].key !== 'missing'
  const hasModel = !!connection.models[connection.selected]
  const disabled = pending || connection.busy
  const canSend = connected && hasModel && !disabled && !!connection.draft.trim()

  useEffect(() => {
    let current = true
    const refresh = () => void desktop.desktopPreferences().then(value => {
      if (current) setPinned(value.alwaysOnTop)
    }).catch(() => undefined)
    refresh()
    window.addEventListener('focus', refresh)
    return () => {
      current = false
      window.removeEventListener('focus', refresh)
    }
  }, [desktop])

  useEffect(() => {
    if (response.current) response.current.scrollTop = response.current.scrollHeight
  }, [latest, pending])

  useEffect(() => {
    let current = true
    let receivedUpdate = false
    const update = ({ enabled }: StealthState) => {
      receivedUpdate = true
      setStealthEnabled(enabled)
    }
    const unsubscribe = desktop.onStealthMode(update)
    void desktop.stealthMode().then(state => {
      if (current && !receivedUpdate) update(state)
    }).catch(() => undefined)
    return () => { current = false; unsubscribe() }
  }, [desktop])

  useEffect(() => {
    const element = surface.current
    if (!stealthEnabled || !element) return
    let idleTimer: number | undefined
    function restoreCursor() {
      window.clearTimeout(idleTimer)
      setCursorHidden(false)
    }
    function onPointerActivity(event: PointerEvent) {
      if (event.pointerType !== 'mouse') return
      restoreCursor()
      idleTimer = window.setTimeout(() => setCursorHidden(true), 800)
    }
    const activityEvents = ['pointerenter', 'pointermove', 'pointerdown'] as const
    for (const event of activityEvents) element.addEventListener(event, onPointerActivity)
    element.addEventListener('pointerleave', restoreCursor)
    window.addEventListener('blur', restoreCursor)
    document.addEventListener('visibilitychange', restoreCursor)
    return () => {
      for (const event of activityEvents) element.removeEventListener(event, onPointerActivity)
      element.removeEventListener('pointerleave', restoreCursor)
      window.removeEventListener('blur', restoreCursor)
      document.removeEventListener('visibilitychange', restoreCursor)
      restoreCursor()
    }
  }, [stealthEnabled])

  function focus(command: WorkspaceCommand) {
    void desktop.focusWorkspace(command).catch(() => setNotice('Couldn’t open the main workspace.'))
  }

  function resize() {
    void desktop.resizeAssistant(!expanded).then(() => setExpanded(!expanded)).catch(() => setNotice('Couldn’t resize this window.'))
  }

  async function togglePin() {
    try {
      const result = await desktop.setAssistantAlwaysOnTop(!pinned)
      if (result.ok) setPinned(!pinned)
      else setNotice(result.error.message)
    } catch {
      setNotice('Couldn’t update the window setting.')
    }
  }

  return (
    <div ref={surface} className="compact-window" data-cursor-hidden={stealthEnabled && cursorHidden ? '' : undefined}>
      <header className="compact-header">
        <img className="halo-mark" src="./halo-icon.png" width={18} height={18} alt="" />
        <h1>Halo Assistant</h1>
        <IconButton label="Keep on top" aria-pressed={pinned} onClick={() => void togglePin()}><Pin size={16} aria-hidden="true" /></IconButton>
        <IconButton label={expanded ? 'Compact view' : 'Expanded view'} aria-pressed={expanded} onClick={resize}>
          {expanded ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
        </IconButton>
        <IconButton label="Close assistant" onClick={() => void desktop.closeAssistant().catch(() => setNotice('Couldn’t close the assistant.'))}><X size={17} aria-hidden="true" /></IconButton>
      </header>
      <div className="compact-body">
        <div className="button-row" role="group" aria-label="Workspace quick actions">
          <IconButton label="Open screen context" onClick={() => focus('assistant')}><ScanLine size={15} aria-hidden="true" /></IconButton>
          <IconButton label="Open audio sessions" onClick={() => focus('sessions')}><AudioLines size={15} aria-hidden="true" /></IconButton>
          <IconButton label="Open settings" onClick={() => focus('settings')}><ArrowUpRight size={15} aria-hidden="true" /></IconButton>
          <IconButton label="Open command palette" onClick={() => focus('palette')}><Search size={15} aria-hidden="true" /></IconButton>
        </div>
        {expanded ? <LiveAssistant connection={connection} openSettings={() => focus('settings')} allowCapture={false} /> : <>
          <div className="floating-pickers">
            <Select label="Provider" options={PROVIDERS} value={connection.selected} disabled={disabled} onChange={value => {
              if (isProvider(value)) connection.chooseProvider(value)
            }} />
            <Select label="Model" options={connection.catalog[connection.selected]} value={connection.models[connection.selected]} disabled={disabled} onChange={connection.chooseModel} />
            <Select label="Session mode" options={SESSION_MODES} value={connection.mode} disabled={disabled} onChange={value => {
              if (isSessionMode(value)) connection.chooseMode(value)
            }} />
            <Button disabled={disabled || !connected} onClick={() => void connection.manage('refresh')}>Refresh models</Button>
          </div>
          <div ref={response} className="message-preview floating-response" tabIndex={0} aria-label="Latest reply">
            <p className="message-answer">{latest || (pending ? 'Waiting for provider…' : connected ? 'Send a message to begin.' : 'Connect a provider in Settings.')}</p>
          </div>
          <form className="preview-compose" onSubmit={event => { event.preventDefault(); void connection.send() }}>
            <label className="field"><span className="field-label">Message</span>
              <textarea className="text-field" value={connection.draft} onChange={event => connection.setDraft(event.currentTarget.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    void connection.send()
                  }
                }}
                rows={2} maxLength={MAX_PROMPT_LENGTH} />
            </label>
            <div className="button-row">
              <Button type="submit" variant="primary" disabled={!canSend}>Send</Button>
              <Button disabled={!pending} onClick={connection.stop}>Stop</Button>
            </div>
          </form>
          <p className="provider-feedback" role="status">{connection.replyNotice || connection.notice || (pending ? 'Receiving reply.' : '')}</p>
        </>}
        <p className="form-feedback" role="status">{notice}</p>
      </div>
    </div>
  )
}
