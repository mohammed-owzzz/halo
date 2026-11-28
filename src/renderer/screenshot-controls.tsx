import { useEffect, useRef, useState } from 'react'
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

function waitForFrame(video: HTMLVideoElement, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(signal.reason)
  if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return Promise.resolve()
  return new Promise<void>((resolve, reject) => {
    const finish = (error?: Error) => {
      video.removeEventListener('loadeddata', loaded)
      video.removeEventListener('error', failed)
      signal.removeEventListener('abort', aborted)
      if (error) reject(error)
      else resolve()
    }
    const loaded = () => finish()
    const failed = () => finish(new Error('The screen stream ended before Halo could capture it.'))
    const aborted = () => finish(new Error('No screen frame was received.'))
    video.addEventListener('loadeddata', loaded, { once: true })
    video.addEventListener('error', failed, { once: true })
    signal.addEventListener('abort', aborted, { once: true })
  })
}

async function takeScreenshot(signal: AbortSignal) {
  const stream = await navigator.mediaDevices.getDisplayMedia({
    audio: false,
    video: { width: { ideal: MAX_IMAGE_SIDE }, height: { ideal: MAX_IMAGE_SIDE }, frameRate: { ideal: 2 } },
  })
  const video = document.createElement('video')
  video.muted = true
  video.autoplay = true
  video.playsInline = true
  try {
    if (signal.aborted) throw signal.reason
    video.srcObject = stream
    await waitForFrame(video, AbortSignal.any([signal, AbortSignal.timeout(8_000)]))
    return await normalizeImage(video, video.videoWidth, video.videoHeight)
  } finally {
    stream.getTracks().forEach(track => track.stop())
    video.srcObject = null
  }
}

export function ScreenshotControls({ desktop, enabled, disabled, screenshot, onChange }: {
  desktop?: DesktopBridge
  enabled: boolean
  disabled: boolean
  screenshot?: Uint8Array
  onChange(value?: Uint8Array): void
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

  useEffect(() => () => {
    task.current?.abort()
    void desktop?.cancelScreenshot().catch(() => undefined)
  }, [desktop])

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

  async function selectSource(id: string) {
    if (!desktop || !enabled || disabled || busy) return
    const run = begin()
    setSourceId(id)
    try {
      const permission = await desktop.prepareScreenshot(id)
      if (run.signal.aborted) return
      if (!permission.ok) {
        setNotice(permission.error.message)
        setSourceId('')
        setSources([])
      }
    } catch {
      if (!run.signal.aborted) {
        setSourceId('')
        setNotice('Couldn’t prepare the selected source.')
      }
    } finally {
      finish(run)
    }
  }

  async function capture() {
    if (!desktop || !sourceId || !enabled || disabled || busy) return
    const run = begin()
    try {
      const bytes = await takeScreenshot(run.signal)
      if (run.signal.aborted) return
      onChange(bytes)
      setOpen(false)
    } catch (error) {
      if (!run.signal.aborted) {
        setSources([])
        setSourceId('')
        const denied = error instanceof DOMException && error.name === 'NotAllowedError'
        const status = denied ? await desktop.screenAccessStatus().catch(() => 'unknown') : 'unknown'
        if (run.signal.aborted) return
        if (denied && ((desktop.platform === 'darwin' && status !== 'granted') || desktop.platform === 'win32')) {
          const message = await openCapturePermission(desktop, 'screen')
          if (!run.signal.aborted) setNotice(message)
        } else if (error instanceof DOMException && error.name === 'InvalidStateError') {
          setNotice('Keep Halo focused when clicking Capture, then try again.')
        } else {
          setNotice('Couldn’t capture the selected source. Close this dialog and choose it again.')
        }
      }
    } finally {
      if (!run.signal.aborted) void desktop.cancelScreenshot().catch(() => undefined)
      finish(run)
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
        if (!run.signal.aborted) onChange(bytes)
      } finally {
        image.close()
      }
    } catch {
      if (!run.signal.aborted) setNotice('Couldn’t open that screenshot.')
    } finally {
      finish(run)
    }
  }

  return (
    <div className="screenshot-tools">
      <div className="button-row">
        <Button disabled={!desktop || !enabled || disabled || busy} onClick={() => void chooseSource()}><ScanLine size={16} aria-hidden="true" />Capture screenshot</Button>
        <Button disabled={!enabled || disabled || busy} onClick={() => input.current?.click()}><ImagePlus size={16} aria-hidden="true" />Attach image</Button>
        <input ref={input} type="file" accept="image/jpeg,image/png" hidden onChange={event => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) void attachFile(file)
        }} />
      </div>
      <div className="screenshot-preview" data-attached={!!screenshot}>
        {screenshot && preview && <img src={preview} alt="Screenshot to send" width={88} height={56} />}
        <p>{screenshot ? 'This screenshot will be sent to Google (Gemini) with your message.' : 'Screenshots are sent only when you attach one and click Send with Google (Gemini) selected.'}</p>
        {screenshot && <IconButton label="Remove screenshot" disabled={disabled} onClick={() => onChange(undefined)}><X size={16} aria-hidden="true" /></IconButton>}
      </div>
      <p className="provider-feedback" role="status">{open ? '' : notice}</p>
      <Dialog open={open} title="Choose a screen or window" description="Halo takes one still image of the selected source. Review the screenshot before sending it." onClose={close}
        footer={<><Button onClick={close}>Cancel</Button>{desktop && <Button onClick={() => void openCapturePermission(desktop, 'screen').then(setNotice)}>Screen permissions</Button>}<Button variant="primary" disabled={busy || !sourceId || !sources.length} onClick={() => void capture()}>Capture</Button></>}>
        <div className="screenshot-picker">
          <Select label="Source" options={sources} value={sourceId} onChange={id => void selectSource(id)} disabled={busy} />
          <p className="provider-feedback" role="status">{notice || (busy ? 'Waiting for screen capture…' : '')}</p>
        </div>
      </Dialog>
    </div>
  )
}
