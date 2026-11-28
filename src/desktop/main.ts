import { app, BrowserWindow, desktopCapturer, dialog, globalShortcut, ipcMain, screen, session, shell, systemPreferences } from 'electron'
import type { DesktopCapturerSource, IpcMainInvokeEvent, NativeImage, WebContents } from 'electron'
import { fileURLToPath } from 'node:url'
import { basename, extname, join } from 'node:path'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { rename, rm, writeFile } from 'node:fs/promises'
import { extractKnowledgeDocument, KNOWLEDGE_EXTENSIONS } from './document-import.js'
import { applySavedKnowledge } from '../context-engine.js'
import { LocalLibrary, validateLibraryInput } from './local-library.js'
import { release } from 'node:os'
import { ProviderService, isReplyRequest, isRequestId } from './provider-service.js'
import { AudioSession, supportsSystemAudio } from './audio-session.js'
import { ScreenSelection } from './screen-selection.js'
import { permissionSettingsUrls } from './permission-settings.js'
import { PresenterMode, PRESENTER_BLOCKED } from './presenter-mode.js'
import { StealthController } from './stealth-controller.js'
import { DesktopSettings } from './desktop-preferences.js'
import type { LibraryGroup, Result, WorkspaceCommand } from '../shared.js'
import { APP_NAME, LIBRARY_TITLE_LIMIT, MAX_ANSWER_INSTRUCTIONS, MAX_SCREENSHOT_BYTES, isLibraryKind, isProvider, isShortcut } from '../shared.js'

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
type ScreenState = { selection: ScreenSelection<DesktopCapturerSource>; version: number }
const screenStates = new Map<number, ScreenState>()
let audioOwner: { contentsId: number; id: string } | undefined

function screenState(contentsId: number) {
  let state = screenStates.get(contentsId)
  if (!state) {
    state = { selection: new ScreenSelection(), version: 0 }
    screenStates.set(contentsId, state)
  }
  return state
}

function clearScreenshots(contentsId: number) {
  const state = screenStates.get(contentsId)
  if (state) {
    state.version++
    state.selection.clear()
  }
}

function screenshotUnavailable(message: string): Result<Uint8Array> {
  const status = process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : undefined
  const blocked = status === 'denied' || status === 'restricted'
  return { ok: false, error: { message: blocked ? 'macOS blocked screen capture.' : message, permission: blocked ? 'screen' : undefined } }
}

function screenshotBytes(image: NativeImage | undefined, missingImageMessage: string): Result<Uint8Array> {
  if (!image || image.isEmpty()) return screenshotUnavailable(missingImageMessage)
  let bytes = image.toJPEG(86)
  if (bytes.length > MAX_SCREENSHOT_BYTES) bytes = image.toJPEG(65)
  if (!bytes.length || bytes.length > MAX_SCREENSHOT_BYTES) return screenshotUnavailable('The screenshot could not be prepared within the image size limit.')
  return { ok: true, value: Uint8Array.from(bytes) }
}

function endOwnedAudio(contentsId: number, id?: string) {
  if (audioOwner?.contentsId !== contentsId || (id !== undefined && audioOwner?.id !== id)) return
  if (audio.source === 'system' && useMacAudioPicker) setMacAudioPicker(false)
  audio.end(audioOwner.id)
  audioOwner = undefined
}

function resetCapture(contentsId: number) {
  clearScreenshots(contentsId)
  screenStates.delete(contentsId)
  endOwnedAudio(contentsId)
}

function trustedCaptureFrame(contents: WebContents | null, url: string) {
  return !!contents && ((contents === workspace?.webContents && url === index.href) ||
    (contents === assistant?.webContents && url === assistantEntry.href))
}

function trustedPermissionFrame(contents: WebContents, requestingUrl?: string) {
  const documentUrl = contents.getURL()
  return trustedCaptureFrame(contents, documentUrl) &&
    (!requestingUrl || requestingUrl === documentUrl || requestingUrl === index.href)
}

const presenter = new PresenterMode(() => {
  if (audioOwner) endOwnedAudio(audioOwner.contentsId)
  for (const id of screenStates.keys()) clearScreenshots(id)
  providers.stop()
  if (assistant && !assistant.isDestroyed()) assistant.hide()
})
const systemAudioSupported = supportsSystemAudio(process.platform, process.getSystemVersion?.() ?? '')
const useMacAudioPicker = process.platform === 'darwin' && systemAudioSupported

function setMacAudioPicker(enabled: boolean) {
  session.defaultSession.setDisplayMediaRequestHandler((_request, respond) => respond({}), { useSystemPicker: enabled })
}

function matchingScreenSource(sources: DesktopCapturerSource[], displayId: number) {
  return sources.find(source => source.display_id === String(displayId)) ??
    (sources.length === 1 && !sources[0].display_id && screen.getAllDisplays().length === 1 ? sources[0] : undefined)
}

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
  if (compact) applyAssistantPin(window)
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
  if (assistant && !assistant.isDestroyed()) applyAssistantPin(assistant)
  return publishStealth()
}

function applyAssistantPin(window: BrowserWindow) {
  const pinned = desktopSettings.readState().alwaysOnTop
  if (window.isAlwaysOnTop() !== pinned) window.setAlwaysOnTop(pinned)
  if (process.platform === 'darwin') {
    const fullscreen = pinned && !stealth.probe().enabled
    if (window.isVisibleOnAllWorkspaces() !== fullscreen) {
      window.setVisibleOnAllWorkspaces(fullscreen, { visibleOnFullScreen: fullscreen })
    }
  }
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
  window.webContents.on('render-process-gone', () => {
    stopReplyOwnedBy(contentsId)
    resetCapture(contentsId)
  })
  const cancelCapture = () => {
    resetCapture(contentsId)
    if (!window.webContents.isDestroyed()) window.webContents.send('capture:cancel')
  }
  window.on('hide', cancelCapture)
  window.on('minimize', cancelCapture)
  window.once('closed', () => {
    stopReplyOwnedBy(contentsId)
    resetCapture(contentsId)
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
    resetCapture(contentsId)
  })
  window.once('closed', () => {
    stopReplyOwnedBy(contentsId)
    resetCapture(contentsId)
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
    if (presenter.active || !contents || !details.isMainFrame || !trustedPermissionFrame(contents, details.requestingUrl)) return false
    return permission === 'media' && details.mediaType === 'audio' &&
      audioOwner?.contentsId === contents.id && audio.source === 'microphone'
  })
  session.defaultSession.setPermissionRequestHandler((contents, permission, respond, details) => {
    if (presenter.active || !contents || !details.isMainFrame || !trustedPermissionFrame(contents, details.requestingUrl)) {
      respond(false)
      return
    }
    const ownsAudio = audioOwner?.contentsId === contents.id
    const microphone = permission === 'media' && ownsAudio &&
      'mediaTypes' in details && Array.isArray(details.mediaTypes) &&
      details.mediaTypes.length === 1 && details.mediaTypes[0] === 'audio' && audio.source === 'microphone'
    const loopback = permission === 'display-capture' && ownsAudio && systemAudioSupported && audio.source === 'system'
    respond(microphone || loopback)
  })

  session.defaultSession.setDisplayMediaRequestHandler((request, respond) => {
    const frame = request.frame
    const owner = frame?.url === assistantEntry.href ? assistant : workspace
    const contents = owner?.webContents
    if (presenter.active || !request.userGesture || !request.videoRequested || !frame || !contents || frame.parent !== null ||
        !trustedCaptureFrame(contents, frame.url) || frame.frameTreeNodeId !== contents.mainFrame.frameTreeNodeId) {
      respond({})
      return
    }
    if (!request.audioRequested || process.platform !== 'win32' || audioOwner?.contentsId !== contents.id) {
      respond({})
      return
    }
    const run = audio.claim('system', audioOwner.id)
    if (!run) {
      respond({})
      return
    }
    const primary = screen.getPrimaryDisplay().id
    void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 0, height: 0 } }).then(sources => {
      const display = matchingScreenSource(sources, primary)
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

  ipcMain.handle('knowledge:instructions', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args)
    return libraryAction(library => library.answerInstructions(), 'Couldn’t read answer instructions.')()
  })

  ipcMain.handle('knowledge:instructions-save', (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [value] = args
    if (typeof value !== 'string' || value.length > MAX_ANSWER_INSTRUCTIONS || value.includes('\0')) {
      return { ok: false, error: { message: 'Answer instructions are too long or contain invalid text.' } }
    }
    return libraryAction(library => library.saveAnswerInstructions(value.trim()), 'Couldn’t save answer instructions.')()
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
        title: 'Upload knowledge documents', properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'Knowledge documents', extensions: KNOWLEDGE_EXTENSIONS }],
      })
      if (selection.canceled || owner.isDestroyed() || presenter.active) return null
      if (selection.filePaths.length > 10) return { imported: 0, errors: ['Choose up to 10 files at a time.'] }
      const result = { imported: 0, errors: [] as string[] }
      for (const path of selection.filePaths) {
        if (owner.isDestroyed() || presenter.active) break
        const title = basename(path).slice(0, LIBRARY_TITLE_LIMIT)
        try {
          const body = await extractKnowledgeDocument(path)
          if (owner.isDestroyed() || presenter.active) break
          const input = validateLibraryInput({ kind: 'document', title, body })
          if (!input) throw new Error('No valid text could be saved.')
          library.save(input)
          result.imported++
        } catch (error) {
          result.errors.push(`${title}: ${error instanceof Error ? error.message : 'Couldn’t import this file.'}`)
        }
      }
      return result
    }, 'Couldn’t upload knowledge documents.')()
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
    if (command === 'assistant' || command === 'settings' || command === 'palette') {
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
    if (result.ok && assistant && !assistant.isDestroyed()) applyAssistantPin(assistant)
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
    if (replyOwner) return { ok: false, error: { message: 'Finish the current reply first.' } }
    const owner = { id: request.id, contentsId: event.sender.id }
    replyOwner = owner
    try {
      const context = request.context ?? { style: 'standard', excerpts: [] }
      const transcript = context.excerpts.find(item => item.kind === 'transcript')
      const question = transcript?.text ?? request.messages.at(-1)?.text ?? ''
      const instructions = localLibrary?.answerInstructions() ?? ''
      const sources = (localLibrary?.knowledgeForQuestion(question, instructions) ?? []).map(item => ({
        id: item.id, kind: 'document' as const, label: item.title, text: item.body,
      }))
      const reply = applySavedKnowledge(request.messages, context, instructions, sources, question || instructions)
      return await providers.reply({ ...request, ...reply }, text => {
        if (!event.sender.isDestroyed()) event.sender.send('provider:delta', { id: request.id, text })
      })
    } catch {
      return { ok: false, error: { message: 'Couldn’t prepare the answer. Try again.' } }
    } finally {
      if (replyOwner === owner) replyOwner = undefined
    }
  })

  ipcMain.handle('provider:stop', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (isRequestId(args[0]) && replyOwner?.id === args[0]) stopReplyOwnedBy(event.sender.id)
  })

  ipcMain.handle('permission:settings', async (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    const permission = args[0]
    if (permission !== 'screen' && permission !== 'microphone' && permission !== 'system-audio') return false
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

  ipcMain.handle('provider:key-page', async (event, ...args: unknown[]) => {
    requireWindow(event, workspace, index, args, 1)
    const [provider] = args
    const url = provider === 'gemini' ? 'https://aistudio.google.com/apikey' :
      provider === 'groq' ? 'https://console.groq.com/keys' : undefined
    if (!url) return false
    try { await shell.openExternal(url); return true } catch { return false }
  })

  ipcMain.handle('screen:sources', async (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const state = screenState(event.sender.id)
    clearScreenshots(event.sender.id)
    const version = state.version
    function unavailable(message: string) {
      const status = process.platform === 'darwin' ? systemPreferences.getMediaAccessStatus('screen') : undefined
      const blocked = status === 'denied' || status === 'restricted'
      return { ok: false, error: { message: blocked ? 'macOS blocked access to screen sources.' : message, permission: blocked ? 'screen' : undefined } }
    }
    try {
      const sources = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false })
      if (version !== state.version) return { ok: false, error: { message: 'Screen selection was cancelled.' } }
      if (!sources.length) return unavailable('No screens or windows are available to capture.')
      return { ok: true, value: state.selection.setSources(sources) }
    } catch {
      return unavailable('Couldn’t list screen sources. Check that the window or display is available.')
    }
  })

  ipcMain.handle('screen:capture', async (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const state = screenStates.get(event.sender.id)
    const [id] = args
    if (typeof id !== 'string' || id.length > 100 || !state?.selection.prepare(id) || !state.selection.take()) {
      return { ok: false, error: { message: 'The screen source expired. Refresh the list and choose a source again.' } }
    }
    const version = state.version
    try {
      const sources = await desktopCapturer.getSources({
        types: [id.startsWith('screen:') ? 'screen' : 'window'],
        thumbnailSize: { width: 1600, height: 1600 },
        fetchWindowIcons: false,
      })
      if (version !== state.version || presenter.active) return { ok: false, error: { message: 'Screen capture was cancelled.' } }
      return screenshotBytes(sources.find(source => source.id === id)?.thumbnail,
        'No image was available for the selected source. Check that it is open and visible.')
    } catch {
      return screenshotUnavailable('Couldn’t capture the selected source. Refresh the list and try again.')
    }
  })

  ipcMain.handle('screen:capture-assistant-display', async (event, ...args: unknown[]): Promise<Result<Uint8Array>> => {
    requireWindow(event, assistant, assistantEntry, args)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const window = assistant!
    if (!window.isVisible() || window.isMinimized()) return { ok: false, error: { message: 'Open Assistant before taking a screenshot.' } }
    const state = screenState(event.sender.id)
    clearScreenshots(event.sender.id)
    const version = state.version
    try {
      const display = screen.getDisplayMatching(window.getBounds())
      const sources = await desktopCapturer.getSources({
        types: ['screen'], thumbnailSize: { width: 1600, height: 1600 }, fetchWindowIcons: false,
      })
      if (version !== state.version || presenter.active) return { ok: false, error: { message: 'Screen capture was cancelled.' } }
      const source = matchingScreenSource(sources, display.id)
      return screenshotBytes(source?.thumbnail, 'Couldn’t capture the display with the Assistant. Check screen access and try again.')
    } catch {
      return screenshotUnavailable('Couldn’t capture the display with the Assistant. Try again.')
    }
  })

  ipcMain.handle('screen:cancel', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    clearScreenshots(event.sender.id)
  })

  ipcMain.handle('audio:capabilities', (event, ...args: unknown[]) => {
    requireChatWindow(event, args)
    return { systemAudio: systemAudioSupported }
  })

  ipcMain.handle('audio:begin', async (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 2)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const [id, source] = args
    if (!isRequestId(id) || (source !== 'microphone' && (source !== 'system' || !systemAudioSupported))) {
      return { ok: false, error: { message: 'This audio source is unavailable.' } }
    }
    if (providers.statuses().groq.key === 'missing') {
      return { ok: false, error: { message: 'Connect a Groq Cloud key in Settings first.' } }
    }
    const contentsId = event.sender.id
    if (!audio.begin(id, source)) return { ok: false, error: { message: 'An audio session is already active.' } }
    audioOwner = { contentsId, id }
    if (source === 'microphone') {
      if (process.platform === 'darwin') {
        const allowed = await systemPreferences.askForMediaAccess('microphone').catch(() => false)
        if (!allowed) {
          endOwnedAudio(contentsId, id)
          return { ok: false, error: { message: 'macOS blocked microphone access.', permission: 'microphone' } }
        }
      }
      if (!audio.claim(source, id)) return { ok: false, error: { message: 'Audio capture was cancelled.' } }
    } else if (useMacAudioPicker) {
      if (!audio.claim(source, id)) return { ok: false, error: { message: 'Audio capture was cancelled.' } }
      setMacAudioPicker(true)
    }
    return { ok: true, value: null }
  })

  ipcMain.handle('audio:transcribe', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 2)
    if (presenter.active) return { ok: false, error: { message: PRESENTER_BLOCKED } }
    const [id, bytes] = args
    if (!isRequestId(id)) throw new Error('Invalid audio session.')
    if (audioOwner?.contentsId !== event.sender.id) return { ok: false, error: { message: 'Audio session is inactive.' } }
    return audio.submit(id, bytes, (data, signal) => providers.transcribe(data, signal))
  })

  ipcMain.handle('audio:end', (event, ...args: unknown[]) => {
    requireChatWindow(event, args, 1)
    if (isRequestId(args[0])) endOwnedAudio(event.sender.id, args[0])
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
