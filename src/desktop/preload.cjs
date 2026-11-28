const { contextBridge, ipcRenderer } = require('electron')

let workspaceListener
let pendingWorkspaceCommand
ipcRenderer.on('workspace:command', (_event, command) => {
  if (workspaceListener) workspaceListener(command)
  else pendingWorkspaceCommand = command
})

contextBridge.exposeInMainWorld('haloDesktop', Object.freeze({
  platform: process.platform,
  listLibrary: (group, query, kind) => ipcRenderer.invoke('library:list', group, query, kind),
  getLibrary: (id) => ipcRenderer.invoke('library:get', id),
  saveLibrary: (input, id) => ipcRenderer.invoke('library:save', input, id),
  getAnswerInstructions: () => ipcRenderer.invoke('knowledge:instructions'),
  setAnswerInstructions: (value) => ipcRenderer.invoke('knowledge:instructions-save', value),
  importLibrary: () => ipcRenderer.invoke('library:import'),
  exportLibraryGroup: (group) => ipcRenderer.invoke('library:export-group', group),
  exportLibrary: (id) => ipcRenderer.invoke('library:export', id),
  deleteLibrary: (id) => ipcRenderer.invoke('library:delete', id),
  clearLibrary: (group) => ipcRenderer.invoke('library:clear', group),
  openPermissionSettings: (permission) => ipcRenderer.invoke('permission:settings', permission),
  openApiKeyPage: (provider) => ipcRenderer.invoke('provider:key-page', provider),
  openAssistant: () => ipcRenderer.invoke('assistant:open'),
  closeAssistant: () => ipcRenderer.invoke('assistant:close'),
  resizeAssistant: (expanded) => ipcRenderer.invoke('assistant:resize', expanded),
  focusWorkspace: (command) => ipcRenderer.invoke('workspace:focus', command),
  onWorkspaceCommand: (listener) => {
    workspaceListener = listener
    if (pendingWorkspaceCommand) {
      listener(pendingWorkspaceCommand)
      pendingWorkspaceCommand = undefined
    }
    return () => { if (workspaceListener === listener) workspaceListener = undefined }
  },
  desktopPreferences: () => ipcRenderer.invoke('desktop:preferences'),
  setDesktopShortcut: (action, value) => ipcRenderer.invoke('desktop:shortcut', action, value),
  setAssistantAlwaysOnTop: (value) => ipcRenderer.invoke('assistant:always-on-top', value),
  presenterMode: () => ipcRenderer.invoke('presenter:state'),
  setPresenterMode: (active) => ipcRenderer.invoke('presenter:set', active),
  minimizePresenterWindow: () => ipcRenderer.invoke('presenter:minimize'),
  stealthMode: () => ipcRenderer.invoke('stealth:state'),
  setStealthMode: (enabled) => ipcRenderer.invoke('stealth:set', enabled),
  onStealthMode: (listener) => {
    const receive = (_event, state) => listener(state)
    ipcRenderer.on('stealth:changed', receive)
    return () => ipcRenderer.removeListener('stealth:changed', receive)
  },
  verifiedModels: () => ipcRenderer.invoke('provider:catalog'),
  providerStatuses: () => ipcRenderer.invoke('provider:status'),
  connectProvider: (provider, key) => ipcRenderer.invoke('provider:connect', provider, key),
  listProviderModels: (provider) => ipcRenderer.invoke('provider:models', provider),
  disconnectProvider: (provider) => ipcRenderer.invoke('provider:disconnect', provider),
  streamReply: (request) => ipcRenderer.invoke('provider:reply', request),
  stopReply: (id) => ipcRenderer.invoke('provider:stop', id),
  audioCapabilities: () => ipcRenderer.invoke('audio:capabilities'),
  beginAudio: (id, source) => ipcRenderer.invoke('audio:begin', id, source),
  transcribeAudio: (id, bytes) => ipcRenderer.invoke('audio:transcribe', id, bytes),
  onCaptureCancelled: (listener) => {
    const receive = () => listener()
    ipcRenderer.on('capture:cancel', receive)
    return () => ipcRenderer.removeListener('capture:cancel', receive)
  },
  endAudio: (id) => ipcRenderer.invoke('audio:end', id),
  screenshotSources: () => ipcRenderer.invoke('screen:sources'),
  captureScreenshot: (sourceId) => ipcRenderer.invoke('screen:capture', sourceId),
  captureAssistantDisplay: () => ipcRenderer.invoke('screen:capture-assistant-display'),
  cancelScreenshot: () => ipcRenderer.invoke('screen:cancel'),
  onReplyUpdate: (listener) => {
    const receive = (_event, update) => listener(update)
    ipcRenderer.on('provider:delta', receive)
    return () => ipcRenderer.removeListener('provider:delta', receive)
  },
}))
