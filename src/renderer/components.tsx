import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import type { ComponentPropsWithRef, KeyboardEvent, ReactNode } from 'react'
import { Check, ChevronDown, CircleAlert, X } from 'lucide-react'

type ButtonProps = ComponentPropsWithRef<'button'> & {
  variant?: 'primary' | 'secondary' | 'ghost'
  tooltip?: string
}

export function Button({ variant = 'secondary', type = 'button', className, tooltip, title, ...props }: ButtonProps) {
  return <button type={type} title={tooltip ?? title} className={['button', `button--${variant}`, className].filter(Boolean).join(' ')} {...props} />
}

export function IconButton({ label, children, ...props }: Omit<ButtonProps, 'children' | 'aria-label'> & {
  label: string
  children: ReactNode
}) {
  return <Button {...props} variant="ghost" className="icon-button" aria-label={label} title={label}>{children}</Button>
}

type Option = { value: string; label: string }

export function Select({ label, options, value, onChange, disabled = false, tooltip }: {
  label: string
  tooltip?: string
  options: readonly Option[]
  value: string
  onChange(value: string): void
  disabled?: boolean
}) {
  const id = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const list = useRef<HTMLUListElement>(null)
  const search = useRef({ text: '', time: 0 })
  const [open, setOpen] = useState(false)
  const selected = options.findIndex((option) => option.value === value)
  const [active, setActive] = useState(selected < 0 ? 0 : selected)

  useLayoutEffect(() => {
    const input = trigger.current
    const popup = list.current
    if (!input || !popup) return
    if (!open || disabled) {
      if (open) setOpen(false)
      if (popup.matches(':popover-open')) popup.hidePopover()
      return
    }

    function position() {
      if (!input || !popup) return
      const bounds = input.getBoundingClientRect()
      const safeMargin = 8
      const gap = 6
      const heightBelow = window.innerHeight - bounds.bottom - safeMargin - gap
      const heightAbove = bounds.top - safeMargin - gap
      const width = Math.min(bounds.width, window.innerWidth - 2 * safeMargin)
      const inline = Math.max(safeMargin, Math.min(bounds.left, window.innerWidth - width - safeMargin))
      const placeAbove = heightBelow < 184 && heightAbove > heightBelow

      popup.style.setProperty('--select-left', `${inline}px`)
      popup.style.setProperty('--select-width', `${width}px`)
      popup.style.setProperty('--select-max-height', `${Math.max(0, placeAbove ? heightAbove : heightBelow)}px`)
      popup.style.setProperty('--select-top', placeAbove ? 'auto' : `${bounds.bottom + gap}px`)
      popup.style.setProperty('--select-bottom', placeAbove ? `${window.innerHeight - bounds.top + gap}px` : 'auto')
    }

    position()
    if (!popup.matches(':popover-open')) popup.showPopover()
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)

    const closeOutside = (event: PointerEvent) => {
      const path = event.composedPath()
      if (!path.includes(input) && !path.includes(popup)) setOpen(false)
    }

    document.addEventListener('pointerdown', closeOutside)
    return () => {
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      document.removeEventListener('pointerdown', closeOutside)
    }
  }, [open, disabled])

  useEffect(() => {
    const popup = list.current
    const option = popup?.children[active]
    if (!open || !popup || !option) return

    const bounds = popup.getBoundingClientRect()
    const optionBounds = option.getBoundingClientRect()
    const top = bounds.top + popup.clientTop
    const bottom = top + popup.clientHeight
    if (optionBounds.top < top) popup.scrollTop += optionBounds.top - top
    else if (optionBounds.bottom > bottom) popup.scrollTop += optionBounds.bottom - bottom
  }, [active, open])

  function show(start = selected < 0 ? 0 : selected) {
    search.current = { text: '', time: 0 }
    setActive(start)
    setOpen(true)
  }

  function choose(index: number) {
    const option = options[index]
    if (!option) return
    onChange(option.value)
    setOpen(false)
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const { key } = event
    if (key === 'Tab') {
      setOpen(false)
      return
    }
    if (!open && (key === 'ArrowDown' || key === 'ArrowUp')) {
      event.preventDefault()
      show()
      return
    }
    if (open) {
      const directions: Record<string, number | undefined> = {
        ArrowDown: Math.min(active + 1, options.length - 1),
        ArrowUp: Math.max(active - 1, 0),
        Home: 0,
        End: options.length - 1,
      }
      const next = directions[key]
      if (next !== undefined) {
        event.preventDefault()
        setActive(next)
        return
      }
      if (key === 'Escape' || key === 'Enter' || key === ' ') {
        event.preventDefault()
        if (key === 'Escape') setOpen(false)
        else choose(active)
        return
      }
    }
    if (key.length !== 1 || key === ' ' || event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    const now = Date.now()
    const previous = search.current
    const query = now - previous.time < 600 && open ? previous.text + key.toLowerCase() : key.toLowerCase()
    const repeated = [...query].every((character) => character === query[0])
    const prefix = repeated ? query[0] : query
    const from = repeated ? (open ? active : selected) + 1 : 0
    const match = Array.from({ length: options.length }, (_, offset) => (from + offset) % options.length)
      .find((index) => options[index].label.toLowerCase().startsWith(prefix))
    if (!open) show(match)
    else if (match !== undefined) setActive(match)
    search.current = { text: query, time: now }
  }

  return (
    <div className="field">
      <span id={`${id}-label`} className="field-label">{label}</span>
      <button
        ref={trigger}
        type="button"
        className="button select-trigger"
        title={tooltip ?? `Choose ${label.toLowerCase()}.`}
        role="combobox"
        aria-labelledby={`${id}-label`}
        aria-expanded={open}
        aria-controls={`${id}-options`}
        aria-activedescendant={open && options[active] ? `${id}-option-${active}` : undefined}
        disabled={disabled || !options.length}
        onKeyDown={onKeyDown}
        onClick={() => open ? setOpen(false) : show()}
        onBlur={() => setOpen(false)}
      >
        <span>{options[selected]?.label ?? 'Choose an option'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <ul ref={list} id={`${id}-options`} role="listbox" aria-labelledby={`${id}-label`} className="select-options" popover="manual">
        {options.map((option, index) => (
          <li
            key={option.value}
            id={`${id}-option-${index}`}
            role="option"
            aria-selected={index === selected}
            data-active={open && index === active}
            onMouseMove={() => setActive(index)}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => { trigger.current?.focus({ preventScroll: true }); choose(index) }}
          >
            <span>{option.label}</span>
            {index === selected && <Check size={16} aria-hidden="true" />}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function Dialog({ title, description, open, onClose, error = false, className, footer, children }: {
  title: string
  description: string
  open: boolean
  onClose(): void
  error?: boolean
  className?: string
  footer?: ReactNode
  children: ReactNode
}) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const close = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!open || !element) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    element.showModal()
    close.current?.focus({ preventScroll: true })
    return () => {
      if (element.open) element.close()
      if (opener?.isConnected) opener.focus({ preventScroll: true })
    }
  }, [open])

  return (
    <dialog
      ref={dialog}
      className={className ? `modal ${className}` : 'modal'}
      role={error ? 'alertdialog' : 'dialog'}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={(event) => { event.preventDefault(); onClose() }}
    >
      <div className="modal-content">
        <div className="modal-heading">
          <div>
            {error && <CircleAlert size={22} aria-hidden="true" />}
            <h2 id={`${id}-title`}>{title}</h2>
          </div>
          <Button ref={close} variant="ghost" className="icon-button" aria-label="Close dialog" onClick={onClose}>
            <X size={18} aria-hidden="true" />
          </Button>
        </div>
        <p id={`${id}-description`}>{description}</p>
        {footer && children}
        <div className="button-row modal-actions">{footer ?? children}</div>
      </div>
    </dialog>
  )
}

export function Status({ label, value }: { label: string; value: string }) {
  return <div className="preview-status"><span>{label}</span><span>{value}</span></div>
}

export function Toggle({ checked, onChange, children, disabled = false }: {
  checked: boolean
  disabled?: boolean
  onChange(checked: boolean): void
  children: ReactNode
}) {
  return (
    <label className="toggle">
      <span>{children}</span>
      <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={(event) => onChange(event.currentTarget.checked)} />
      <span className="toggle-track" aria-hidden="true" />
    </label>
  )
}
