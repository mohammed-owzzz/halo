import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { KeyRound } from 'lucide-react'
import { isProvider, LIBRARY_LIMIT, LIBRARY_TITLE_LIMIT, MAX_CONVERSATION_MESSAGES, MAX_PROMPT_LENGTH, PROVIDERS } from '../shared'
import type { ConversationMessage, LibraryInput, DesktopBridge, Provider, ProviderFailure, ProviderModel, ProviderStatus, ReplyStyle, SessionMode } from '../shared'
import { Button, Select } from './components'
import { RecordEditor } from './local-library'
import { ScreenshotControls } from './screenshot-controls'
import { ContextControls } from './context-controls'
import { SessionModeControls } from './session-mode-controls'
import type { CustomMode } from './session-mode-controls'
import { sessionNotesPrompt } from '../session-modes'
import { buildReplyContext, MAX_LOCAL_SOURCE_CHARACTERS, MAX_LOCAL_SOURCES } from '../context-engine'
import type { LocalContextSource } from '../context-engine'

type Attempt = { id: string; prompt: string; text: string; pending: boolean }

type Thread = `${Provider}:${SessionMode}` | 'session'
const emptyConversation: ConversationMessage[] = []
const defaultCustomMode: CustomMode = { name: '', instructions: '', length: 'standard', style: 'standard', includeHistory: true }
const missing: ProviderStatus = { key: 'missing', requests: 0, tokens: 0 }
const statusLabel = { missing: 'Key not configured', session: 'Session key active', saved: 'Key saved securely' }

function errorText(error: ProviderFailure) {
  return error.retryAfterSeconds ? `${error.message} Retry in about ${error.retryAfterSeconds}s.` : error.message
}

export function useProviderConnection(desktop?: DesktopBridge) {
  const [selected, setSelected] = useState<Provider>('gemini')
  const [statuses, setStatuses] = useState({ gemini: missing, groq: missing, openai: missing, claude: missing })
  const [catalog, setCatalog] = useState<Record<Provider, ProviderModel[]>>({ gemini: [], groq: [], openai: [], claude: [] })
  const [models, setModels] = useState<Record<Provider, string>>({ gemini: '', groq: '', openai: '', claude: '' })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [draft, setDraft] = useState('')
  const [screenshot, setScreenshot] = useState<Uint8Array>()
  const [sources, setSources] = useState<LocalContextSource[]>([])
  const [includeHistory, setIncludeHistory] = useState(true)
  const [style, setStyle] = useState<ReplyStyle>('standard')
  const [conversationVersion, setConversationVersion] = useState(0)
  const [mode, setMode] = useState<SessionMode>('general')
  const [customMode, setCustomMode] = useState(defaultCustomMode)
  const [sessionThread, setSessionThread] = useState(false)
  const [threads, setThreads] = useState<Partial<Record<Thread, ConversationMessage[]>>>({})
  const thread: Thread = sessionThread ? 'session' : `${selected}:${mode}`
  const conversation = threads[thread] ?? emptyConversation
  const snapshot = useMemo(() => buildReplyContext(draft, conversation, sources, includeHistory, style, {
    id: mode, ...(mode === 'custom' ? { custom: { instructions: customMode.instructions, length: customMode.length } } : {}),
  }), [draft, conversation, sources, includeHistory, style, mode, customMode])
  const [attempt, setAttempt] = useState<Attempt>()
  const [replyNotice, setReplyNotice] = useState('')
  const active = useRef<string | null>(null)
  const actionLock = useRef(false)
  const contextLookup = useRef(0)

  useEffect(() => {
    if (!desktop) return
    let mounted = true
    const refresh = () => void Promise.all([desktop.providerStatuses(), desktop.verifiedModels()]).then(([value, catalogs]) => {
      if (!mounted) return
      setStatuses(value)
      setCatalog(catalogs)
      setModels(current => ({
        gemini: catalogs.gemini.some(item => item.value === current.gemini) ? current.gemini : catalogs.gemini[0]?.value ?? '',
        groq: catalogs.groq.some(item => item.value === current.groq) ? current.groq : catalogs.groq[0]?.value ?? '',
        openai: catalogs.openai.some(item => item.value === current.openai) ? current.openai : catalogs.openai[0]?.value ?? '',
        claude: catalogs.claude.some(item => item.value === current.claude) ? current.claude : catalogs.claude[0]?.value ?? '',
      }))
    }).catch(() => { if (mounted) setNotice('Couldn’t read provider settings.') })
    refresh()
    window.addEventListener('focus', refresh)
    const unsubscribe = desktop.onReplyUpdate(update => {
      if (active.current !== update.id) return
      setAttempt(previous => previous?.id === update.id && previous.pending
        ? { ...previous, text: previous.text + update.text } : previous)
    })
    return () => {
      mounted = false
      window.removeEventListener('focus', refresh)
      unsubscribe()
    }
  }, [desktop])

  function keepModels(provider: Provider, next: ProviderModel[]) {
    setCatalog(current => ({ ...current, [provider]: next }))
    setModels(current => {
      const available = next.some(model => model.value === current[provider])
      return { ...current, [provider]: available ? current[provider] : next[0]?.value ?? '' }
    })
  }

  function chooseProvider(provider: Provider) {
    if (active.current || actionLock.current || provider === selected) return
    contextLookup.current++
    setSelected(provider)
    setSessionThread(false)
    setScreenshot(undefined)
    setSources([])
    setNotice('')
    setReplyNotice('')
    setAttempt(undefined)
  }

  async function manage(operation: 'connect' | 'refresh' | 'disconnect', key = '') {
    if (!desktop || actionLock.current || active.current) return
    const provider = selected
    actionLock.current = true
    setBusy(true)
    setNotice('')
    try {
      switch (operation) {
        case 'connect': {
          const result = await desktop.connectProvider(provider, key)
          if (!result.ok) setNotice(errorText(result.error))
          else {
            keepModels(provider, result.value)
            setNotice(result.value.length ? 'Choose a verified model in Assistant.' : 'No models passed. Check your key’s access or quota, then refresh.')
          }
          break
        }
        case 'refresh': {
          const result = await desktop.listProviderModels(provider)
          if (!result.ok) setNotice(errorText(result.error))
          else {
            keepModels(provider, result.value)
            setNotice(result.value.length ? 'Verified models refreshed.' : 'No models passed. Check your key’s access or quota, then refresh.')
          }
          break
        }
        case 'disconnect': {
          const result = await desktop.disconnectProvider(provider)
          if (!result.ok) setNotice(errorText(result.error))
          else {
            keepModels(provider, [])
            setNotice('Provider key removed.')
          }
          break
        }
      }
      setStatuses(await desktop.providerStatuses())
    } catch {
      setNotice('Couldn’t update provider settings. Try again.')
    } finally {
      actionLock.current = false
      setBusy(false)
    }
  }

  async function send() {
    const prompt = draft.trim()
    if (!desktop || !prompt || !models[selected] || statuses[selected].key === 'missing' || active.current || actionLock.current) return
    contextLookup.current++
    const id = crypto.randomUUID()
    const { messages, context } = snapshot
    const sourceIds = new Set(sources.map(source => source.id))
    active.current = id
    setDraft('')
    setReplyNotice('')
    setAttempt({ id, prompt, text: '', pending: true })
    try {
      const result = await desktop.streamReply({ id, provider: selected, model: models[selected], messages, context, screenshot: selected === 'gemini' ? screenshot : undefined })
      if (result.ok) {
        setScreenshot(undefined)
        setSources(current => current.filter(source => !sourceIds.has(source.id)))
        const answer: ConversationMessage = { role: 'assistant', text: result.value.text }
        setThreads(current => ({ ...current, [thread]: [...(current[thread] ?? emptyConversation), { role: 'user' as const, text: prompt }, answer].slice(-MAX_CONVERSATION_MESSAGES * 3) }))
        setAttempt(undefined)
      } else {
        if (result.error.unavailableModel) {
          keepModels(selected, catalog[selected].filter(model => model.value !== result.error.unavailableModel))
        }
        setReplyNotice(errorText(result.error))
        setAttempt(current => current?.id === id ? { ...current, pending: false } : current)
        setDraft(current => current || prompt)
      }
    } catch {
      setReplyNotice('Couldn’t contact the desktop service. Try again.')
      setAttempt(current => current?.id === id ? { ...current, pending: false } : current)
      setDraft(current => current || prompt)
    } finally {
      active.current = null
      void desktop.providerStatuses().then(setStatuses).catch(() => undefined)
    }
  }

  function stop() {
    const id = active.current
    if (id && desktop) void desktop.stopReply(id).catch(() => setReplyNotice('Couldn’t stop the current request.'))
  }

  function addSource(source: LocalContextSource) {
    if (active.current) return
    setSources(previous => previous.length >= MAX_LOCAL_SOURCES || previous.some(item => item.text === source.text)
      ? previous : [...previous, source])
  }

  async function findSavedContext() {
    if (!desktop || active.current) return ''
    const version = ++contextLookup.current
    const result = await desktop.findLibraryReferences(draft.trim())
    if (version !== contextLookup.current) return ''
    if (!result.ok) return result.error.message
    if (!result.value.length) return 'No saved context matches this message.'
    for (const entry of result.value) addSource({
      id: entry.id, kind: 'document', label: entry.title, text: entry.body,
    })
    return 'Review the excerpts before sending.'
  }

  function resetConversation() {
    if (active.current) return
    contextLookup.current++
    setConversationVersion(value => value + 1)
    setThreads(previous => ({ ...previous, [thread]: [] }))
    setSources([])
    setScreenshot(undefined)
    setDraft('')
    setReplyNotice('')
    setAttempt(undefined)
  }

  function applyCustomMode(preferences: CustomMode) {
    if (preferences.provider && preferences.provider !== selected) chooseProvider(preferences.provider)
    setIncludeHistory(preferences.includeHistory)
    setStyle(preferences.style)
  }

  function chooseMode(value: SessionMode) {
    if (active.current || actionLock.current || value === mode) return
    contextLookup.current++
    setMode(value)
    setSessionThread(false)
    setSources([])
    setScreenshot(undefined)
    setAttempt(undefined)
    setReplyNotice('')
    setConversationVersion(version => version + 1)
    if (value === 'custom') applyCustomMode(customMode)
    else {
      setStyle('standard')
      setIncludeHistory(true)
    }
  }

  function saveCustomMode(value: CustomMode) {
    if (active.current || actionLock.current) return
    setCustomMode(value)
    if (mode === 'custom') applyCustomMode(value)
  }

  function prepareSession(text: string, notes: boolean) {
    if (active.current || actionLock.current) return
    contextLookup.current++
    setSessionThread(true)
    setThreads(previous => ({ ...previous, session: [] }))
    setConversationVersion(version => version + 1)
    setAttempt(undefined)
    setScreenshot(undefined)
    setReplyNotice('')
    setDraft(notes ? sessionNotesPrompt(mode) : '')
    setSources([{ id: crypto.randomUUID(), kind: 'transcript', label: 'Session transcript', text: text.slice(-MAX_LOCAL_SOURCE_CHARACTERS) }])
  }

  function leaveSession() {
    if (active.current) return
    resetConversation()
    setSessionThread(false)
  }

  return {
    mode, customMode, chooseMode, saveCustomMode, prepareSession, sessionThread, leaveSession, findSavedContext,
    sources, addSource, removeSource: (id: string) => setSources(current => current.filter(source => source.id !== id)),
    snapshot, includeHistory, setIncludeHistory, setStyle, resetConversation, conversationVersion,
    desktop, available: !!desktop, selected, chooseProvider, models, catalog, statuses, busy, notice, manage,
    draft, setDraft, screenshot, setScreenshot, conversation, attempt, replyNotice, send, stop,
    chooseModel: (model: string) => setModels(current => ({ ...current, [selected]: model })),
  }
}

export type ProviderConnection = ReturnType<typeof useProviderConnection>

export function ProviderSettings({ connection }: { connection: ProviderConnection }) {
  const [key, setKey] = useState('')
  const status = connection.statuses[connection.selected]
  const blocked = !connection.available || connection.busy || !!connection.attempt?.pending

  function connect(event: FormEvent) {
    event.preventDefault()
    if (blocked || !key.trim()) return
    void connection.manage('connect', key.trim())
    setKey('')
  }

  return (
    <section className="showcase-panel preview-stack">
      <h2><KeyRound size={17} aria-hidden="true" />AI providers</h2>
      <Select label="Provider" options={PROVIDERS} value={connection.selected} disabled={connection.busy || !!connection.attempt?.pending} onChange={value => {
        if (isProvider(value)) connection.chooseProvider(value)
        setKey('')
      }} />
      <p className="provider-state">{connection.available ? statusLabel[status.key] : 'Open the desktop app to connect a provider.'}</p>
      <form className="provider-form" onSubmit={connect}>
        <label className="field"><span className="field-label">API key</span><input className="text-field" type="password" value={key} onChange={event => setKey(event.currentTarget.value)} maxLength={512} autoComplete="off" disabled={blocked} /></label>
        <div className="button-row">
          <Button type="submit" variant="primary" disabled={blocked || !key.trim()} aria-busy={connection.busy}>Connect</Button>
          <Button disabled={blocked || status.key === 'missing'} onClick={() => void connection.manage('refresh')}>Refresh models</Button>
          <Button disabled={blocked || status.key === 'missing'} onClick={() => void connection.manage('disconnect')}>Remove key</Button>
        </div>
      </form>
      <p className="provider-feedback" role="status">{connection.busy ? 'Checking provider settings…' : connection.notice}</p>
      <p>Connect and Refresh models test up to five text models using short requests that count toward your provider quota.</p>
      <p>Usage since launch · {status.requests} chat requests · {status.tokens} reported tokens</p>
    </section>
  )
}

export function LiveAssistant({ connection, openSettings, allowCapture = true }: { connection: ProviderConnection; openSettings(): void; allowCapture?: boolean }) {
  const messages = useRef<HTMLDivElement>(null)
  const follow = useRef(true)
  const [saveInput, setSaveInput] = useState<LibraryInput>()
  const [saveNotice, setSaveNotice] = useState('')
  const status = connection.statuses[connection.selected]
  const attempt = connection.attempt
  const pending = !!attempt?.pending
  const idle = !connection.conversation.length && !attempt
  const unavailable = !connection.available || status.key === 'missing'
  const hasModel = !!connection.models[connection.selected]

  useEffect(() => {
    const area = messages.current
    if (area && follow.current) area.scrollTop = area.scrollHeight
  }, [attempt?.text, attempt?.id, connection.conversation])

  function saveConversation() {
    const sections: string[] = []
    let remaining = LIBRARY_LIMIT
    for (let index = connection.conversation.length - 2; index >= 0; index -= 2) {
      const [user, assistant] = connection.conversation.slice(index, index + 2)
      const pair = `You: ${user.text}\n\nAssistant: ${assistant.text}`
      if (pair.length > remaining) break
      sections.unshift(pair)
      remaining -= pair.length + 4
    }
    setSaveNotice('')
    setSaveInput({
      kind: 'conversation', title: connection.conversation[0]?.text.replace(/\s+/g, ' ').slice(0, LIBRARY_TITLE_LIMIT) || 'Conversation',
      body: sections.join('\n\n'),
    })
  }

  function saveExample() {
    const answer = connection.conversation.at(-1)
    const question = connection.conversation.at(-2)
    if (answer?.role !== 'assistant' || !question) return
    setSaveNotice('')
    setSaveInput({
      kind: 'example', title: question.text.replace(/\s+/g, ' ').slice(0, LIBRARY_TITLE_LIMIT),
      body: answer.text,
    })
  }

  return (
    <section className="showcase-panel preview-stack" aria-label="AI conversation">
      <div className="provider-picker">
        <Select label="Provider" options={PROVIDERS} value={connection.selected} disabled={pending || connection.busy} onChange={value => {
          follow.current = true
          if (isProvider(value)) connection.chooseProvider(value)
        }} />
        <Select label="Model" options={connection.catalog[connection.selected]} value={connection.models[connection.selected]} disabled={pending || connection.busy} onChange={connection.chooseModel} />
      </div>
      <SessionModeControls mode={connection.mode} chooseMode={connection.chooseMode} custom={connection.customMode}
        saveCustom={connection.saveCustomMode} disabled={pending || connection.busy} />
      <div className="preview-status">
        <span>{connection.sessionThread ? 'Session conversation' : 'Mode conversation'}</span>
        <Button disabled={!connection.sessionThread || pending || connection.busy} onClick={connection.leaveSession}>Return to mode chat</Button>
      </div>
      <p>Prompts and included context are sent to the selected provider when you send a message.</p>
      <div ref={messages} className="message-preview" tabIndex={0} aria-label="Messages" onScroll={event => {
        const area = event.currentTarget
        follow.current = area.scrollHeight - area.scrollTop - area.clientHeight < 24
      }}>
        {idle && <p>{unavailable ? 'Connect an API key in Settings to chat.' : hasModel ? 'Send a message to begin.' : 'Refresh the model list in Settings.'}</p>}
        {connection.conversation.map((message, index) => (
          <p key={index} className={message.role === 'user' ? 'message-prompt' : 'message-answer'}>{message.text}</p>
        ))}
        {attempt && <>
          <p className="message-prompt">{attempt.prompt}</p>
          <p className="message-answer">{attempt.text || (pending ? 'Waiting for provider…' : 'No reply received.')}</p>
        </>}
      </div>
      <ContextControls key={`${connection.selected}:${connection.conversationVersion}`} sources={connection.sources} messages={connection.snapshot.messages} context={connection.snapshot.context}
        screenshot={!!connection.screenshot} includeHistory={connection.includeHistory} setIncludeHistory={connection.setIncludeHistory}
        setStyle={connection.setStyle} addSource={connection.addSource} removeSource={connection.removeSource}
        reset={connection.resetConversation} findSaved={allowCapture && connection.available ? connection.findSavedContext : undefined} disabled={pending || connection.busy} />
      {allowCapture && <ScreenshotControls key={`${connection.selected}:${connection.conversationVersion}`} desktop={connection.desktop} enabled={connection.selected === 'gemini'}
        disabled={pending || connection.busy} screenshot={connection.selected === 'gemini' ? connection.screenshot : undefined} onChange={connection.setScreenshot} />}
      <form className="preview-compose" onSubmit={event => {
        event.preventDefault()
        follow.current = true
        void connection.send()
      }}>
        <label className="field"><span className="field-label">Message</span><textarea className="text-field" value={connection.draft} onChange={event => connection.setDraft(event.currentTarget.value)} onKeyDown={event => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
            event.preventDefault()
            follow.current = true
            void connection.send()
          }
        }} maxLength={MAX_PROMPT_LENGTH} placeholder="Ask a question" rows={3} /></label>
        <div className="button-row">
          <Button type="submit" variant="primary" disabled={unavailable || !hasModel || pending || connection.busy || !connection.draft.trim()}>Send</Button>
          <Button disabled={!pending} onClick={connection.stop}>Stop</Button>
          <Button onClick={openSettings}>Provider settings</Button>
          <Button disabled={!connection.available || pending || !connection.conversation.length} onClick={saveConversation}>Save chat</Button>
          {allowCapture && <Button disabled={!connection.available || pending || !connection.conversation.length} onClick={saveExample}>Save writing example</Button>}
        </div>
      </form>
      <p className="provider-feedback" role="status">{connection.replyNotice || (pending ? 'Receiving reply.' : saveNotice)}</p>
      {saveInput && <RecordEditor desktop={connection.desktop} initial={saveInput} onClose={() => setSaveInput(undefined)}
        onSaved={entry => { setSaveNotice(entry.kind === 'example' ? 'Example saved in Knowledge.' : 'Conversation saved in History.'); setSaveInput(undefined) }} />}
    </section>
  )
}
