export const PRESENTER_BLOCKED = 'End Presenter Mode to use the assistant or capture.'

export class PresenterMode {
  private enabled = false

  constructor(private readonly suspend: () => void) {}

  get active() {
    return this.enabled
  }

  setActive(value: boolean) {
    if (value === this.enabled) return this.enabled
    this.enabled = value
    if (value) this.suspend()
    return this.enabled
  }
}
