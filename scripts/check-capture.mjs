import { app, BrowserWindow, desktopCapturer, screen, systemPreferences } from 'electron'
import { release } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { StealthController } from '../dist/desktop/stealth-controller.js'

const deadline = setTimeout(() => {
  console.error('Timed out waiting for a screen capture.')
  app.exit(1)
}, 15000)

async function checkCapture() {
  let overlay
  const stealth = new StealthController(process.platform, release(), () => overlay ? [overlay] : [])
  if (stealth.capability === 'unsupported' || stealth.capability === 'masking') {
    console.log('Skipped: this check requires Windows 10 build 19041 or newer, or macOS.')
    return
  }
  if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
    throw new Error('Grant screen recording access in macOS System Settings to run this check.')
  }

  const display = screen.getPrimaryDisplay()
  const { x, y, width, height } = display.bounds
  const at = { x: Math.floor(x + width / 2), y: Math.floor(y + height / 2) }

  async function showSwatch(color, size, overlay = false) {
    const win = new BrowserWindow({ x: at.x - size / 2, y: at.y - size / 2, width: size, height: size,
      frame: false, show: false, alwaysOnTop: overlay, backgroundColor: color })
    await win.loadURL(`data:text/html,<body style="background:${encodeURIComponent(color)}">`)
    win.show()
    return win
  }

  async function sample() {
    const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } })
    const image = sources.find(source => source.display_id === String(display.id))?.thumbnail
    if (!image || image.isEmpty()) throw new Error('The primary display returned no capture.')
    const size = image.getSize()
    const offset = (Math.floor((at.y - y) * size.height / height) * size.width +
      Math.floor((at.x - x) * size.width / width)) * 4
    return image.toBitmap().subarray(offset, offset + 4)
  }

  async function waitFor(expected) {
    for (let attempt = 0; attempt < 6; attempt++) {
      await delay(200)
      if ((await sample()).equals(expected)) return true
    }
    return false
  }

  await showSwatch('#ff0000', 320)
  const red = Buffer.from([0, 0, 255, 255])
  const green = Buffer.from([0, 255, 0, 255])
  if (!await waitFor(red)) throw new Error('Could not establish the red background control.')
  overlay = await showSwatch('#00ff00', 180, true)
  if (!await waitFor(green)) throw new Error('Could not establish the visible green overlay control.')

  // Keep the red comparison window visible to the capture backend.
  if (!stealth.set(true).applied) throw new Error('Electron could not apply protection to the overlay.')
  if (!await waitFor(red)) throw new Error('This desktop capture path did not exclude the protected overlay.')
  console.log('Passed: Electron desktop capture omitted the protected swatch on this display.')
}

app.whenReady().then(checkCapture).then(() => {
  clearTimeout(deadline)
  app.exit(0)
}, error => {
  clearTimeout(deadline)
  console.error(error.message)
  app.exit(1)
})
