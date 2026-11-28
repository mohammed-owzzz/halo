export const APP_NAME = 'Halo'

export type CapturePermission = 'screen' | 'microphone'

export interface DesktopBridge {
  platform: string
  listLibrary(group: LibraryGroup, query: string, kind?: LibraryKind): Promise<Result<LibrarySummary[]>>
  findLibraryReferences(query: string): Promise<Result<LibraryEntry[]>>
  getLibrary(id: string): Promise<Result<LibraryEntry>>
  saveLibrary(input: LibraryInput, id?: string): Promise<Result<LibraryEntry>>
  importLibrary(): Promise<Result<LibraryEntry | null>>
  exportLibrary(id: string): Promise<Result<boolean>>
  exportLibraryGroup(group: LibraryGroup): Promise<Result<boolean>>
  deleteLibrary(id: string): Promise<Result<null>>
  clearLibrary(group: LibraryGroup): Promise<Result<null>>
  openPermissionSettings(permission: CapturePermission): Promise<boolean>
  openAssistant(): Promise<void>
  closeAssistant(): Promise<void>
  resizeAssistant(expanded: boolean): Promise<void>
  focusWorkspace(command: WorkspaceCommand): Promise<void>
  onWorkspaceCommand(listener: (command: WorkspaceCommand) => void): () => void
  desktopPreferences(): Promise<DesktopPreferences & { registered: Record<ShortcutAction, boolean> }>
  setDesktopShortcut(action: ShortcutAction, value: Shortcut): Promise<Result<null>>
  setAssistantAlwaysOnTop(value: boolean): Promise<Result<null>>
  presenterMode(): Promise<boolean>
  setPresenterMode(active: boolean): Promise<boolean>
  minimizePresenterWindow(): Promise<void>
  stealthMode(): Promise<StealthState>
  setStealthMode(enabled: boolean): Promise<StealthState>
  onStealthMode(listener: (state: StealthState) => void): () => void
  verifiedModels(): Promise<Record<Provider, ProviderModel[]>>
  providerStatuses(): Promise<Record<Provider, ProviderStatus>>
  connectProvider(provider: Provider, key: string): Promise<Result<ProviderModel[]>>
  listProviderModels(provider: Provider): Promise<Result<ProviderModel[]>>
  disconnectProvider(provider: Provider): Promise<Result<null>>
  streamReply(request: ReplyRequest): Promise<Result<{ text: string }>>
  stopReply(id: string): Promise<void>
  onReplyUpdate(listener: (update: ReplyUpdate) => void): () => void
  audioCapabilities(): Promise<{ systemAudio: boolean }>
  beginAudio(id: string, source: AudioSource): Promise<Result<null>>
  transcribeAudio(id: string, bytes: Uint8Array): Promise<Result<string>>
  endAudio(id: string): Promise<void>
  screenshotSources(): Promise<Result<ScreenshotSource[]>>
  prepareScreenshot(sourceId: string): Promise<Result<null>>
  cancelScreenshot(): Promise<void>
  screenAccessStatus(): Promise<'not-determined' | 'granted' | 'denied' | 'restricted' | 'unknown'>
}

export const PROVIDERS = [
  { value: 'openai', label: 'OpenAI (ChatGPT)' },
  { value: 'claude', label: 'Anthropic (Claude)' },
  { value: 'gemini', label: 'Google (Gemini)' },
  { value: 'groq', label: 'Groq Cloud' },
] as const

export type Provider = typeof PROVIDERS[number]['value']
export function isProvider(value: unknown): value is Provider {
  return PROVIDERS.some(provider => provider.value === value)
}
export type ConversationMessage = { role: 'user' | 'assistant'; text: string }
export type ProviderModel = { value: string; label: string }
export type KeyStatus = 'missing' | 'session' | 'saved'
export type ProviderStatus = { key: KeyStatus; requests: number; tokens: number }
export type ProviderFailure = { message: string; retryAfterSeconds?: number; unavailableModel?: string; permission?: CapturePermission }
export type Result<T> = { ok: true; value: T } | { ok: false; error: ProviderFailure }
export type ReplyRequest = { id: string; provider: Provider; model: string; messages: ConversationMessage[]; screenshot?: Uint8Array; context?: ReplyContext }
export type ReplyUpdate = { id: string; text: string }
export const MAX_PROMPT_LENGTH = 6000
export const MAX_REPLY_LENGTH = 24_000
export const MAX_CONVERSATION_MESSAGES = 12

export type AudioSource = 'microphone' | 'system'
export const MAX_AUDIO_BYTES = 1_048_576

export type ScreenshotSource = { value: string; label: string }
export const MAX_SCREENSHOT_BYTES = 2_097_152

export type ContextSourceKind = 'transcript' | 'document' | 'memory'
export type ContextExcerpt = { kind: ContextSourceKind; label: string; text: string }
export type ReplyStyle = 'standard' | 'summary' | 'actions'
export type ReplyContext = { style: ReplyStyle; excerpts: ContextExcerpt[]; mode?: ModeContext }
export const MAX_CONTEXT_CHARACTERS = 24_000
export const MAX_CONTEXT_EXCERPTS = 5
export const MAX_EXCERPT_LENGTH = 1_600

export const SESSION_MODES = [
  { value: 'general', label: 'General assistant' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'interview', label: 'Interview mode' },
  { value: 'study', label: 'Study' },
  { value: 'presentation', label: 'Presentation' },
  { value: 'custom', label: 'Custom' },
] as const

export type SessionMode = typeof SESSION_MODES[number]['value']
export type CustomModePreferences = { instructions: string; length: 'brief' | 'standard' | 'detailed' }
export type ModeContext = { id: SessionMode; custom?: CustomModePreferences }

export function isSessionMode(value: unknown): value is SessionMode {
  return SESSION_MODES.some(mode => mode.value === value)
}

export const SHORTCUT_OPTIONS = [
  { value: '', label: 'Off' },
  { value: 'CommandOrControl+Shift+Space', label: 'Cmd/Ctrl + Shift + Space' },
  { value: 'CommandOrControl+Shift+K', label: 'Cmd/Ctrl + Shift + K' },
  { value: 'CommandOrControl+Alt+H', label: 'Cmd/Ctrl + Alt/Option + H' },
  { value: 'CommandOrControl+Alt+K', label: 'Cmd/Ctrl + Alt/Option + K' },
] as const

export type Shortcut = typeof SHORTCUT_OPTIONS[number]['value']
export type ShortcutAction = 'assistant' | 'palette' | 'stealth'
export type StealthState = {
  enabled: boolean
  capability: 'exclusion' | 'masking' | 'partial' | 'unsupported'
  applied: boolean
}
export type WorkspaceCommand = 'assistant' | 'sessions' | 'settings' | 'palette'
export type DesktopPreferences = {
  alwaysOnTop: boolean
  shortcuts: Record<ShortcutAction, Shortcut>
}

export function isShortcut(value: unknown): value is Shortcut {
  return SHORTCUT_OPTIONS.some(option => option.value === value)
}

export const LIBRARY_LIMIT = 128 * 1024
export const LIBRARY_TITLE_LIMIT = 120
export const LIBRARY_KINDS = ['conversation', 'session', 'document', 'instruction', 'project', 'story', 'voice', 'example'] as const
export type LibraryKind = typeof LIBRARY_KINDS[number]
export type LibraryGroup = 'history' | 'knowledge'
export type LibraryInput = { kind: LibraryKind; title: string; body: string }
export type LibraryEntry = LibraryInput & { id: string; updatedAt: number }
export type LibrarySummary = Omit<LibraryEntry, 'body'>

export function isLibraryKind(value: unknown): value is LibraryKind {
  return LIBRARY_KINDS.some(kind => kind === value)
}
