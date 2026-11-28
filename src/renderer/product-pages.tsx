import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, AudioLines, KeyRound, MessageSquare, ScanLine, Shield, Square, Timer } from 'lucide-react'
import { Button, Select, Status, Toggle } from './components'
import { LiveAssistant, ProviderSettings } from './provider-controls'
import type { ProviderConnection } from './provider-controls'
import type { DesktopBridge } from '../shared'
import { LIBRARY_LIMIT } from '../shared'
import { MAX_LOCAL_SOURCE_CHARACTERS, MAX_LOCAL_SOURCES } from '../context-engine'
import { RecordEditor, SavedRecords } from './local-library'
import { useAudioCapture } from './audio-capture'
import { DesktopControls } from './desktop-controls'
import { StealthControls } from './stealth-controls'
import { openCapturePermission } from './permission-help'
import { SESSION_MODES } from '../shared'
import { SessionModeControls } from './session-mode-controls'

export const productSections = {
  assistant: 'Assistant',
  sessions: 'Sessions',
  history: 'History',
  knowledge: 'Knowledge',
  settings: 'Settings',
  onboarding: 'Get started',
} as const

export type ProductPage = keyof typeof productSections

export const sessionModes = SESSION_MODES

function Page({ title, description, children }: { title: string; description: string; children: ReactNode }) {
  return (
    <div className="page">
      <header className="lead"><h1>{title}</h1><p>{description}</p></header>
      {children}
    </div>
  )
}

export function ProductPages({ page, onNavigate, connection, desktop }: { page: ProductPage | null; onNavigate(next: ProductPage): void; connection: ProviderConnection; desktop?: DesktopBridge }) {
  const [showHints, setShowHints] = useState(true)
  const [permissionNotice, setPermissionNotice] = useState('')

  switch (page) {
    case null:
      return null
    case 'assistant':
      return (
        <Page title="Assistant" description="Chat with your connected AI provider.">
          <LiveAssistant connection={connection} openSettings={() => onNavigate('settings')} />
        </Page>
      )
    case 'sessions':
      return <SessionPage connection={connection}
        onUseTranscript={(text, notes) => {
          connection.prepareSession(text, notes)
          onNavigate('assistant')
        }} desktop={desktop} connected={connection.statuses.groq.key !== 'missing'} openSettings={() => onNavigate('settings')} />
    case 'history':
    case 'knowledge':
      return <Page title={productSections[page]} description={page === 'history'
        ? 'Search conversations and transcripts you saved on this device.'
        : 'Save references and writing preferences. Without relevant context, answers may be generic.'}>
        <SavedRecords key={page} desktop={desktop} group={page}
          attachDisabled={connection.busy || !!connection.attempt?.pending || connection.sources.length >= MAX_LOCAL_SOURCES}
          onAttach={entry => {
            connection.addSource({ id: entry.id, kind: 'document', label: entry.title, text: entry.body.slice(0, MAX_LOCAL_SOURCE_CHARACTERS) })
            onNavigate('assistant')
          }} />
      </Page>
    case 'settings':
      return (
        <Page title="Settings" description="Connect an AI provider and review privacy settings.">
          <div className="showcase-grid">
            <ProviderSettings connection={connection} />
            <DesktopControls desktop={desktop} />
            <StealthControls desktop={desktop} />
            <section className="showcase-panel preview-stack">
              <h2><Shield size={17} aria-hidden="true" />Privacy and access</h2>
              <Status label="Microphone" value="Inactive" />
              <Status label="Screen capture" value="Inactive" />
              <p>Presenter Mode in the toolbar pauses Halo before you share your screen. Choose what to share in your meeting app.</p>
              <div className="button-row">
                <Button disabled={!desktop} onClick={() => void openCapturePermission(desktop, 'microphone').then(setPermissionNotice)}>Microphone permissions</Button>
                <Button disabled={!desktop} onClick={() => void openCapturePermission(desktop, 'screen').then(setPermissionNotice)}>Screen permissions</Button>
              </div>
              <p className="provider-feedback" role="status">{permissionNotice}</p>
            </section>
            <section className="showcase-panel preview-stack">
              <h2>Accessibility</h2>
              <Toggle checked={showHints} onChange={setShowHints}>Show navigation hints</Toggle>
              <p className="form-details" data-visible={showHints}>Use Tab to move between controls and Escape to close menus.</p>
            </section>
          </div>
        </Page>
      )
    case 'onboarding':
      return (
        <Page title="Get started" description="Explore Halo’s workspace and see what will need setup.">
          <section className="showcase-panel onboarding-panel">
            <div><MessageSquare size={18} aria-hidden="true" /><div><h2>Try the assistant</h2><p>Connect a provider and send your first message.</p></div></div>
            <div><KeyRound size={18} aria-hidden="true" /><div><h2>Choose a provider</h2><p>Connect your preferred AI provider in Settings.</p></div></div>
            <div><Shield size={18} aria-hidden="true" /><div><h2>Review capture status</h2><p>Audio capture starts in Sessions when you choose Record audio.</p></div></div>
            <footer className="button-row">
              <Button variant="primary" onClick={() => onNavigate('assistant')}>Try assistant<ArrowRight size={16} aria-hidden="true" /></Button>
              <Button onClick={() => onNavigate('settings')}>Open settings</Button>
            </footer>
          </section>
        </Page>
      )
  }
}

function SessionPage({ desktop, connected, connection, openSettings, onUseTranscript }: {
  desktop?: DesktopBridge
  connected: boolean
  connection: ProviderConnection
  openSettings(): void
  onUseTranscript(text: string, notes: boolean): void
}) {
  const audio = useAudioCapture(desktop)
  const [saveOpen, setSaveOpen] = useState(false)
  const [saveNotice, setSaveNotice] = useState('')
  const transcriptView = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const recording = audio.phase === 'recording'
  const busy = audio.phase !== 'idle'
  const timer = [Math.floor(audio.elapsed / 60), audio.elapsed % 60].map(value => String(value).padStart(2, '0')).join(':')
  const audioOptions = audio.systemAudio
    ? [{ value: 'microphone', label: 'Microphone' }, { value: 'system', label: 'System audio' }]
    : [{ value: 'microphone', label: 'Microphone' }]

  useEffect(() => {
    const area = transcriptView.current
    if (area && follow.current) area.scrollTop = area.scrollHeight
  }, [audio.transcript])

  return (
    <Page title="Sessions" description="Record audio with permission and follow the transcript as it arrives.">
      <div className="showcase-grid">
        <section className="showcase-panel preview-stack">
          <h2><Timer size={17} aria-hidden="true" />Transcription session</h2>
          <SessionModeControls mode={connection.mode} chooseMode={connection.chooseMode} custom={connection.customMode}
            saveCustom={connection.saveCustomMode} disabled={busy || connection.busy || !!connection.attempt?.pending} />
          <Select label="Audio source" options={audioOptions} value={audio.source} disabled={busy} onChange={value => {
            if (value === 'microphone' || value === 'system') audio.setSource(value)
          }} />
          <div className="preview-status"><span>Elapsed time</span><output className="preview-timer" aria-live="off">{timer}</output></div>
          <div className="button-row">
            <Button variant="primary" disabled={busy || !connected || !desktop} onClick={() => {
              follow.current = true
              void audio.start()
            }}>Record audio</Button>
            <Button disabled={audio.phase !== 'starting' && !recording} onClick={audio.stop}><Square size={14} aria-hidden="true" />Stop</Button>
          </div>
          <p className="provider-feedback" role="status">{audio.notice || (audio.phase === 'finishing' ? 'Finishing the last audio segments…' : audio.phase === 'starting' ? 'Waiting for audio access…' : '')}</p>
        </section>
        <section className="showcase-panel preview-stack">
          <h2><ScanLine size={17} aria-hidden="true" />Capture status</h2>
          <Status label="Audio" value={recording ? (audio.source === 'system' ? 'Recording system audio' : 'Recording microphone') : 'Inactive'} />
          <Status label="Screen images" value="Inactive" />
          <p className="preview-note"><AudioLines size={16} aria-hidden="true" />Audio segments are sent to Groq Cloud. Review transcript excerpts before sending them from Assistant.</p>
          <p>Get permission from everyone whose audio will be captured.</p>
          <Button disabled={!desktop || busy} onClick={openSettings}>{connected ? 'Provider settings' : 'Connect Groq Cloud'}</Button>
        </section>
      </div>
      <section className="showcase-panel preview-stack session-transcript">
        <div className="preview-status"><h2>Transcript</h2><div className="button-row">
          <Button disabled={!desktop || busy || !audio.transcript} onClick={() => setSaveOpen(true)}>Save transcript</Button>
          <Button disabled={busy || !audio.transcript || connection.busy || !!connection.attempt?.pending} onClick={() => onUseTranscript(audio.transcript, false)}>Use in Assistant</Button>
          <Button variant="primary" disabled={busy || !audio.transcript || connection.busy || !!connection.attempt?.pending} onClick={() => onUseTranscript(audio.transcript, true)}>Prepare notes</Button>
        </div></div>
        <div ref={transcriptView} className="message-preview message-answer" tabIndex={0} aria-label="Session transcript" onScroll={event => {
          const area = event.currentTarget
          follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 24
        }}>
          <p>{audio.transcript || 'Transcribed text appears here after the first audio segment.'}</p>
        </div>
        <p className="provider-feedback" role="status">{saveNotice}</p>
        {saveOpen && <RecordEditor desktop={desktop} initial={{ kind: 'session', title: 'Session transcript', body: audio.transcript.slice(0, LIBRARY_LIMIT) }}
          onClose={() => setSaveOpen(false)} onSaved={() => { setSaveNotice('Transcript saved in History.'); setSaveOpen(false) }} />}
      </section>
    </Page>
  )
}

