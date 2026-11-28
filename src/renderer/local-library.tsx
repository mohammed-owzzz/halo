import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { LIBRARY_LIMIT, LIBRARY_TITLE_LIMIT, MAX_ANSWER_INSTRUCTIONS } from '../shared'
import type { DesktopBridge, LibrarySummary } from '../shared'
import { Button, Dialog } from './components'

export function Knowledge({ desktop }: { desktop?: DesktopBridge }) {
  const [instructions, setInstructions] = useState('')
  const [savedInstructions, setSavedInstructions] = useState<string>()
  const [entries, setEntries] = useState<LibrarySummary[]>([])
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  const [instructionNotice, setInstructionNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingInstructions, setSavingInstructions] = useState(false)
  const [removing, setRemoving] = useState<LibrarySummary>()

  useEffect(() => {
    if (!desktop) return
    let current = true
    void desktop.getAnswerInstructions().then(result => {
      if (!current) return
      if (result.ok) {
        setInstructions(result.value)
        setSavedInstructions(result.value)
      } else setInstructionNotice(result.error.message)
    }).catch(() => { if (current) setInstructionNotice('Couldn’t read answer instructions.') })
    void desktop.listLibrary('knowledge', '').then(result => {
      if (!current) return
      if (result.ok) setEntries(result.value)
      else setNotice(result.error.message)
    }).catch(() => { if (current) setNotice('Couldn’t load documents.') })
    return () => { current = false }
  }, [desktop])

  async function refresh() {
    if (!desktop) return
    const result = await desktop.listLibrary('knowledge', '')
    if (!result.ok) throw new Error(result.error.message)
    setEntries(result.value)
  }

  async function saveInstructions(event: FormEvent) {
    event.preventDefault()
    if (!desktop || savingInstructions || savedInstructions === undefined) return
    setSavingInstructions(true)
    setInstructionNotice('')
    try {
      const result = await desktop.setAnswerInstructions(instructions)
      if (!result.ok) setInstructionNotice(result.error.message)
      else {
        setSavedInstructions(result.value)
        setInstructions(result.value)
        setInstructionNotice(result.value ? 'Answer instructions saved.' : 'Answer instructions cleared.')
      }
    } catch {
      setInstructionNotice('Couldn’t save answer instructions.')
    } finally {
      setSavingInstructions(false)
    }
  }

  async function addText(event: FormEvent) {
    event.preventDefault()
    if (!desktop || busy || !body.trim()) return
    setBusy(true)
    setNotice('')
    try {
      const result = await desktop.saveLibrary({ kind: 'document', title: title.trim() || 'Typed knowledge', body })
      if (!result.ok) throw new Error(result.error.message)
      setBody('')
      setTitle('')
      await refresh()
      setNotice('Text added to Knowledge.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Couldn’t save the text.')
    } finally {
      setBusy(false)
    }
  }

  async function upload() {
    if (!desktop || busy) return
    setBusy(true)
    setNotice('')
    try {
      const result = await desktop.importLibrary()
      if (!result.ok) throw new Error(result.error.message)
      if (!result.value) return
      if (result.value.imported) await refresh()
      const { imported, errors } = result.value
      setNotice([`Added ${imported} ${imported === 1 ? 'document' : 'documents'}.`, ...errors].join(' '))
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Couldn’t upload the documents.')
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!desktop || busy || !removing) return
    setBusy(true)
    setNotice('')
    try {
      const result = await desktop.deleteLibrary(removing.id)
      if (!result.ok) throw new Error(result.error.message)
      setEntries(current => current.filter(entry => entry.id !== removing.id))
      setRemoving(undefined)
      setNotice('Removed from Knowledge.')
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Couldn’t remove the document.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="showcase-grid">
    <section className="showcase-panel preview-stack">
      <h2>Answer instructions</h2>
      <p>Set how Halo should answer, even with no documents uploaded.</p>
      <form onSubmit={event => void saveInstructions(event)}>
        <label className="field"><span className="field-label">Instructions</span>
          <textarea className="text-field" rows={5} maxLength={MAX_ANSWER_INSTRUCTIONS} value={instructions}
            disabled={!desktop || savingInstructions || savedInstructions === undefined}
            placeholder="Use my resume when answering questions about my experience. Keep answers short and concise."
            onChange={event => { setInstructions(event.currentTarget.value); setInstructionNotice('') }} />
        </label>
        <div className="button-row">
          <Button type="submit" variant="primary" disabled={!desktop || savingInstructions || savedInstructions === undefined || instructions.trim() === savedInstructions}>Save instructions</Button>
        </div>
      </form>
      <p className="provider-feedback" role="status">{instructionNotice}</p>
    </section>

    <section className="showcase-panel preview-stack">
      <h2>Knowledge sources</h2>
      <p>Upload PDF, Word, TXT, or Markdown files, or paste text below. Halo stores extracted text on this device and can send excerpts with your question.</p>
      <div className="button-row">
        <Button disabled={!desktop || busy} onClick={() => void upload()}>Upload documents</Button>
      </div>
      <form onSubmit={event => void addText(event)}>
        <label className="field"><span className="field-label">Title (optional)</span>
          <input className="text-field" value={title} maxLength={LIBRARY_TITLE_LIMIT} disabled={!desktop || busy}
            onChange={event => setTitle(event.currentTarget.value)} />
        </label>
        <label className="field"><span className="field-label">Knowledge text</span>
          <textarea className="text-field" rows={4} value={body} maxLength={LIBRARY_LIMIT} disabled={!desktop || busy}
            onChange={event => setBody(event.currentTarget.value)} />
        </label>
        <div className="button-row">
          <Button type="submit" disabled={!desktop || busy || !body.trim()}>Add text</Button>
        </div>
      </form>
      <div className="entry-list" aria-label="Saved knowledge sources">
        {entries.length === 0 && <p>{desktop ? 'No knowledge sources yet.' : 'Open the desktop app to save knowledge.'}</p>}
        {entries.map(entry => <div className="preview-status" key={entry.id}>
          <span>{entry.title}</span>
          <Button variant="ghost" disabled={busy} aria-label={`Remove ${entry.title}`} onClick={() => setRemoving(entry)}>Remove</Button>
        </div>)}
      </div>
      <p className="provider-feedback" role="status">{busy ? 'Working…' : notice}</p>
    </section>
    <Dialog open={!!removing} title="Remove knowledge source?" description={removing?.title ?? ''} onClose={() => { if (!busy) setRemoving(undefined) }}>
      <Button disabled={busy} onClick={() => setRemoving(undefined)}>Cancel</Button>
      <Button variant="primary" disabled={busy} onClick={() => void remove()}>Remove</Button>
    </Dialog>
  </div>
}
