type Source = { id: string; name: string }

export class ScreenSelection<T extends Source> {
  private available = new Map<string, T>()
  private pending?: { source: T; expires: number; taken: boolean }
  private listExpires = 0

  setSources(sources: T[]) {
    this.clear()
    this.available = new Map(sources.map(source => [source.id, source]))
    this.listExpires = Date.now() + 120_000
    return sources.map(source => {
      const kind = source.id.startsWith('screen:') ? 'Display' : 'Window'
      return { value: source.id, label: `${kind} · ${source.name.slice(0, 120)}` }
    })
  }

  prepare(id: string) {
    const source = this.available.get(id)
    const available = source && Date.now() <= this.listExpires
    this.pending = available ? { source, expires: this.listExpires, taken: false } : undefined
    if (!available) return false
    return true
  }

  get authorized() {
    return !!this.pending && Date.now() <= this.pending.expires
  }

  take() {
    const pending = this.pending
    if (!this.authorized || !pending || pending.taken) return undefined
    pending.taken = true
    this.available.clear()
    return pending.source
  }

  clear() {
    this.available.clear()
    this.pending = undefined
    this.listExpires = 0
  }
}
