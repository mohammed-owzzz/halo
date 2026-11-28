import { useEffect, useRef, useState } from 'react'
import { FilePlus, Layers3, X } from 'lucide-react'
import type { ConversationMessage, ReplyContext } from '../shared'
import { MAX_LOCAL_SOURCE_CHARACTERS, MAX_LOCAL_SOURCES } from '../context-engine'
import type { LocalContextSource } from '../context-engine'
import { Button, Dialog, IconButton, Toggle } from './components'

export function ContextControls({ sources, messages, context, screenshot, includeHistory, setIncludeHistory, addSource, removeSource, reset, disabled }: {
  sources: LocalContextSource[]
  messages: ConversationMessage[]
  context: ReplyContext
  screenshot: boolean
  includeHistory: boolean
  setIncludeHistory(value: boolean): void
  addSource(source: LocalContextSource): void
  removeSource(id: string): void
  reset(): void
  disabled: boolean
}) {
  const [open, setOpen] = useState(false)
  const [notice, setNotice] = useState('')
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
        <Button tooltip="See which chat turns and excerpts will be sent." onClick={() => setOpen(true)}><Layers3 size={16} aria-hidden="true" />Review context</Button>
        <Button tooltip="Add a TXT or Markdown reference to your next message." disabled={disabled || sources.length >= MAX_LOCAL_SOURCES} onClick={() => input.current?.click()}><FilePlus size={16} aria-hidden="true" />Attach text file</Button>
        <Button tooltip="Start a fresh chat and clear attachments in this view." disabled={disabled} onClick={() => { fileVersion.current++; reset() }}>New chat</Button>
      </div>
      <input ref={input} hidden type="file" accept=".txt,.md,text/plain,text/markdown" onChange={event => {
        const file = event.currentTarget.files?.[0]
        event.currentTarget.value = ''
        if (file) void attachFile(file)
      }} />
      <p className="provider-feedback" role="status">{notice || (sources.length ? `${sources.length} reference ${sources.length === 1 ? 'source' : 'sources'} attached.` : '')}</p>
      <Dialog open={open} title="Context for your next message" description="Review chat history and attachments. Saved Knowledge can also supply excerpts and answer instructions when you ask." onClose={() => setOpen(false)}
        footer={<Button variant="primary" onClick={() => setOpen(false)}>Done</Button>}>
        <div className="context-picker">
          <Toggle checked={includeHistory} onChange={setIncludeHistory}>Include recent conversation</Toggle>
          <div className="context-review" tabIndex={0} aria-label="Context excerpts">
            {screenshot && <p>Screenshot attached. Review or remove it in the composer.</p>}
            {sources.map(source => (
              <div key={source.id} className="context-source">
                <strong>{source.label}</strong>
                <IconButton label={`Remove ${source.label}`} disabled={disabled} onClick={() => removeSource(source.id)}><X size={14} aria-hidden="true" /></IconButton>
              </div>
            ))}
            {context.excerpts.map((source, index) => <div className="context-excerpt" key={index}><strong>{source.label}</strong><p>{source.text}</p></div>)}
            {messages.slice(0, -1).map((message, index) => <div className="context-excerpt" key={index}><strong>{message.role === 'assistant' ? 'Assistant' : 'You'}</strong><p>{message.text}</p></div>)}
            {!screenshot && !context.excerpts.length && messages.length <= 1 && <p>No additional context will be sent.</p>}
          </div>
        </div>
      </Dialog>
    </section>
  )
}
