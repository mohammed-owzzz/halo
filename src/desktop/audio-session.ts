import { MAX_AUDIO_BYTES } from '../shared.js'
import type { AudioSource, Result } from '../shared.js'

type Run = { id: string; source: AudioSource; abort: AbortController; claimed: boolean; uploading: boolean }

export function supportsSystemAudio(platform: string, version: string) {
  if (platform === 'win32') return true
  return platform === 'darwin' && Number(version.split('.')[0]) >= 15
}

export class AudioSession {
  private active?: Run

  get source() {
    return this.active?.source
  }

  begin(id: string, source: AudioSource) {
    if (this.active) return false
    this.active = { id, source, abort: new AbortController(), claimed: false, uploading: false }
    return true
  }

  claim(source: AudioSource, id?: string) {
    const run = this.active
    if (!run || run.source !== source || run.claimed || (id !== undefined && run.id !== id)) return undefined
    run.claimed = true
    return run
  }

  isCurrent(run: Run) {
    return run === this.active
  }

  async submit(id: string, bytes: unknown, upload: (data: Uint8Array, signal: AbortSignal) => Promise<Result<string>>): Promise<Result<string>> {
    const run = this.active
    if (!run || run.id !== id || !run.claimed || run.uploading) return { ok: false, error: { message: 'Audio session is inactive or busy.' } }
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 16 || bytes.byteLength > MAX_AUDIO_BYTES ||
        bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3) {
      return { ok: false, error: { message: 'Invalid audio segment.' } }
    }
    run.uploading = true
    try {
      return await upload(bytes, run.abort.signal)
    } finally {
      run.uploading = false
    }
  }

  end(id?: string) {
    if (!this.active || (id !== undefined && id !== this.active.id)) return
    this.active.abort.abort()
    this.active = undefined
  }
}
