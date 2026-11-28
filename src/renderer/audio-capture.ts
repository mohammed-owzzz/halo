import { useEffect, useRef, useState } from 'react'
import type { AudioSource, DesktopBridge } from '../shared'
import { openCapturePermission } from './permission-help'

const SEGMENT_MS = 10_000
const MAX_QUEUED_SEGMENTS = 2
const MAX_TRANSCRIPT_LENGTH = 36_000
const WEBM = 'audio/webm;codecs=opus'

type Phase = 'idle' | 'starting' | 'recording' | 'finishing'
type Capture = {
  id: string
  stream?: MediaStream
  analyser?: AnalyserNode
  context?: AudioContext
  recorder?: MediaRecorder
  segmentTimer?: number
  meterTimer?: number
  clockTimer?: number
  queue: Blob[]
  sending: boolean
  stopping: boolean
  transcript: string
  onComplete?: (transcript: string) => void
}

function releaseMedia(run: Capture) {
  window.clearTimeout(run.segmentTimer)
  window.clearInterval(run.meterTimer)
  window.clearInterval(run.clockTimer)
  if (run.recorder?.state === 'recording') run.recorder.stop()
  run.stream?.getTracks().forEach(track => track.stop())
  if (run.context) void run.context.close().catch(() => undefined)
  run.context = undefined
}

function captureError(error: unknown, source: AudioSource) {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError' || error.name === 'SecurityError') return 'Audio access was denied. Check your system permissions and try again.'
    if (error.name === 'NotFoundError' || error.name === 'NotReadableError') {
      return source === 'microphone' ? 'No microphone is available. Check your audio input.' : 'Couldn’t open system audio.'
    }
  }
  return 'Couldn’t start audio capture. Check the selected audio source.'
}

export function useAudioCapture(desktop?: DesktopBridge) {
  const [systemAudio, setSystemAudio] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [source, setSource] = useState<AudioSource>('microphone')
  const [notice, setNotice] = useState('')
  const [transcript, setTranscript] = useState('')
  const [elapsed, setElapsed] = useState(0)
  const current = useRef<Capture | undefined>(undefined)

  useEffect(() => {
    if (!desktop) return
    let mounted = true
    void desktop.audioCapabilities().then(value => { if (mounted) setSystemAudio(value.systemAudio) }).catch(() => undefined)
    const unsubscribe = desktop.onCaptureCancelled(() => {
      const run = current.current
      if (!run) return
      closeRun(run)
      setNotice('Recording stopped when the assistant was hidden.')
    })
    return () => {
      mounted = false
      unsubscribe()
      const run = current.current
      if (!run) return
      current.current = undefined
      releaseMedia(run)
      void desktop.endAudio(run.id).catch(() => undefined)
    }
  }, [desktop])

  function closeRun(run: Capture) {
    if (current.current !== run) return
    current.current = undefined
    releaseMedia(run)
    setPhase('idle')
    void desktop?.endAudio(run.id).catch(() => undefined)
  }

  function finishIfReady(run: Capture) {
    if (!run.stopping || run.recorder || run.sending || run.queue.length) return
    closeRun(run)
    run.onComplete?.(run.transcript)
  }

  async function sendQueued(run: Capture) {
    if (!desktop || current.current !== run || run.sending) return
    const clip = run.queue.shift()
    if (!clip) {
      finishIfReady(run)
      return
    }

    run.sending = true
    try {
      const bytes = new Uint8Array(await clip.arrayBuffer())
      if (current.current !== run) return
      const result = await desktop.transcribeAudio(run.id, bytes)
      if (current.current !== run) return
      if (!result.ok) {
        setNotice(result.error.retryAfterSeconds
          ? `${result.error.message} Retry in about ${result.error.retryAfterSeconds}s.`
          : result.error.message)
        closeRun(run)
        return
      }
      if (result.value) {
        run.transcript = [run.transcript, result.value].filter(Boolean).join('\n').slice(-MAX_TRANSCRIPT_LENGTH)
        setTranscript(run.transcript)
      }
    } catch {
      if (current.current !== run) return
      setNotice('Couldn’t transcribe the audio segment. Recording stopped.')
      closeRun(run)
    } finally {
      run.sending = false
      if (current.current === run) void sendQueued(run)
    }
  }

  function stopRun(run: Capture) {
    if (current.current !== run || run.stopping) return
    run.stopping = true
    setPhase('finishing')
    releaseMedia(run)
    finishIfReady(run)
  }

  function captureSegment(run: Capture) {
    if (current.current !== run || run.stopping || !run.stream || !run.analyser) return
    const recorder = new MediaRecorder(run.stream, { mimeType: WEBM, audioBitsPerSecond: 48_000 })
    const samples = new Float32Array(run.analyser.fftSize)
    const began = performance.now()
    const parts: Blob[] = []
    let audible = false
    run.recorder = recorder
    recorder.ondataavailable = event => { if (event.data.size) parts.push(event.data) }
    recorder.onerror = () => {
      if (current.current !== run) return
      setNotice('The audio recorder stopped unexpectedly.')
      closeRun(run)
    }
    recorder.onstop = () => {
      window.clearInterval(run.meterTimer)
      window.clearTimeout(run.segmentTimer)
      run.recorder = undefined
      if (current.current !== run) return
      if (parts.length && audible && performance.now() - began >= 800) {
        if (run.queue.length < MAX_QUEUED_SEGMENTS) run.queue.push(new Blob(parts, { type: WEBM }))
        else setNotice('Transcription fell behind. One audio segment was skipped.')
      }
      if (!run.stopping) {
        try {
          captureSegment(run)
        } catch {
          setNotice('Couldn’t continue recording.')
          closeRun(run)
        }
      }
      void sendQueued(run)
    }

    recorder.start()
    run.meterTimer = window.setInterval(() => {
      run.analyser?.getFloatTimeDomainData(samples)
      let energy = 0
      for (const sample of samples) energy += sample * sample
      audible ||= Math.sqrt(energy / samples.length) >= 0.008
    }, 100)
    run.segmentTimer = window.setTimeout(() => {
      if (recorder.state === 'recording') recorder.stop()
    }, SEGMENT_MS)
  }

  async function start() {
    if (!desktop || current.current) return
    if (!navigator.mediaDevices || typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported(WEBM)) {
      setNotice('Audio recording isn’t supported in this environment.')
      return
    }
    const run: Capture = { id: crypto.randomUUID(), queue: [], sending: false, stopping: false, transcript: '' }
    current.current = run
    setPhase('starting')
    setNotice('')
    try {
      const permission = await desktop.beginAudio(run.id, source)
      if (current.current !== run) return
      if (!permission.ok) {
        const message = permission.error.permission ? await openCapturePermission(desktop, permission.error.permission) : permission.error.message
        if (current.current !== run) return
        setNotice(message)
        closeRun(run)
        return
      }
      const input = source === 'microphone'
        ? await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        : await navigator.mediaDevices.getDisplayMedia({ audio: true, video: { displaySurface: 'monitor' } })
      for (const track of input.getVideoTracks()) {
        track.stop()
        input.removeTrack(track)
      }
      if (current.current !== run) {
        input.getTracks().forEach(track => track.stop())
        return
      }
      run.stream = input
      const track = input.getAudioTracks()[0]
      if (!track || track.readyState !== 'live') {
        const possiblyDenied = source === 'system' && desktop.platform === 'darwin'
        throw new DOMException('Audio track unavailable.', possiblyDenied ? 'NotAllowedError' : 'NotFoundError')
      }
      track.addEventListener('ended', () => {
        if (current.current !== run) return
        setNotice('The audio source disconnected.')
        stopRun(run)
      }, { once: true })
      run.context = new AudioContext()
      run.analyser = run.context.createAnalyser()
      run.context.createMediaStreamSource(input).connect(run.analyser)
      await run.context.resume()
      if (current.current !== run) return
      captureSegment(run)
      setTranscript('')
      setElapsed(0)
      setPhase('recording')
      const began = performance.now()
      run.clockTimer = window.setInterval(() => setElapsed(Math.floor((performance.now() - began) / 1000)), 500)
    } catch (error) {
      if (current.current !== run) return
      const denied = error instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(error.name)
      const message = denied ? await openCapturePermission(desktop, source === 'microphone' ? 'microphone' : 'system-audio') : captureError(error, source)
      if (current.current !== run) return
      setNotice(message)
      closeRun(run)
    }
  }

  return { source, setSource, systemAudio, phase, notice, transcript, elapsed, start, stop: (onComplete?: (transcript: string) => void) => {
    const run = current.current
    if (!run) return
    if (phase === 'starting') closeRun(run)
    else if (!run.stopping) {
      run.onComplete = onComplete
      stopRun(run)
    }
  } }
}
