import assert from 'node:assert/strict'
import { test } from 'node:test'
import { StealthController } from '../dist/desktop/stealth-controller.js'

function captureWindow() {
  return {
    writes: [], protected: false, fail: false,
    isDestroyed: () => false,
    isContentProtected() { return this.protected },
    setContentProtection(value) {
      this.writes.push(value)
      if (!this.fail) this.protected = value
    },
  }
}

test('Stealth Mode applies to new and existing windows and skips redundant native writes', () => {
  const main = captureWindow()
  const windows = [main]
  const stealth = new StealthController('win32', '10.0.19041', () => windows)
  assert.deepEqual(stealth.probe(), { enabled: false, capability: 'exclusion', applied: true })
  stealth.set(true)
  stealth.set(true)
  const overlay = captureWindow()
  windows.push(overlay)
  assert.equal(stealth.probe().applied, false)
  stealth.reassert(overlay)
  assert.equal(stealth.probe().applied, true)
  stealth.set(false)
  assert.deepEqual(main.writes, [true, false])
  assert.deepEqual(overlay.writes, [true, false])
})

test('Stealth Mode exposes platform limits, reports unsuccessful changes and retries', () => {
  const window = captureWindow()
  assert.equal(new StealthController('win32', '10.0.18363', () => [window]).capability, 'masking')
  const linux = new StealthController('linux', '6.1.0', () => [window])
  assert.deepEqual(linux.set(true), { enabled: false, capability: 'unsupported', applied: true })
  assert.deepEqual(window.writes, [])
  const mac = new StealthController('darwin', '24.0.0', () => [window])
  window.fail = true
  assert.deepEqual(mac.set(true), { enabled: true, capability: 'partial', applied: false })
  window.fail = false
  assert.equal(mac.set(true).applied, true)
  window.fail = true
  assert.equal(mac.set(false).applied, false)
  window.fail = false
  assert.equal(mac.set(false).applied, true)
})
