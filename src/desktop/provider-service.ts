import { safeStorage } from 'electron'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { isProvider, isSessionMode, MAX_CONVERSATION_MESSAGES, MAX_PROMPT_LENGTH, MAX_REPLY_LENGTH, MAX_SCREENSHOT_BYTES, MAX_CONTEXT_EXCERPTS } from '../shared.js'
import type { KeyStatus, Provider, ProviderModel, ProviderStatus, ReplyRequest, Result, ReplyContext } from '../shared.js'
import { contextWithinBudget } from '../context-engine.js'
import { generateReply, ProviderError, providerFailure, transcribeGroq, verifyChatModels } from './provider-api.js'

export function isRequestId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9-]{36}$/i.test(value)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export function isReplyRequest(value: unknown): value is ReplyRequest {
  if (!isRecord(value) || !isRequestId(value.id) || !isProvider(value.provider) || typeof value.model !== 'string' || value.model.length > 180) return false
  if (value.screenshot !== undefined) {
    const bytes = value.screenshot
    if (value.provider !== 'gemini' || !(bytes instanceof Uint8Array) || bytes.length < 4 || bytes.length > MAX_SCREENSHOT_BYTES ||
        bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return false
  }
  const { messages } = value
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > MAX_CONVERSATION_MESSAGES) return false
  if (messages.length % 2 === 0) return false
  if (!messages.every((item: unknown, index) => isRecord(item)
    && item.role === (index % 2 === 0 ? 'user' : 'assistant')
    && typeof item.text === 'string' && !!item.text.trim()
    && item.text.length <= (item.role === 'user' ? MAX_PROMPT_LENGTH : MAX_REPLY_LENGTH))) return false
  if (value.context === undefined) return true
  const context = value.context
  if (!isRecord(context) || typeof context.style !== 'string' || !['standard', 'summary', 'actions'].includes(context.style) ||
      !Array.isArray(context.excerpts) || context.excerpts.length > MAX_CONTEXT_EXCERPTS) return false
  if (!context.excerpts.every((source: unknown) => isRecord(source) &&
    (source.kind === 'transcript' || source.kind === 'document' || source.kind === 'memory') &&
    typeof source.label === 'string' && typeof source.text === 'string')) return false
  const mode = context.mode
  if (mode !== undefined) {
    if (!isRecord(mode) || !isSessionMode(mode.id)) return false
    const custom = mode.custom
    if (custom !== undefined && (mode.id !== 'custom' || !isRecord(custom) ||
        typeof custom.instructions !== 'string' || custom.instructions.length > 1_000 ||
        (custom.length !== 'brief' && custom.length !== 'standard' && custom.length !== 'detailed'))) return false
  }
  return contextWithinBudget(context as ReplyContext, messages)
}

function secured() {
  return safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
}

class Credentials {
  private readonly temporary = new Map<Provider, string>()
  constructor(private readonly folder: string) {}

  private path(provider: Provider) {
    return join(this.folder, `${provider}.key`)
  }

  read(provider: Provider): { key: string; status: KeyStatus } {
    const temporary = this.temporary.get(provider)
    if (temporary) return { key: temporary, status: 'session' }
    try {
      if (secured()) {
        const key = safeStorage.decryptString(readFileSync(this.path(provider)))
        if (key) return { key, status: 'saved' }
      }
    } catch {
      return { key: '', status: 'missing' }
    }
    return { key: '', status: 'missing' }
  }

  save(provider: Provider, key: string) {
    try {
      if (secured()) {
        mkdirSync(this.folder, { recursive: true, mode: 0o700 })
        const staging = join(this.folder, randomUUID())
        try {
          writeFileSync(staging, safeStorage.encryptString(key), { mode: 0o600, flag: 'wx' })
          renameSync(staging, this.path(provider))
        } finally {
          rmSync(staging, { force: true })
        }
        this.temporary.delete(provider)
      } else {
        rmSync(this.path(provider), { force: true })
        this.temporary.set(provider, key)
      }
    } catch {
      throw new ProviderError('Halo couldn’t save the key securely.')
    }
  }

  remove(provider: Provider) {
    try {
      rmSync(this.path(provider), { force: true })
      this.temporary.delete(provider)
    } catch {
      throw new ProviderError('Halo couldn’t remove the saved key.')
    }
  }
}

export class ProviderService {
  private readonly keys: Credentials
  private readonly catalog = new Map<Provider, ProviderModel[]>()
  private readonly configuring = new Set<Provider>()
  private readonly usage = {
    gemini: { requests: 0, tokens: 0, retryAt: 0 },
    groq: { requests: 0, tokens: 0, retryAt: 0 },
    openai: { requests: 0, tokens: 0, retryAt: 0 },
    claude: { requests: 0, tokens: 0, retryAt: 0 },
  }
  private active: { id: string; provider: Provider; abort: AbortController } | undefined

  constructor(folder: string) {
    this.keys = new Credentials(folder)
  }

  statuses(): Record<Provider, ProviderStatus> {
    return { gemini: this.status('gemini'), groq: this.status('groq'), openai: this.status('openai'), claude: this.status('claude') }
  }

  catalogs(): Record<Provider, ProviderModel[]> {
    return {
      gemini: this.catalog.get('gemini') ?? [],
      groq: this.catalog.get('groq') ?? [],
      openai: this.catalog.get('openai') ?? [],
      claude: this.catalog.get('claude') ?? [],
    }
  }

  private status(provider: Provider): ProviderStatus {
    const { requests, tokens } = this.usage[provider]
    return { key: this.keys.read(provider).status, requests, tokens }
  }

  private async operation<T>(action: () => Promise<T> | T): Promise<Result<T>> {
    try {
      return { ok: true, value: await action() }
    } catch (error) {
      return { ok: false, error: providerFailure(error) }
    }
  }

  private async configure<T>(provider: Provider, action: () => Promise<T> | T) {
    return this.operation(async () => {
      if (this.configuring.has(provider) || this.active?.provider === provider) {
        throw new ProviderError('Finish the current provider request first.')
      }
      this.configuring.add(provider)
      try {
        return await action()
      } finally {
        this.configuring.delete(provider)
      }
    })
  }

  connect(provider: Provider, key: string) {
    return this.configure(provider, async () => {
      const models = await verifyChatModels(provider, key)
      this.keys.save(provider, key)
      this.catalog.set(provider, models)
      this.usage[provider].retryAt = 0
      return models
    })
  }

  listModels(provider: Provider) {
    return this.configure(provider, async () => {
      const { key } = this.keys.read(provider)
      if (!key) throw new ProviderError('Add a provider key in Settings first.')
      const models = await verifyChatModels(provider, key, this.catalog.get(provider))
      this.catalog.set(provider, models)
      return models
    })
  }

  disconnect(provider: Provider) {
    return this.configure(provider, () => {
      this.keys.remove(provider)
      this.catalog.delete(provider)
      this.usage[provider].retryAt = 0
      return null
    })
  }

  reply(request: ReplyRequest, publish: (text: string) => void) {
    return this.operation(async () => {
      const { id, provider, model, messages } = request
      if (this.active || this.configuring.has(provider)) throw new ProviderError('Finish the current request first.')
      const { key } = this.keys.read(provider)
      if (!key) throw new ProviderError('Add a provider key in Settings first.')
      if (!this.catalog.get(provider)?.some(option => option.value === model)) {
        throw new ProviderError('Choose a model from the refreshed provider list.')
      }
      const usage = this.usage[provider]
      const wait = Math.ceil((usage.retryAt - Date.now()) / 1000)
      if (wait > 0) throw new ProviderError('The provider limit was reached. Try again later.', wait)
      const abort = new AbortController()
      this.active = { id, provider, abort }
      usage.requests++
      try {
        const result = await generateReply(provider, model, key, messages, abort.signal, publish, 4096, request.screenshot, request.context)
        usage.tokens += result.tokens
        return { text: result.text }
      } catch (error) {
        if (error instanceof ProviderError && error.httpStatus === 404) {
          const models = this.catalog.get(provider) ?? []
          this.catalog.set(provider, models.filter(option => option.value !== model))
        }
        if (error instanceof ProviderError && error.retryAfterSeconds) {
          usage.retryAt = Date.now() + error.retryAfterSeconds * 1000
        }
        throw error
      } finally {
        this.active = undefined
      }
    }).then(result => {
      if (result.ok || this.catalog.get(request.provider)?.some(model => model.value === request.model)) return result
      return { ...result, error: { ...result.error, unavailableModel: request.model } }
    })
  }

  transcribe(audio: Uint8Array, signal: AbortSignal) {
    return this.operation(async () => {
      const { key } = this.keys.read('groq')
      if (!key) throw new ProviderError('Connect a Groq Cloud key in Settings first.')
      return transcribeGroq(key, audio, signal)
    })
  }

  stop(id?: string) {
    if (this.active && (id === undefined || this.active.id === id)) this.active.abort.abort()
  }
}
