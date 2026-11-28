import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session, shell, systemPreferences } from 'electron'
import type { DesktopCapturerSource, IpcMainInvokeEvent } from 'electron'
import { fileURLToPath } from 'node:url'
import { basename, extname, join } from 'node:path'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { open, rename, rm, writeFile } from 'node:fs/promises'
import { LocalLibrary, validateLibraryInput } from './local-library.js'
import { release } from 'node:os'
import { ProviderService, isReplyRequest, isRequestId } from './provider-service.js'
import { AudioSession } from './audio-session.js'
import { ScreenSelection } from './screen-selection.js'
import { permissionSettingsUrls } from './permission-settings.js'
import { PresenterMode, PRESENTER_BLOCKED } from './presenter-mode.js'
import { StealthController } from './stealth-controller.js'
import { DesktopSettings } from './desktop-preferences.js'
import type { LibraryGroup, Result, WorkspaceCommand } from '../shared.js'
import { APP_NAME, LIBRARY_LIMIT, LIBRARY_TITLE_LIMIT, MAX_PROMPT_LENGTH, isLibraryKind, isProvider, isShortcut } from '../shared.js'

const index = new URL('../renderer/index.html', import.meta.url)
const iconPath = fileURLToPath(new URL('./halo-icon.png', index))
const preload = fileURLToPath(new URL('./preload.cjs', import.meta.url))
const assistantEntry = new URL('#assistant', index)
let workspace: BrowserWindow | undefined
let assistant: BrowserWindow | undefined
const stealth = new StealthController(process.platform, release(), () => BrowserWindow.getAllWindows())
let providers: ProviderService
let desktopSettings: DesktopSettings
let localLibrary: LocalLibrary | undefined
let replyOwner: { id: string; contentsId: number } | undefined
const audio = new AudioSession()
const screenshots = new ScreenSelection<DesktopCapturerSource>()
let sourceListVersion = 0

function clearScreenshots() {
  sourceListVersion++
  screenshots.clear()
}
const presenter = new PresenterMode(() => {
  audio.end()
  clearScreenshots()
  providers.stop()
  if (assistant && !assistant.isDestroyed()) assistant.hide()
})
const systemAudioSupported = process.platform === 'win32'

app.setName(APP_NAME)

function createWindow(surface: 'workspace' | 'assistant') {
  const compact = surface === 'assistant'
  const window = new BrowserWindow({
    title: compact ? 'Halo Assistant' : APP_NAME,
    icon: iconPath,
    width: compact ? 414 : 1120,
    height: compact ? 540 : 760,
    minWidth: compact ? 320 : 600,
    minHeight: compact ? 350 : 520,
    alwaysOnTop: compact && desktopSettings.readState().alwaysOnTop,
    show: false,
    backgroundColor: '#080808',
    webPreferences: {
      preload,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      devTools: false,
    },
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  window.webContents.on('will-attach-webview', (event) => event.preventDefault())
  stealth.reassert(window)
  window.on('closed', publishStealth)
  window.once('ready-to-show', () => { if (!compact || !presenter.active) window.show() })
  publishStealth()
  return window
}

function publishStealth() {
  const state = stealth.probe()
  for (const window of [workspace, assistant]) {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send('stealth:changed', state)
    }
  }
  return state
}

function setStealth(enabled: boolean) {
  stealth.set(enabled)
  return publishStealth()
}

function createOverlayWindow() {
  if (presenter.active) return Promise.reject(new Error(PRESENTER_BLOCKED))
  if (assistant && !assistant.isDestroyed()) {
    if (assistant.isMinimized()) assistant.restore()
    assistant.show()
    assistant.focus()
    return Promise.resolve()
  }

  const window = createWindow('assistant')
  assistant = window
  const contentsId = window.webContents.id
  window.webContents.on('render-process-gone', () => stopReplyOwnedBy(contentsId))
  window.once('closed', () => {
    stopReplyOwnedBy(contentsId)
    if (assistant === window) assistant = undefined
  })
  return loadWindow(window, assistantEntry)
}

function stopReplyOwnedBy(contentsId: number) {
  if (replyOwner?.contentsId === contentsId) providers.stop(replyOwner.id)
}

function toggleAssistant() {
  if (presenter.active) return
  if (assistant && !assistant.isDestroyed() && assistant.isVisible() && !assistant.isMinimized()) assistant.hide()
  else void createOverlayWindow().catch(() => undefined)
}

function focusWorkspace(command: WorkspaceCommand) {
  if (presenter.active) return
  if (!workspace || workspace.isDestroyed()) createWorkspace()
  const window = workspace
  if (!window) return
  const send = () => {
    if (window.isDestroyed() || presenter.active) return
    if (window.isMinimized()) window.restore()
    window.show()
    window.focus()
    window.webContents.send('workspace:command', command)
  }
  if (window.webContents.isLoadingMainFrame()) window.webContents.once('did-finish-load', send)
  else send()
}

async function loadWindow(window: BrowserWindow, url: URL) {
  try {
    await window.loadURL(url.href)
  } catch (error) {
    if (!window.isDestroyed()) window.destroy()
    throw error
  }
}

function createWorkspace() {
  const window = createWindow('workspace')
  workspace = window
  const contentsId = window.webContents.id
  window.webContents.on('render-process-gone', () => {
    stopReplyOwnedBy(contentsId)
    audio.end()
    clearScreenshots()
  })
  window.once('closed', () => {
    stopReplyOwnedBy(contentsId)
    audio.end()
    clearScreenshots()
    workspace = undefined
    presenter.setActive(false)
    if (assistant && !assistant.isDestroyed()) assistant.close()
  })
  void loadWindow(window, index).catch(() => {
    console.error('Could not load the built renderer. Run npm run build first.')
    app.exit(1)
  })
}

function requireWindow(
  event: IpcMainInvokeEvent,
  window: BrowserWindow | undefined,
  url: URL,
  args: unknown[],
  count = 0,
) {
  const frame = event.senderFrame
  if (
    !window || window.isDestroyed() || args.length !== count ||
    event.sender !== window.webContents || !frame || frame.parent !== null ||
    frame.url !== url.href
  ) {
    throw new Error('Desktop action denied.')
  }
}

function requireChatWindow(event: IpcMainInvokeEvent, args: unknown[], count = 0) {
  if (event.sender === assistant?.webContents) requireWindow(event, assistant, assistantEntry, args, count)
  else requireWindow(event, workspace, index, args, count)
}

function libraryAction<T>(action: (library: LocalLibrary) => T | Promise<T>, error: string) {
  return async (): Promise<Result<T>> => {
    try {
      if (!localLibrary) return { ok: false, error: { message: 'Local storage is unavailable.' } }
      return { ok: true, value: await action(localLibrary) }
    } catch {
      return { ok: false, error: { message: error } }
    }
  }
}

function isLibraryGroup(value: unknown): value is LibraryGroup {
  return value === 'history' || value === 'knowledge'
}

function libraryId(value: unknown): value is string {
  return value === 'voice-profile' || isRequestId(value)
}

async function saveExport(path: string, contents: string) {
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    await writeFile(temporary, contents, { encoding: 'utf8', mode: 0o600, flag: 'wx' })
    await rename(temporary, path)
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined)
  }
}

async function readLibraryDocument(path: string) {
  if (!['.txt', '.md'].includes(extname(path).toLowerCase())) throw new Error('Unsupported format.')
  const file = await open(path, 'r')
  try {
    const stats = await file.stat()
    if (!stats.isFile() || stats.size > LIBRARY_LIMIT) throw new Error('Invalid file size.')
    const bytes = Buffer.alloc(stats.size + 1)
    let offset = 0
    while (offset < bytes.length) {
      const { bytesRead } = await file.read(bytes, offset, bytes.length - offset, offset)
      if (!bytesRead) break
      offset += bytesRead
    }
    if (offset !== stats.size) throw new Error('File changed during import.')
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, offset))
  } finally {
    await file.close()
  }
}

void app.whenReady().then(() => {
  try {
    mkdirSync(app.getPath('userData'), { recursive: true, mode: 0o700 })
    const path = join(app.getPath('userData'), 'halo.sqlite')
    closeSync(openSync(path, 'a', 0o600))
    localLibrary = new LocalLibrary(path)
  } catch {
    console.error('Halo local storage could not be initialized.')
  }
  app.dock?.setIcon(iconPath)
  providers = new ProviderService(join(app.getPath('userData'), 'provider-credentials'))
  desktopSettings = new DesktopSettings(join(app.getPath('userData'), 'desktop-settings.json'), globalShortcut, {
    assistant: toggleAssistant,
    palette: () => focusWorkspace('palette'),
    stealth: () => setStealth(!stealth.probe().enabled),
  })
  session.defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) => {
    if (presenter.active || !contents || contents !== workspace?.webContents || !details.isMainFrame ||
        (details.requestingUrl || contents.getURL()) !== index.href) return false
    return permission === 'media' && details.mediaType === 'audio' && audio.source === 'microphone'
  })
  session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) => {
    const trustedFrame = contents === workspace?.webContents && details.isMainFrame &&
      (details.requestingUrl || contents.getURL()) === index.href
    const microphone = permission === 'media' &&
      'mediaTypes' in details && Array.isArray(details.mediaTypes) &&
      details.mediaTypes.length === 1 && details.mediaTypes[0] === 'audio' && audio.source === 'microphone'
    const loopback = permission === 'display-capture' && systemAudioSupported && audio.source === 'system'
    const screenshot = permission === 'display-capture' && screenshots.authorized
    respond(!presenter.active && trustedFrame && (microphone || loopback || screenshot))
  })

  session.defaultSession.setDisplayMediaRequestHandler((request, respond) => {
    const frame = request.frame
    if (presenter.active || !request.userGesture || !request.videoRequested || !frame || frame.parent !== null ||
        frame.url !== index.href || frame.frameTreeNodeId !== workspace?.webContents.mainFrame.frameTreeNodeId) {
      respond({})
      return
    }
    if (!request.audioRequested) {
      const source = screenshots.take()
      respond(source ? { video: source } : {})
      return
    }
    if (!systemAudioSupported) {
      respond({})
      return
    }
    const run = audio.claim('system')
    if (!run) {
      respond({})
      return
    }
    const primary = String(screen.getPrimaryDisplay().id)
    void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(sources => {
      const display = sources.find(source => source.display_id === primary)
      if (!display || !audio.isCurrent(run)) respond({})
      else respond({ video: display, audio: 'loopback' })
    }, () => respond({}))
  })

  ipcMain.handle('library:list', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 3)
    const [group, query, kind] = args
    if (!isLibraryGroup(group) || typeof query !== 'string' || query.length > LIBRARY_TITLE_LIMIT ||
        (kind !== undefined && !isLibraryKind(kind))) throw new Error('Invalid search.')
    return libraryAction(library => library.list(group, query, kind), 'Couldn’t search local records.')()
  })

  ipcMain.handle('library:references', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [query] = args
    if (typeof query !== 'string' || query.length > MAX_PROMPT_LENGTH) throw new Error('Invalid search.')
    return libraryAction(library => library.references(query), 'Couldn’t find local references.')()
  })

  ipcMain.handle('library:get', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [id] = args
    if (!libraryId(id)) throw new Error('Invalid record.')
    return libraryAction(library => {
      const entry = library.get(id)
      if (!entry) throw new Error('Missing record.')
      return entry
    }, 'That record is no longer available.')()
  })

  ipcMain.handle('library:save', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 2)
    const input = validateLibraryInput(args[0])
    const id = args[1]
    if (!input || (id !== undefined && !libraryId(id))) throw new Error('Invalid record.')
    if (event.sender === assistant?.webContents && (id !== undefined || input.kind !== 'conversation')) throw new Error('Desktop action denied.')
    return libraryAction(library => library.save(input, id), 'Couldn’t save the record.')()
  })

  ipcMain.handle('library:import', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    const owner = workspace!
    return libraryAction(async library => {
      const selection = await dialog.showOpenDialog(owner, {
        title: 'Import a text document', properties: ['openFile'], filters: [{ name: 'Text documents', extensions: ['txt', 'md'] }],
      })
      if (selection.canceled || owner.isDestroyed() || presenter.active) return null
      const path = selection.filePaths[0]
      const body = await readLibraryDocument(path)
      if (owner.isDestroyed() || presenter.active) return null
      const input = validateLibraryInput({ kind: 'document', title: basename(path).slice(0, LIBRARY_TITLE_LIMIT), body })
      if (!input) throw new Error('Invalid document.')
      return library.save(input)
    }, 'Choose a readable UTF-8 TXT or Markdown file up to 128 KB.')()
  })

  ipcMain.handle('library:export', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [id] = args
    if (!libraryId(id)) throw new Error('Invalid record.')
    const owner = workspace!
    return libraryAction(async library => {
      const selection = await dialog.showSaveDialog(owner, { title: 'Export record', defaultPath: 'Halo record.txt', filters: [{ name: 'Text', extensions: ['txt'] }, { name: 'Markdown', extensions: ['md'] }] })
      if (selection.canceled || !selection.filePath || owner.isDestroyed() || presenter.active) return false
      const entry = library.get(id)
      if (!entry) throw new Error('Missing record.')
      const heading = extname(selection.filePath).toLowerCase() === '.md' ? '# ' + entry.title.replace(/\s+/g, ' ') : entry.title
      await saveExport(selection.filePath, heading + '\n\n' + entry.body + '\n')
      return true
    }, 'Couldn’t export the record.')()
  })

  ipcMain.handle('library:export-group', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [group] = args
    if (!isLibraryGroup(group)) throw new Error('Invalid record group.')
    const owner = workspace!
    return libraryAction(async library => {
      const selection = await dialog.showSaveDialog(owner, {
        title: 'Export saved collection', defaultPath: `Halo ${group}.json`, filters: [{ name: 'JSON', extensions: ['json'] }],
      })
      if (selection.canceled || !selection.filePath || owner.isDestroyed() || presenter.active) return false
      const contents = JSON.stringify({ version: 1, group, records: Array.from(library.records(group)) }, null, 2)
      await saveExport(selection.filePath, contents + '\n')
      return true
    }, 'Couldn’t export the collection.')()
  })

  ipcMain.handle('library:delete', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [id] = args
    if (!libraryId(id)) throw new Error('Invalid record.')
    return libraryAction(library => { library.delete(id); return null }, 'Couldn’t delete the record.')()
  })

  ipcMain.handle('library:clear', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [group] = args
    if (!isLibraryGroup(group)) throw new Error('Invalid record group.')
    return libraryAction(library => { library.clear(group); return null }, 'Couldn’t clear the saved records.')()
  })

  ipcMain.handle('presenter:state', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    return presenter.active
  })

  ipcMain.handle('presenter:set', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    if (typeof args[0] !== 'boolean') throw new Error('Invalid presenter state.')
    return presenter.setActive(args[0])
  })

  ipcMain.handle('presenter:minimize', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    if (presenter.active) workspace?.minimize()
  })

  ipcMain.handle('stealth:state', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    return stealth.probe()
  })

  ipcMain.handle('stealth:set', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    if (typeof args[0] !== 'boolean') throw new Error('Invalid Stealth Mode setting.')
    return setStealth(args[0])
  })

  ipcMain.handle('assistant:open', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    return createOverlayWindow()
  })
  ipcMain.handle('assistant:close', (event, ...args: unknown[]) => {
    requireWindow(event, assistant, assistantEntry, args)
    const senderWindow = assistant
    setImmediate(() => { if (senderWindow && !senderWindow.isDestroyed()) senderWindow.close() })
  })

  ipcMain.handle('assistant:resize', (event, ...args: unknown[]) => {
    requireWindow(event, assistant, assistantEntry, args, 1)
    if (typeof args[0] !== 'boolean' || !assistant) return
    const bounds = assistant.getBounds()
    const work = screen.getDisplayMatching(bounds).workArea
    const width = Math.min(work.width, args[0] ? 760 : 414)
    const height = Math.min(work.height, args[0] ? 780 : 540)
    assistant.setBounds({
      width,
      height,
      x: Math.max(work.x, Math.min(bounds.x, work.x + work.width - width)),
      y: Math.max(work.y, Math.min(bounds.y, work.y + work.height - height)),
    }, false)
  })

  ipcMain.handle('workspace:focus', (event, ...args: unknown[]) => {
    requireWindow(event, assistant, assistantEntry, args, 1)
    const [command] = args
    if (command === 'assistant' || command === 'sessions' || command === 'settings' || command === 'palette') {
      assistant?.hide()
      focusWorkspace(command)
    }
  })

  ipcMain.handle('desktop:preferences', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    return desktopSettings.readState()
  })

  ipcMain.handle('desktop:shortcut', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 2)
    const [action, value] = args
    if ((action !== 'assistant' && action !== 'palette' && action !== 'stealth') || !isShortcut(value)) throw new Error('Invalid shortcut.')
    if (action === 'stealth' && stealth.capability === 'unsupported' && value) {
      return { ok: false, error: { message: 'Native capture protection is unavailable on this platform.' } }
    }
    return desktopSettings.setShortcut(action, value)
  })

  ipcMain.handle('assistant:always-on-top', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (typeof args[0] !== 'boolean') throw new Error('Invalid window preference.')
    const result = desktopSettings.setAlwaysOnTop(args[0])
    if (result.ok && assistant && !assistant.isDestroyed()) assistant.setAlwaysOnTop(args[0])
    return result
  })

  ipcMain.handle('provider:catalog', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    return providers.catalogs()
  })

  ipcMain.handle('provider:status', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    return providers.statuses()
  })

  ipcMain.handle('provider:connect', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 2)
    const [provider, key] = args
    if (!isProvider(provider) || typeof key !== 'string' || !/^[!-~]{12,512}$/.test(key)) {
      return { ok: false, error: { message: 'Enter a valid API key.' } }
    }
    return providers.connect(provider, key)
  })

  ipcMain.handle('provider:models', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (!isProvider(args[0])) throw new Error('Invalid provider.')
    return providers.listModels(args[0])
  })

  ipcMain.handle('provider:disconnect', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    if (!isProvider(args[0])) throw new Error('Invalid provider.')
    return providers.disconnect(args[0])
  })

  ipcMain.handle('provider:reply', async (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const [request] = args
    if (!isReplyRequest(request)) return { ok: false, error: { message: 'Invalid conversation request.' } }
    if (event.sender === assistant?.webContents && request.screenshot) {
      return { ok: false, error: { message: 'Use the workspace to send a screenshot.' } }
    }
    if (replyOwner) return { ok: false, error: { message: 'Finish the current reply first.' } }
    const owner = { id: request.id, contentsId: event.sender.id }
    replyOwner = owner
    try {
      return await providers.reply(request, text => {
        if (!event.sender.isDestroyed()) event.sender.send('provider:delta', { id: request.id, text })
      })
    } finally {
      if (replyOwner === owner) replyOwner = undefined
    }
  })

  ipcMain.handle('provider:stop', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (isRequestId(args[0]) && replyOwner?.id === args[0]) stopReplyOwnedBy(event.sender.id)
  })

  ipcMain.handle('permission:settings', async (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const permission = args[0]
    if (permission !== 'screen' && permission !== 'microphone') return false
    for (const url of permissionSettingsUrls(process.platform, permission)) {
      try {
        await shell.openExternal(url)
        return true
      } catch {
        continue
      }
    }
    return false
  })

  ipcMain.handle('screen:sources', async (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    clearScreenshots()
    const version = sourceListVersion
    function unavailable(message: string) {
      const status = process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : undefined
      const blocked = status === 'denied' || status === 'restricted'
      return { ok: false, error: { message: blocked ? 'macOS blocked access to screen sources.' : message, permission: blocked ? 'screen' : undefined } }
    }
    try {
      const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false })
      if (version !== sourceListVersion) return { ok: false, error: { message: 'Screen selection was cancelled.' } }
      if (!sources.length) return unavailable('No screens or windows are available to capture.')
      return { ok: true, value: screenshots.setSources(sources) }
    } catch {
      return unavailable('Couldn’t list screen sources. Check that the window or display is available.')
    }
  })

  ipcMain.handle('screen:prepare', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    if (typeof args[0] !== 'string' || args[0].length > 100 || !screenshots.prepare(args[0])) {
      return { ok: false, error: { message: 'The screen source expired. Choose a source again.' } }
    }
    return { ok: true, value: null }
  })

  ipcMain.handle('screen:cancel', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    clearScreenshots()
  })

  ipcMain.handle('screen:status', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    return process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : 'unknown'
  })

  ipcMain.handle('audio:capabilities', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    return { systemAudio: systemAudioSupported }
  })

  ipcMain.handle('audio:begin', async (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 2)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const [id, source] = args
    if (!isRequestId(id) || (source !== 'microphone' && (source !== 'system' || !systemAudioSupported))) {
      return { ok: false, error: { message: 'This audio source is unavailable.' } }
    }
    if (providers.statuses().groq.key === 'missing') {
      return { ok: false, error: { message: 'Connect a Groq Cloud key in Settings first.' } }
    }
    if (!audio.begin(id, source)) return { ok: false, error: { message: 'An audio session is already active.' } }
    if (source === 'microphone') {
      if (process.platform === 'darwin') {
        const allowed = await systemPreferences.askForMediaAccess('microphone').catch(() => false)
        if (!allowed) {
          audio.end(id)
          return { ok: false, error: { message: 'macOS blocked microphone access.', permission: 'microphone' } }
        }
      }
      if (!audio.claim(source, id)) return { ok: false, error: { message: 'Audio capture was cancelled.' } }
    }
    return { ok: true, value: null }
  })

  ipcMain.handle('audio:transcribe', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 2)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const [id, bytes] = args
    if (!isRequestId(id)) throw new Error('Invalid audio session.')
    return audio.submit(id, bytes, (data, signal) => providers.transcribe(data, signal))
  })

  ipcMain.handle('audio:end', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    if (isRequestId(args[0])) audio.end(args[0])
  })

  createWorkspace()
  app.on('activate', () => { if (!workspace) createWorkspace() })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
  localLibrary?.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
