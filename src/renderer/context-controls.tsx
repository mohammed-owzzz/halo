import { useEffect, useRef, useState } from 'react'
import { FilePlus, Layers3, X } from 'lucide-react'
import type { ConversationMessage, ReplyContext, ReplyStyle } from '../shared'
import { MAX_LOCAL_SOURCE_CHARACTERS, MAX_LOCAL_SOURCES } from '../context-engine'
import type { LocalContextSource } from '../context-engine'
import { Button, Dialog, IconButton, Select, Toggle } from './components'

const styles = [
  { value: 'standard', label: 'Standard reply' },
  { value: 'summary', label: 'Summary' },
  { value: 'actions', label: 'Action checklist' },
]

export function ContextControls({ sources, messages, context, screenshot, includeHistory, setIncludeHistory, setStyle, addSource, removeSource, reset, disabled, findSaved }: {
  sources: LocalContextSource[]
  messages: ConversationMessage[]
  context: ReplyContext
  screenshot: boolean
  includeHistory: boolean
  setIncludeHistory(value: boolean): void
  setStyle(value: ReplyStyle): void
  addSource(source: LocalContextSource): void
  removeSource(id: string): void
  reset(): void
  disabled: boolean
  findSaved?(): Promise<string>
}) {
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')
  const [searching, setSearching] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const fileVersion = useRef(0)

  useEffect(() => () => { fileVersion.current++ }, [])

  async function attachFile(file: File) {
    const version = ++fileVersion.current
    setNotice('')
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 128 * 1024) {
      setNotice('Choose a TXT or Markdown file under 128 KB.')
      return
    }
    try {
      const text = (await file.text()).trim()
      if (version !== fileVersion.current) return
      if (!text || text.includes('\0')) {
        setNotice('This file doesn’t contain readable text.')
        return
      }
      addSource({ id: crypto.randomUUID(), kind: 'document', label: file.name, text: text.slice(0, MAX_LOCAL_SOURCE_CHARACTERS) })
    } catch {
      if (version === fileVersion.current) setNotice('Couldn’t read that file.')
    }
  }

  return (
    <section className="context-tools" aria-label="Reply context">
      <div className="button-row">
        <Button onClick={() => setOpen(true)}><Layers3 size={16} aria-hidden="true" />Review context</Button>
        <Button disabled={disabled || sources.length >= MAX_LOCAL_SOURCES} onClick={() => input.current?.click()}><FilePlus size={16} aria-hidden="true" />Attach text file</Button>
        {findSaved && <Button disabled={disabled || searching || sources.length >= MAX_LOCAL_SOURCES} onClick={() => {
          setSearching(true)
          setNotice('')
          void findSaved().then(setNotice).catch(() => setNotice('Couldn’t find saved context.')).finally(() => setSearching(false))
        }}>Find saved context</Button>}
        <Button disabled={disabled || searching} onClick={() => { fileVersion.current++; reset() }}>New conversation</Button>
      </div>
      <input ref={input} hidden type="file" accept=".txt,.md,text/plain,text/markdown" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void attachFile(file)
      }} />
      <p className="provider-feedback" role="status">{notice || (sources.length ? `${sources.length} reference ${sources.length === 1 ? 'source' : 'sources'} attached.` : '')}</p>
      <Dialog open={open} title="Context for your next message" description="Review the recent chat text and excerpts Halo will send with your prompt." onClose={() => setOpen(false)}
        footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
        <div className="context-picker">
          <Toggle checked={includeHistory} onChange={setIncludeHistory}>Include recent conversation</Toggle>
          <Select label="Reply format" value={context.style} options={styles} onChange={value => {
            if (value === 'standard' || value === 'summary' || value === 'actions') setStyle(value)
          }} />
          <div className="context-review" tabIndex={0} aria-label="Context excerpts">
            {screenshot && <p>Screenshot attached. Review or remove it in the composer.</p>}
            {context.mode?.custom?.instructions && <div className="context-excerpt"><strong>Custom preferences</strong><p>{context.mode.custom.instructions}</p></div>}
            {sources.map(source => (
              <div key={source.id} className="context-source">
                <strong>{source.label}</strong>
                <IconButton label={`Remove ${source.label}`} disabled={disabled} onClick={() => removeSource(source.id)}><X size={14} aria-hidden="true" /></IconButton>
              </div>
            ))}
            {context.excerpts.map((source, index) => <div className="context-excerpt" key={index}><strong>{source.label}</strong><p>{source.text}</p></div>)}
            {messages.slice(0, -1).map((message, index) => <div className="context-excerpt" key={index}><strong>{message.role === 'assistant' ? 'Assistant' : 'You'}</strong><p>{message.text}</p></div>)}
            {!screenshot && !context.mode?.custom?.instructions && !context.excerpts.length && messages.length <= 1 && <p>No additional context will be sent.</p>}
          </div>
        </div>
      </Dialog>
    </section>
  )
}
