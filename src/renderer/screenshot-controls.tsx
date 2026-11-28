import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ImagePlus, ScanLine, X } from 'lucide-react'
import { MAX_SCREENSHOT_BYTES } from '../shared'
import type { DesktopBridge, ScreenshotSource } from '../shared'
import { Button, Dialog, IconButton, Select } from './components'
import { openCapturePermission } from './permission-help'

const MAX_IMAGE_SIDE = 1600
const MAX_FILE_BYTES = 20 * 1024 * 1024

async function normalizeImage(image: CanvasImageSource, width: number, height: number) {
  if (width <= 0 || height <= 0) throw new Error('The image has no visible content.')
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Couldn’t prepare the screenshot.')
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.86))
  if (!blob || blob.type !== 'image/jpeg' || blob.size > MAX_SCREENSHOT_BYTES) throw new Error('The screenshot is too large.')
  return new Uint8Array(await blob.arrayBuffer())
}

export function ScreenshotControls({ desktop, enabled, disabled, screenshot, onChange, onCapture, onCaptureBusy, onCaptureNotice }: {
  desktop?: DesktopBridge
  enabled: boolean
  disabled: boolean
  screenshot?: Uint8Array
  onChange?(value?: Uint8Array): void
  onCapture?(value: Uint8Array): void
  onCaptureBusy?(busy: boolean): void
  onCaptureNotice?(notice: string): void
}) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sources, setSources] = useState<ScreenshotSource[]>([])
  const [sourceId, setSourceId] = useState('')
  const [notice, setNotice] = useState('')
  const [preview, setPreview] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const task = useRef<AbortController | undefined>(undefined)

  useEffect(() => {
    if (!screenshot) {
      setPreview('')
      return
    }
    const url = URL.createObjectURL(new Blob([Uint8Array.from(screenshot)], { type: 'image/jpeg' }))
    setPreview(url)
    return () => URL.revokeObjectURL(url)
  }, [screenshot])

  useEffect(() => {
    const unsubscribe = desktop?.onCaptureCancelled(() => {
      task.current?.abort()
      task.current = undefined
      setOpen(false)
      setBusy(false)
      onCaptureBusy?.(false)
    })
    return () => {
      unsubscribe?.()
      task.current?.abort()
      void desktop?.cancelScreenshot().catch(() => undefined)
    }
  }, [desktop, onCaptureBusy])

  function begin() {
    task.current?.abort()
    const run = new AbortController()
    task.current = run
    setBusy(true)
    setNotice('')
    return run
  }

  function finish(run: AbortController) {
    if (task.current !== run || run.signal.aborted) return
    task.current = undefined
    setBusy(false)
  }

  function close() {
    task.current?.abort()
    task.current = undefined
    setBusy(false)
    setOpen(false)
    setNotice('')
    void desktop?.cancelScreenshot().catch(() => undefined)
  }

  async function chooseSource() {
    if (!desktop || !enabled || disabled || busy) return
    const run = begin()
    setSources([])
    setSourceId('')
    setOpen(true)
    try {
      const result = await desktop.screenshotSources()
      if (run.signal.aborted) return
      if (result.ok) setSources(result.value)
      else {
        const message = result.error.permission ? await openCapturePermission(desktop, 'screen') : result.error.message
        if (!run.signal.aborted) setNotice(message)
      }
    } catch {
      if (!run.signal.aborted) setNotice('Couldn’t list screen sources.')
    } finally {
      finish(run)
    }
  }

  async function capture() {
    if (!desktop || (!onCapture && !sourceId) || !enabled || disabled || task.current) return
    const run = begin()
    onCaptureNotice?.('')
    function showProblem(message: string) {
      if (run.signal.aborted) return
      if (onCapture) onCaptureNotice?.(message)
      else {
        setOpen(true)
        setSourceId('')
        setSources([])
        setNotice(message)
      }
    }
    flushSync(() => {
      setOpen(false)
      onCaptureBusy?.(true)
    })
    try {
      const result = await (onCapture ? desktop.captureAssistantDisplay() : desktop.captureScreenshot(sourceId))
      if (run.signal.aborted) return
      if (!result.ok) {
        const message = result.error.permission ? await openCapturePermission(desktop, 'screen') : result.error.message
        showProblem(message)
        return
      }
      if (onCapture) onCapture(result.value)
      else onChange?.(result.value)
    } catch {
      showProblem(onCapture ? 'Couldn’t capture the display. Try again.' : 'Couldn’t capture the selected source. Refresh the list and try again.')
    } finally {
      if (task.current === run) {
        onCaptureBusy?.(false)
        finish(run)
      }
    }
  }

  async function attachFile(file: File) {
    if (!enabled || disabled || busy) return
    if (!['image/jpeg', 'image/png'].includes(file.type) || file.size > MAX_FILE_BYTES) {
      setNotice('Choose a PNG or JPEG image under 20 MB.')
      return
    }
    const run = begin()
    try {
      const image = await createImageBitmap(file)
      try {
        const bytes = await normalizeImage(image, image.width, image.height)
        if (!run.signal.aborted) onChange?.(bytes)
      } finally {
        image.close()
      }
    } catch {
      if (!run.signal.aborted) setNotice('Couldn’t open that screenshot.')
    } finally {
      finish(run)
    }
  }

  const captureTip = !enabled ? 'Choose a connected Gemini model to answer from a screenshot.' :
    onCapture ? 'Capture this entire display and send it to Google Gemini for an answer.' : 'Capture one screen or window and review it before sending.'

  return (
    <div className={onCapture ? undefined : 'screenshot-tools'}>
      {onCapture ? <IconButton label="Answer from screenshot" tooltip={captureTip} disabled={!desktop || !enabled || disabled || busy}
        onClick={() => void capture()}><ScanLine size={15} aria-hidden="true" /></IconButton> : <>
      <div className="button-row">
        <Button tooltip={captureTip} disabled={!desktop || !enabled || disabled || busy} onClick={() => void chooseSource()}><ScanLine size={16} aria-hidden="true" />Capture screenshot</Button>
        <Button tooltip="Attach a local PNG or JPEG to the next message." disabled={!enabled || disabled || busy} onClick={() => input.current?.click()}><ImagePlus size={16} aria-hidden="true" />Attach image</Button>
        <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void attachFile(file)
        }} />
      </div>
      <div className="screenshot-preview" data-attached={!!screenshot}>
        {screenshot && preview && <img src={preview} alt="Screenshot to send" width={88} height={56} />}
        <p>{screenshot ? 'This screenshot will be sent to Google (Gemini) with your message.' : 'Screenshots are sent only when you attach one and click Send with Google (Gemini) selected.'}</p>
        {screenshot && <IconButton label="Remove screenshot" disabled={disabled} onClick={() => onChange?.(undefined)}><X size={16} aria-hidden="true" /></IconButton>}
      </div>
      <p className="provider-feedback" role="status">{open ? '' : notice}</p>
      <Dialog open={open} className="quick-capture-dialog" title="Choose a screen or window" description="Halo takes one still image of the selected source. Review the screenshot before sending it." onClose={close}
        footer={<><Button onClick={close}>Cancel</Button><Button disabled={busy} onClick={() => void chooseSource()}>Refresh sources</Button>{desktop && <Button onClick={() => void openCapturePermission(desktop, 'screen').then(setNotice)}>Screen permissions</Button>}<Button variant="primary" disabled={busy || !sourceId || !sources.length} onClick={() => void capture()}>Capture</Button></>}>
        <div className="screenshot-picker">
          <Select label="Source" options={sources} value={sourceId} onChange={setSourceId} disabled={busy} />
          <p className="provider-feedback" role="status">{notice || (busy ? 'Waiting for screen capture…' : '')}</p>
        </div>
      </Dialog>
      </>}
    </div>
  )
}
