import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ArrowRight, AudioLines, KeyRound, MessageSquare, Shield, Square, Timer } from 'lucide-react'
import { Button, Select, Toggle } from './components'
import { LiveAssistant, ProviderSettings } from './provider-controls'
import type { ProviderConnection } from './provider-controls'
import type { DesktopBridge } from '../shared'
import { Knowledge } from './local-library'
import { useAudioCapture } from './audio-capture'
import { DesktopControls } from './desktop-controls'
import { StealthControls } from './stealth-controls'
import { openCapturePermission } from './permission-help'

export const productSections = {
  assistant: 'Assistant',
  knowledge: 'Knowledge',
  settings: 'Settings',
  onboarding: 'Get started',
} as const

export type ProductPage = keyof typeof productSections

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
        <Page title="Assistant" description="Ask a question using text, an image, or a recording.">
          <div className="button-row assistant-jump">
            <Button variant="ghost" onClick={() => document.getElementById('audio-transcription')?.focus()}><AudioLines size={16} aria-hidden="true" />Go to transcription</Button>
          </div>
          <LiveAssistant connection={connection} openSettings={() => onNavigate('settings')} />
          <Transcription connection={connection} desktop={desktop} openSettings={() => onNavigate('settings')} />
        </Page>
      )
    case 'knowledge':
      return <Page title="Knowledge" description="Add background material and tell Halo how to answer.">
        <Knowledge desktop={desktop} />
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
            <div><Shield size={18} aria-hidden="true" /><div><h2>Review capture status</h2><p>Audio capture starts in Assistant when you choose Record audio.</p></div></div>
            <footer className="button-row">
              <Button variant="primary" onClick={() => onNavigate('assistant')}>Try assistant<ArrowRight size={16} aria-hidden="true" /></Button>
              <Button onClick={() => onNavigate('settings')}>Open settings</Button>
            </footer>
          </section>
        </Page>
      )
  }
}

function Transcription({ desktop, connection, openSettings }: {
  desktop?: DesktopBridge
  connection: ProviderConnection
  openSettings(): void
}) {
  const audio = useAudioCapture(desktop)
  const connected = connection.statuses.groq.key !== 'missing'
  const [attachmentNotice, setAttachmentNotice] = useState('')
  const transcriptView = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const recording = audio.phase === 'recording'
  const busy = audio.phase !== 'idle'
  const replyBusy = connection.busy || !!connection.attempt?.pending
  const replyReady = connection.statuses[connection.selected].key !== 'missing' && !!connection.models[connection.selected]
  const timer = [Math.floor(audio.elapsed / 60), audio.elapsed % 60].map(value => String(value).padStart(2, '0')).join(':')
  const audioOptions = [{ value: 'microphone', label: 'Microphone' }]
  if (audio.systemAudio) audioOptions.push({ value: 'system', label: 'System audio' })

  useEffect(() => {
    const area = transcriptView.current
    if (area && follow.current) area.scrollTop = area.scrollHeight
  }, [audio.transcript])

  function attach() {
    const attached = connection.attachTranscript(audio.transcript)
    setAttachmentNotice(attached
      ? 'Transcript attached to your next message.'
      : 'Remove a reference from the message before attaching the transcript.')
  }

  function answerTranscript() {
    const transcript = audio.transcript.trim()
    if (!transcript || busy || replyBusy || !replyReady) return
    const messages = document.getElementById('assistant-messages')
    if (messages) {
      messages.scrollTop = messages.scrollHeight
      messages.focus()
    }
    void connection.send({ transcript })
  }

  return (
    <section id="audio-transcription" tabIndex={-1} className="session-transcript" aria-label="Audio transcription">
      <section className="showcase-panel preview-stack">
        <h2><Timer size={17} aria-hidden="true" />Record a question</h2>
        <Select label="Audio source" options={audioOptions} value={audio.source} disabled={busy || !audio.systemAudio}
          tooltip={audio.systemAudio ? 'Choose what to record.' : 'This system supports microphone recording in Halo.'} onChange={value => {
          if (value === 'microphone' || value === 'system') audio.setSource(value)
        }} />
        <div className="preview-status"><span>Elapsed time</span><output className="preview-timer" aria-live="off">{timer}</output></div>
        <div className="button-row">
          <Button variant="primary" disabled={busy || !connected || !desktop} onClick={() => {
            follow.current = true
            setAttachmentNotice('')
            void audio.start()
          }}>Record audio</Button>
          <Button disabled={audio.phase !== 'starting' && !recording} onClick={() => audio.stop()}><Square size={14} aria-hidden="true" />Stop</Button>
          {!connected && <Button disabled={!desktop || busy} onClick={openSettings}>Connect Groq Cloud</Button>}
        </div>
        <p className="preview-note"><AudioLines size={16} aria-hidden="true" />Groq Cloud transcribes the audio. Answer transcribed question sends an excerpt to the selected reply provider.</p>
        <p className="provider-feedback" role="status">{audio.notice || (audio.phase === 'finishing' ? 'Finishing transcription…' : audio.phase === 'starting' ? 'Waiting for audio access…' : recording ? 'Recording…' : '')}</p>
      </section>
      <section className="showcase-panel preview-stack session-transcript">
        <div className="preview-status"><h2>Transcript</h2><div className="button-row">
          <Button disabled={busy || !audio.transcript || replyBusy} onClick={attach}>Attach transcript</Button>
          <Button variant="primary" disabled={!desktop || busy || !audio.transcript.trim() || replyBusy || !replyReady}
            tooltip={replyReady ? 'Send a transcript excerpt and answer the most recent clear question.' : 'Choose a connected provider and model first.'}
            onClick={answerTranscript}>Answer transcribed question</Button>
        </div></div>
        <div ref={transcriptView} className="message-preview message-answer" tabIndex={0} aria-label="Audio transcript" onScroll={event => {
          const area = event.currentTarget
          follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 24
        }}>
          <p>{audio.transcript || 'Transcribed text appears here after the first audio segment.'}</p>
        </div>
        <p className="provider-feedback" role="status">{attachmentNotice}</p>
      </section>
    </section>
  )
}

