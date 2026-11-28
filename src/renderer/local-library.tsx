import { useEffect, useId, useState } from 'react'
import type { FormEvent } from 'react'
import { isLibraryKind, LIBRARY_LIMIT, LIBRARY_TITLE_LIMIT } from '../shared'
import type { DesktopBridge, LibraryEntry, LibraryGroup, LibraryInput, LibraryKind, LibrarySummary, Result } from '../shared'
import { Button, Dialog, Select } from './components'

const labels: Record<LibraryKind, string> = {
  conversation: 'Conversation',
  session: 'Session transcript',
  document: 'Document',
  instruction: 'Personal instruction',
  project: 'Project',
  story: 'Prepared story',
  voice: 'Voice profile',
  example: 'Writing example',
}
const knowledgeOptions = (['document', 'instruction', 'project', 'story', 'voice', 'example'] as const)
  .map(kind => ({ value: kind, label: labels[kind] }))
const blank: LibraryInput = { kind: 'document', title: '', body: '' }

export function RecordEditor({ desktop, initial, onClose, onSaved, editableKind = false }: {
  desktop?: DesktopBridge
  initial: LibraryInput | LibraryEntry
  onClose(): void
  onSaved(entry: LibraryEntry): void
  editableKind?: boolean
}) {
  const [input, setInput] = useState<LibraryInput>(initial)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const form = useId()

  async function save(event: FormEvent) {
    event.preventDefault()
    if (!desktop || busy) return
    setBusy(true)
    setNotice('')
    try {
      const result = await desktop.saveLibrary(input, 'id' in initial ? initial.id : undefined)
      if (result.ok) onSaved(result.value)
      else setNotice(result.error.message)
    } catch {
      setNotice('Couldn’t save this record.')
    } finally {
      setBusy(false)
    }
  }

  return <Dialog open title={'id' in initial ? 'Edit record' : 'Save record'} description="Halo stores this record on this device." onClose={() => { if (!busy) onClose() }}
    footer={<>
      <Button disabled={busy} onClick={onClose}>Cancel</Button>
      <Button type="submit" form={form} variant="primary" disabled={busy || !desktop || !input.title.trim() || !input.body.trim()}>Save</Button>
    </>}>
    <form id={form} className="preview-stack" onSubmit={event => void save(event)}>
      {editableKind && <Select label="Record type" options={knowledgeOptions} value={input.kind} disabled={busy} onChange={value => {
        const kind = knowledgeOptions.find(option => option.value === value)?.value
        if (kind) setInput(current => ({ ...current, kind }))
      }} />}
      <label className="field"><span className="field-label">Title</span>
        <input className="text-field" required maxLength={LIBRARY_TITLE_LIMIT} disabled={busy} value={input.title}
          onChange={event => setInput({ ...input, title: event.currentTarget.value })} />
      </label>
      <label className="field"><span className="field-label">Text</span>
        <textarea className="text-field" rows={8} required maxLength={LIBRARY_LIMIT} disabled={busy} value={input.body}
          onChange={event => setInput({ ...input, body: event.currentTarget.value })} />
      </label>
      <p className="provider-feedback" role="status">{notice}</p>
    </form>
  </Dialog>
}

export function SavedRecords({ desktop, group, onAttach, attachDisabled }: {
  desktop?: DesktopBridge
  group: LibraryGroup
  onAttach(entry: LibraryEntry): void
  attachDisabled: boolean
}) {
  const [query, setQuery] = useState('')
  const [kind, setKind] = useState<LibraryKind | 'all'>('all')
  const [matches, setMatches] = useState<LibrarySummary[]>([])
  const [selected, setSelected] = useState<string>()
  const [entry, setEntry] = useState<LibraryEntry>()
  const [editor, setEditor] = useState<LibraryInput | LibraryEntry>()
  const [confirmation, setConfirmation] = useState<{ scope: 'entry'; id: string } | { scope: 'group' }>()
  const [notice, setNotice] = useState('')
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const knowledge = group === 'knowledge'
  const visible = matches
  const active = visible.find(item => item.id === selected) ?? visible[0]
  const detail = entry && entry.id === active?.id ? entry : undefined

  useEffect(() => {
    if (!desktop) return
    let current = true
    const delay = window.setTimeout(() => {
      void desktop.listLibrary(group, query, kind === 'all' ? undefined : kind).then(result => {
        if (!current) return
        if (result.ok) setMatches(result.value)
        else { setMatches([]); setNotice(result.error.message) }
      }).catch(() => { if (current) { setMatches([]); setNotice('Couldn’t read saved records.') } })
    }, 100)
    return () => { current = false; window.clearTimeout(delay) }
  }, [desktop, group, query, kind, version])

  useEffect(() => {
    const id = active?.id
    if (!desktop || !id) return
    let current = true
    void desktop.getLibrary(id).then(result => {
      if (!current) return
      if (result.ok) setEntry(result.value)
      else { setEntry(undefined); setNotice(result.error.message) }
    }).catch(() => { if (current) { setEntry(undefined); setNotice('Couldn’t read this record.') } })
    return () => { current = false }
  }, [desktop, active?.id, version])

  function saved(item: LibraryEntry) {
    setNotice('Saved on this device.')
    setEditor(undefined)
    setQuery('')
    setKind('all')
    setEntry(item)
    setSelected(item.id)
    setVersion(value => value + 1)
  }

  async function perform<T>(action: () => Promise<Result<T>>, success: (value: T) => void) {
    if (busy) return
    setNotice('')
    setBusy(true)
    try {
      const result = await action()
      if (result.ok) success(result.value)
      else setNotice(result.error.message)
    } catch {
      setNotice('Couldn’t complete the action.')
    } finally {
      setBusy(false)
    }
  }

  return <>
    <div className="showcase-grid">
      <section className="showcase-panel preview-stack" aria-label="Saved records">
        <label className="field"><span className="field-label">Search saved records</span>
          <input className="text-field" type="search" value={query} maxLength={LIBRARY_TITLE_LIMIT} disabled={!desktop}
            onChange={event => { setNotice(''); setQuery(event.currentTarget.value) }} />
        </label>
        <Select label="Record type" value={kind} onChange={value => { if (value === 'all' || isLibraryKind(value)) setKind(value) }} disabled={!desktop} options={[
          { value: 'all', label: 'All records' },
          ...(knowledge ? knowledgeOptions : [
            { value: 'conversation', label: labels.conversation },
            { value: 'session', label: labels.session },
          ]),
        ]} />
        <div className="entry-list">
          {visible.map(item => <Button className="entry-button" variant="ghost" key={item.id} aria-pressed={active?.id === item.id}
            onClick={() => setSelected(item.id)}><span><strong>{item.title}</strong><span>{labels[item.kind]} · {new Date(item.updatedAt).toLocaleDateString()}</span></span></Button>)}
          {!visible.length && <p>{desktop ? query || kind !== 'all' ? 'No matching records.' : 'No saved records yet.' : 'Open the desktop app to use local storage.'}</p>}
        </div>
        {knowledge && <div className="button-row">
          <Button variant="primary" disabled={!desktop || busy} onClick={() => setEditor(blank)}>New record</Button>
          <Button disabled={!desktop || busy} onClick={() => {
            if (desktop) void perform(() => desktop.importLibrary(), item => { if (item) saved(item) })
          }}>Import text</Button>
        </div>}
        <div className="button-row">
          <Button disabled={!desktop || busy} onClick={() => {
            if (desktop) void perform(() => desktop.exportLibraryGroup(group), exported => { if (exported) setNotice('Exported.') })
          }}>Export collection</Button>
          <Button disabled={!desktop || busy} onClick={() => setConfirmation({ scope: 'group' })}>Clear collection</Button>
        </div>
        <p className="provider-feedback" role="status">{notice}</p>
      </section>
      <section className="showcase-panel preview-stack entry-detail" aria-label="Record details">
        <h2>{detail?.title ?? 'Record details'}</h2>
        <div className="message-preview message-answer" tabIndex={0}>{detail?.body ?? 'Select a record to read it.'}</div>
        <div className="button-row">
          <Button disabled={!detail || busy} onClick={() => { if (detail) setEditor(detail) }}>Edit</Button>
          <Button disabled={!detail || busy} onClick={() => {
            if (desktop && detail) void perform(() => desktop.exportLibrary(detail.id), exported => { if (exported) setNotice('Exported.') })
          }}>Export record</Button>
          {knowledge && <Button disabled={!detail || busy || attachDisabled} onClick={() => { if (detail) onAttach(detail) }}>Use in Assistant</Button>}
          <Button disabled={!detail || busy} onClick={() => { if (detail) setConfirmation({ scope: 'entry', id: detail.id }) }}>Delete</Button>
        </div>
      </section>
    </div>
    {editor && <RecordEditor desktop={desktop} initial={editor} editableKind={!('id' in editor)} onClose={() => setEditor(undefined)} onSaved={saved} />}
    <Dialog open={!!confirmation} title={confirmation?.scope === 'group' ? 'Clear saved collection?' : 'Delete this record?'}
      description="This permanently removes the selected data from Halo’s local records." onClose={() => { if (!busy) setConfirmation(undefined) }}
      footer={<><Button disabled={busy} onClick={() => setConfirmation(undefined)}>Cancel</Button>
        <Button variant="primary" disabled={busy || !desktop} onClick={() => {
          if (!desktop || !confirmation) return
          void perform(() => confirmation.scope === 'group' ? desktop.clearLibrary(group) : desktop.deleteLibrary(confirmation.id), () => {
            setEntry(undefined)
            setConfirmation(undefined)
            setNotice('Deleted.')
            setVersion(value => value + 1)
          })
        }}>Delete</Button></>}>
      <p className="provider-feedback" role="status">{notice}</p>
    </Dialog>
  </>
}
