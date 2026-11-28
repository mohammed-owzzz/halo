import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { Button, Dialog } from './components'

export type PaletteCommand = { id: string; label: string; run(): void }

export function CommandPalette({ open, close, actions }: { open: boolean; close(): void; actions: PaletteCommand[] }) {
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const field = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const id = useId()
  const filtered = actions.filter(action => action.label.toLowerCase().includes(query.trim().toLowerCase()))

  useEffect(() => {
    if (open) {
      setQuery('')
      setActive(0)
      field.current?.focus({ preventScroll: true })
    }
  }, [open])

  function execute(action: PaletteCommand) {
    close()
    action.run()
  }

  return (
    <Dialog open={open} onClose={close} title="Command palette" description="Find a workspace or action."
      footer={<Button onClick={close}>Close palette</Button>}>
      <div className="palette-panel">
        <label className="field"><span className="field-label"><Search size={13} aria-hidden="true" /> Search commands</span>
          <input ref={field} className="text-field" role="combobox" aria-expanded="true" aria-controls={id}
            aria-activedescendant={filtered[active] ? `${id}-${active}` : undefined}
            maxLength={120} value={query} onChange={event => { setQuery(event.currentTarget.value); setActive(0) }}
            onKeyDown={event => {
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault()
                const next = Math.min(Math.max(active + (event.key === 'ArrowDown' ? 1 : -1), 0), Math.max(0, filtered.length - 1))
                setActive(next)
                const area = list.current
                const row = area?.children[next]
                if (area && row) {
                  const bounds = row.getBoundingClientRect()
                  const viewport = area.getBoundingClientRect()
                  if (bounds.top < viewport.top) area.scrollTop += bounds.top - viewport.top
                  else if (bounds.bottom > viewport.bottom) area.scrollTop += bounds.bottom - viewport.bottom
                }
              } else if (event.key === 'Enter' && filtered[active]) {
                event.preventDefault()
                execute(filtered[active])
              }
            }} />
        </label>
        <div ref={list} id={id} role="listbox" aria-label="Matching commands" className="palette-items">
          {filtered.map((action, index) => (
            <Button key={action.id} id={`${id}-${index}`} role="option" variant="ghost" tabIndex={-1} aria-selected={active === index}
              onClick={() => execute(action)}>{action.label}</Button>
          ))}
          {!filtered.length && <p role="status">No matching commands.</p>}
        </div>
      </div>
    </Dialog>
  )
}
