import type { StealthState } from '../shared.js'

type CaptureWindow = {
  isDestroyed(): boolean
  setContentProtection(value: boolean): void
  isContentProtected(): boolean
}

export class StealthController {
  readonly capability: StealthState['capability']
  private enabled = false
  private readonly applied = new WeakMap<CaptureWindow, boolean>()
  private readonly failed = new WeakSet<CaptureWindow>()

  constructor(platform: string, release: string, private readonly windows: () => CaptureWindow[]) {
    const build = Number(release.split('.')[2])
    this.capability = platform === 'darwin' ? 'partial' : platform === 'win32'
      ? build >= 19041 ? 'exclusion' : 'masking'
      : 'unsupported'
  }

  set(enabled: boolean): StealthState {
    this.enabled = enabled && this.capability !== 'unsupported'
    for (const window of this.windows()) this.reassert(window)
    return this.probe()
  }

  reassert(window: CaptureWindow) {
    if (this.capability === 'unsupported' || window.isDestroyed()) return
    if (!this.failed.has(window) && (this.applied.get(window) ?? false) === this.enabled) return
    this.failed.add(window)
    try {
      window.setContentProtection(this.enabled)
      if (window.isContentProtected() !== this.enabled) return
      this.applied.set(window, this.enabled)
      this.failed.delete(window)
    } catch {
      return
    }
  }

  probe(): StealthState {
    const applied = this.windows().every(window => window.isDestroyed() ||
      (!this.failed.has(window) && (this.applied.get(window) ?? false) === this.enabled))
    return { enabled: this.enabled, capability: this.capability, applied }
  }
}
