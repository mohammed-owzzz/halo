import { useState } from 'react'
import { isProvider, isSessionMode, PROVIDERS, SESSION_MODES } from '../shared'
import type { CustomModePreferences, Provider, ReplyStyle, SessionMode } from '../shared'
import { Button, Dialog, Select, Toggle } from './components'

export type CustomMode = CustomModePreferences & {
  name: string
  provider?: Provider
  style: ReplyStyle
  includeHistory: boolean
}

const lengths = [
  { value: 'brief', label: 'Brief' },
  { value: 'standard', label: 'Standard' },
  { value: 'detailed', label: 'Detailed' },
]
const formats = [
  { value: 'standard', label: 'Standard reply' },
  { value: 'summary', label: 'Summary' },
  { value: 'actions', label: 'Action checklist' },
]
const providerOptions = [{ value: '', label: 'Keep current provider' }, ...PROVIDERS]

export function SessionModeControls({ mode, chooseMode, custom, saveCustom, disabled }: {
  mode: SessionMode
  chooseMode(mode: SessionMode): void
  custom: CustomMode
  saveCustom(value: CustomMode): void
  disabled: boolean
}) {
  const [draft, setDraft] = useState<CustomMode>()
  const options = SESSION_MODES.map(option => option.value === 'custom' && custom.name
    ? { ...option, label: `Custom · ${custom.name}` } : option)

  return (
    <div className="mode-controls">
      <Select label="Session mode" options={options} value={mode} disabled={disabled} onChange={value => {
        if (isSessionMode(value)) chooseMode(value)
      }} />
      <div className="button-row"><Button disabled={disabled} onClick={() => setDraft(custom)}>Custom mode settings</Button></div>
      <Dialog open={!!draft} title="Custom mode" description="Set preferences for replies made in Custom mode." onClose={() => setDraft(undefined)}
        footer={<Button variant="primary" disabled={disabled} onClick={() => {
          if (draft) saveCustom({ ...draft, name: draft.name.trim(), instructions: draft.instructions.trim() })
          setDraft(undefined)
        }}>Save preferences</Button>}>
        {draft && <div className="mode-settings">
          <label className="field"><span className="field-label">Mode name</span><input className="text-field" maxLength={40} value={draft.name} onChange={event => setDraft({ ...draft, name: event.currentTarget.value })} /></label>
          <label className="field"><span className="field-label">Custom instructions</span><textarea className="text-field" maxLength={1000} rows={3} value={draft.instructions} onChange={event => setDraft({ ...draft, instructions: event.currentTarget.value })} /></label>
          <Select label="Preferred provider" options={providerOptions} value={draft.provider ?? ''} onChange={value => setDraft({ ...draft, provider: isProvider(value) ? value : undefined })} />
          <Select label="Reply format" options={formats} value={draft.style} onChange={value => {
            if (value === 'standard' || value === 'summary' || value === 'actions') setDraft({ ...draft, style: value })
          }} />
          <Select label="Reply length" options={lengths} value={draft.length} onChange={value => {
            if (value === 'brief' || value === 'standard' || value === 'detailed') setDraft({ ...draft, length: value })
          }} />
          <Toggle checked={draft.includeHistory} onChange={includeHistory => setDraft({ ...draft, includeHistory })}>Include recent conversation</Toggle>
        </div>}
      </Dialog>
    </div>
  )
}
