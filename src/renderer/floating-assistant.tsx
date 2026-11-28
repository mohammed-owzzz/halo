import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Maximize2, Minimize2, Pin, AudioLines, Search, X } from 'lucide-react'
import { isProvider, MAX_PROMPT_LENGTH, PROVIDERS } from '../shared'
import type { DesktopBridge, StealthState, WorkspaceCommand } from '../shared'
import { Button, IconButton, Select } from './components'
import { LiveAssistant } from './provider-controls'
import type { ProviderConnection } from './provider-controls'
import { ScreenshotControls } from './screenshot-controls'
import { useAudioCapture } from './audio-capture'

export function FloatingAssistant({ desktop, connection }: { desktop: DesktopBridge; connection: ProviderConnection }) {
  const audio = useAudioCapture(desktop)
  const [expanded, setExpanded] = useState(false)
  const [pinned, setPinned] = useState(true)
  const [screenBusy, setScreenBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [stealthEnabled, setStealthEnabled] = useState(false)
  const [cursorHidden, setCursorHidden] = useState(false)
  const surface = useRef<HTMLDivElement>(null)
  const response = useRef<HTMLDivElement>(null)
  const latest = connection.attempt?.text || connection.conversation.at(-1)?.text
  const pending = !!connection.attempt?.pending
  const connected = connection.statuses[connection.selected].key !== 'missing'
  const hasModel = !!connection.models[connection.selected]
  const disabled = pending || connection.busy || screenBusy
  const recording = audio.phase === 'recording'
  const audioBusy = audio.phase !== 'idle'
  const groqConnected = connection.statuses.groq.key !== 'missing'
  const canAnswer = connected && hasModel && !disabled
  const canSend = canAnswer && !audioBusy && !!connection.draft.trim()
  const audioLabel = recording ? 'Stop and answer' : audio.phase === 'finishing' ? 'Transcribing recording' : 'Record a question'
  const recordingTip = !groqConnected ? 'Connect Groq Cloud for microphone transcription.' : !connected || !hasModel
    ? 'Choose a connected reply provider and model.' : recording
      ? 'Stop recording, finish transcription, and send the question to the selected AI provider.'
      : 'Start microphone recording. Groq Cloud transcribes the audio.'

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
    const element = surface.current
    if (!stealthEnabled || !element) return
    let timer: number | undefined
    function restore() {
      window.clearTimeout(timer)
      setCursorHidden(false)
    }
    function start() {
      restore()
      timer = window.setTimeout(() => setCursorHidden(true), 800)
    }
    function activity(event: PointerEvent) {
      if (event.pointerType === 'mouse') start()
    }
    for (const event of ['pointerenter', 'pointermove', 'pointerdown'] as const) element.addEventListener(event, activity)
    element.addEventListener('pointerleave', restore)
    window.addEventListener('blur', restore)
    document.addEventListener('visibilitychange', restore)
    if (element.matches(':hover')) start()
    return () => {
      for (const event of ['pointerenter', 'pointermove', 'pointerdown'] as const) element.removeEventListener(event, activity)
      element.removeEventListener('pointerleave', restore)
      window.removeEventListener('blur', restore)
      document.removeEventListener('visibilitychange', restore)
      restore()
    }
  }, [stealthEnabled])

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

  function focus(command: WorkspaceCommand) {
    void desktop.focusWorkspace(command).catch(() => setNotice('Couldn’t open the main workspace.'))
  }

  function toggleRecording() {
    setNotice('')
    if (recording) {
      audio.stop(transcript => {
        if (transcript.trim()) void connection.send({ transcript })
        else setNotice('No clear speech was recorded. Try again and speak clearly into your microphone.')
      })
    } else if (!audioBusy && canAnswer && groqConnected) {
      void audio.start()
    }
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
        <IconButton label="Keep on top" tooltip="Keep Assistant above other windows." aria-pressed={pinned} onClick={() => void togglePin()}><Pin size={16} aria-hidden="true" /></IconButton>
        <IconButton label={expanded ? 'Compact view' : 'Expanded view'} aria-pressed={expanded} onClick={resize}>
          {expanded ? <Minimize2 size={17} aria-hidden="true" /> : <Maximize2 size={17} aria-hidden="true" />}
        </IconButton>
        <IconButton label="Close assistant" onClick={() => void desktop.closeAssistant().catch(() => setNotice('Couldn’t close the assistant.'))}><X size={17} aria-hidden="true" /></IconButton>
      </header>
      <div className="compact-body">
        <div className="button-row" role="group" aria-label="Quick actions">
          <ScreenshotControls desktop={desktop} enabled={canAnswer && connection.selected === 'gemini'}
            disabled={audioBusy || disabled} onCaptureBusy={setScreenBusy} onCaptureNotice={setNotice} onCapture={screenshot => void connection.send({ screenshot })} />
          <IconButton label={audioLabel} tooltip={recordingTip} aria-pressed={recording}
            disabled={recording ? false : audioBusy || !canAnswer || !groqConnected} onClick={toggleRecording}><AudioLines size={15} aria-hidden="true" /></IconButton>
          <IconButton label="Open settings" onClick={() => focus('settings')}><ArrowUpRight size={15} aria-hidden="true" /></IconButton>
          <IconButton label="Open command palette" onClick={() => focus('palette')}><Search size={15} aria-hidden="true" /></IconButton>
        </div>
        {expanded ? <LiveAssistant connection={connection} openSettings={() => focus('settings')} allowCapture={false} captureBusy={audioBusy || screenBusy} /> : <>
          <div className="floating-pickers">
            <Select label="Provider" options={PROVIDERS} value={connection.selected} disabled={disabled || audioBusy} onChange={value => {
              if (isProvider(value)) connection.chooseProvider(value)
            }} />
            <Select label="Model" options={connection.catalog[connection.selected]} value={connection.models[connection.selected]} disabled={disabled || audioBusy} onChange={connection.chooseModel} />
            <Button tooltip="Check which models are available for the selected provider." disabled={disabled || audioBusy || !connected} onClick={() => void connection.manage('refresh')}>Refresh models</Button>
          </div>
          <div ref={response} className="message-preview floating-response" tabIndex={0} aria-label="Latest reply">
            <p className="message-answer">{latest || (pending ? 'Waiting for provider…' : connected ? 'Ask a question to begin.' : 'Connect a provider in Settings.')}</p>
          </div>
          <form className="preview-compose" onSubmit={event => { event.preventDefault(); if (canSend) void connection.send() }}>
            <label className="field"><span className="field-label">Question</span>
              <textarea className="text-field" value={connection.draft} onChange={event => connection.setDraft(event.currentTarget.value)}
                onKeyDown={event => {
                  if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
                    event.preventDefault()
                    if (canSend) void connection.send()
                  }
                }}
                rows={2} maxLength={MAX_PROMPT_LENGTH} />
            </label>
            <div className="button-row">
              <Button type="submit" tooltip="Send the question to the selected provider." variant="primary" disabled={!canSend}>Ask</Button>
              <Button tooltip="Stop the current response." disabled={!pending} onClick={connection.stop}>Stop</Button>
            </div>
          </form>
          <p className="provider-feedback" role="status">{connection.replyNotice || connection.notice || (pending ? 'Receiving reply.' : '')}</p>
        </>}
        <p className="provider-feedback" role="status">{notice || (screenBusy ? 'Capturing this display…' : recording ? 'Recording microphone. Click the audio button again to answer.' :
          audio.phase === 'finishing' ? 'Finishing transcription…' : audio.phase === 'starting' ? 'Waiting for microphone access…' : audio.notice)}</p>
      </div>
    </div>
  )
}
