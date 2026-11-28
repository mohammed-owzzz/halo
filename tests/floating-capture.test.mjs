import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

async function checkFloatingCapture(platform) {
  const path = await mkdtemp(join(tmpdir(), 'halo-floating-test-'))
  const credentials = join(path, 'provider-credentials')
  await mkdir(credentials)
  await writeFile(join(credentials, 'groq.key'), 'test fixture')
  const handlers = new Map()
  const windows = []
  let permission
  let display
  let useSystemPicker
  let resolveSources
  const jpeg = Uint8Array.of(255, 216, 255, 217)
  const source = { id: 'window:1', name: 'Test question', thumbnail: { isEmpty: () => false, toJPEG: () => jpeg } }
  const targetDisplay = { ...source, id: 'screen:2:0', display_id: '20' }
  const otherDisplay = { id: 'screen:1:0', display_id: '10' }
  const bounds = { x: 900, y: 50, width: 414, height: 540 }
  const app = Object.assign(new EventEmitter(), {
    setName() {}, whenReady: async () => {}, getPath: () => path,
  })
  class BrowserWindow extends EventEmitter {
    static getAllWindows() { return windows }
    constructor() {
      super()
      const id = windows.length + 1
      this.webContents = Object.assign(new EventEmitter(), {
        id, isDestroyed: () => false, send() {}, setWindowOpenHandler() {},
        getURL: () => this.url, mainFrame: { frameTreeNodeId: id },
      })
      windows.push(this)
    }
    isDestroyed() { return false }
    isVisible() { return true }
    isMinimized() { return false }
    isAlwaysOnTop() { return this.pinned ?? false }
    setAlwaysOnTop(value) { this.pinned = value }
    isVisibleOnAllWorkspaces() { return this.onAllWorkspaces ?? false }
    setVisibleOnAllWorkspaces(value, options) { this.onAllWorkspaces = value; this.fullscreen = options.visibleOnFullScreen }
    getBounds() { return bounds }
    loadURL(url) { this.url = url; return Promise.resolve() }
  }
  globalThis.haloFloatingElectron = {
    app, BrowserWindow, dialog: {}, screen: {
      getPrimaryDisplay: () => ({ id: 20 }),
      getDisplayMatching: rect => { assert.deepEqual(rect, bounds); return { id: 20 } },
    }, shell: {}, safeStorage: { isEncryptionAvailable: () => true, getSelectedStorageBackend: () => 'test', decryptString: () => 'test fixture' },
    desktopCapturer: { getSources: options => resolveSources ? new Promise(resolveSources) : Promise.resolve(options.types.join() === 'screen' ? [otherDisplay, targetDisplay] : [source]) },
    systemPreferences: { getMediaAccessStatus: () => 'granted', askForMediaAccess: async () => true },
    globalShortcut: { register: () => true, isRegistered: () => true, unregisterAll() {} },
    ipcMain: { handle: (channel, handler) => handlers.set(channel, handler) },
    session: { defaultSession: {
      setPermissionCheckHandler() {},
      setPermissionRequestHandler(fn) { permission = fn },
      setDisplayMediaRequestHandler(fn, options) { display = fn; useSystemPicker = options?.useSystemPicker ?? false },
    } },
  }
  const names = Object.keys(globalThis.haloFloatingElectron).join(',')
  const hook = registerHooks({
    resolve(specifier, context, next) {
      if (specifier !== 'electron') return next(specifier, context)
      const contents = `export const { ${names} } = globalThis.haloFloatingElectron; void '${platform}'`
      return { url: 'data:text/javascript,' + encodeURIComponent(contents), shortCircuit: true }
    },
  })
  const frame = window => ({ url: window.url, parent: null, frameTreeNodeId: window.webContents.mainFrame.frameTreeNodeId })
  const call = (channel, window, ...args) => handlers.get(channel)({ sender: window.webContents, senderFrame: frame(window) }, ...args)
  const capture = (window, options) => new Promise(resolve => {
    display({ frame: frame(window), userGesture: true, videoRequested: true, ...options }, resolve)
  })
  const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
  const originalVersion = Object.getOwnPropertyDescriptor(process, 'getSystemVersion')
  Object.defineProperty(process, 'platform', { value: platform, configurable: true })
  Object.defineProperty(process, 'getSystemVersion', { value: () => platform === 'darwin' ? '15.2' : '10.0.19045', configurable: true })
  try {
    await import(`../dist/desktop/main.js?platform=${platform}`)
    const [workspace] = windows
    await call('assistant:open', workspace)
    const assistant = windows[1]
    assert.equal(assistant.isAlwaysOnTop(), true)
    if (process.platform === 'darwin') assert.equal(assistant.fullscreen, true)
    assert.equal((await call('assistant:always-on-top', assistant, false)).ok, true)
    assert.equal(assistant.isAlwaysOnTop(), false)
    if (process.platform === 'darwin') assert.equal(assistant.fullscreen, false)
    assert.equal((await call('assistant:always-on-top', assistant, true)).ok, true)
    await assert.rejects(call('screen:capture-assistant-display', workspace), /denied/i)
    assert.deepEqual(await call('screen:capture-assistant-display', assistant), { ok: true, value: jpeg })
    assert.equal((await call('screen:sources', assistant)).ok, true)
    assert.equal((await call('screen:capture', workspace, source.id)).ok, false)
    permission(assistant.webContents, 'display-capture', allowed => assert.equal(allowed, false), {
      isMainFrame: true, requestingUrl: workspace.url,
    })
    assert.deepEqual(await capture(workspace), {})
    assert.deepEqual(await capture(assistant), {})
    assert.deepEqual(await call('screen:capture', assistant, source.id), { ok: true, value: jpeg })
    assert.equal((await call('screen:capture', assistant, source.id)).ok, false)
    assert.equal((await call('screen:sources', workspace)).ok, true)
    assert.deepEqual(await call('screen:capture', workspace, source.id), { ok: true, value: jpeg })

    assert.equal((await call('screen:sources', assistant)).ok, true)
    let finishCapture
    resolveSources = resolve => { finishCapture = resolve }
    const captureInFlight = call('screen:capture', assistant, source.id)
    assistant.emit('hide')
    finishCapture([source])
    assert.equal((await captureInFlight).ok, false)
    assert.equal((await call('screen:capture', assistant, source.id)).ok, false)
    const displayInFlight = call('screen:capture-assistant-display', assistant)
    assistant.emit('minimize')
    finishCapture([targetDisplay])
    assert.equal((await displayInFlight).ok, false)

    const id = 'a0000000-0000-0000-0000-000000000000'
    assert.equal((await call('audio:begin', assistant, id, 'microphone')).ok, true)
    const requestMicrophone = (window, expected) => permission(window.webContents, 'media', allowed => assert.equal(allowed, expected), {
      isMainFrame: true, requestingUrl: workspace.url, mediaTypes: ['audio'],
    })
    requestMicrophone(workspace, false)
    call('audio:end', workspace, id)
    requestMicrophone(assistant, true)
    assistant.emit('minimize')
    requestMicrophone(assistant, false)

    resolveSources = undefined
    assert.deepEqual(await call('audio:capabilities', assistant), { systemAudio: true })
    assert.equal((await call('audio:begin', assistant, id, 'system')).ok, true)
    assert.deepEqual(await capture(workspace, { audioRequested: true }), {})
    assert.deepEqual(await capture(assistant, { audioRequested: true, userGesture: false }), {})
    if (platform === 'darwin') {
      assert.equal(useSystemPicker, true)
      assert.deepEqual(await capture(assistant, { audioRequested: true }), {})
      call('audio:end', workspace, id)
      assert.equal(useSystemPicker, true)
      assistant.emit('hide')
      assert.equal(useSystemPicker, false)
    } else {
      assert.equal(useSystemPicker, false)
      assert.deepEqual(await capture(assistant, { audioRequested: true }), { video: targetDisplay, audio: 'loopback' })
      assert.deepEqual(await capture(assistant, { audioRequested: true }), {})
    }
  } finally {
    app.emit('will-quit')
    hook.deregister()
    delete globalThis.haloFloatingElectron
    Object.defineProperty(process, 'platform', originalPlatform)
    if (originalVersion) Object.defineProperty(process, 'getSystemVersion', originalVersion)
    else delete process.getSystemVersion
    await rm(path, { recursive: true, force: true })
  }
}

for (const platform of ['darwin', 'win32']) {
  test(`${platform}: capture grants belong to their renderer and clear on hide or minimize`, () => checkFloatingCapture(platform))
}
