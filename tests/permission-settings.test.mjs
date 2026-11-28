import assert from 'node:assert/strict'
import { test } from 'node:test'
import { permissionSettingsUrls } from '../dist/desktop/permission-settings.js'

test('macOS uses the specific microphone and screen privacy panes', () => {
  assert.ok(permissionSettingsUrls('darwin', 'microphone').every(url => url.endsWith('?Privacy_Microphone')))
  assert.ok(permissionSettingsUrls('darwin', 'screen').every(url => url.endsWith('?Privacy_ScreenCapture')))
  assert.deepEqual(permissionSettingsUrls('darwin', 'system-audio'), permissionSettingsUrls('darwin', 'screen'))
})

test('Windows uses its microphone page and general privacy settings for screenshots', () => {
  assert.deepEqual(permissionSettingsUrls('win32', 'microphone'), ['ms-settings:privacy-microphone'])
  assert.deepEqual(permissionSettingsUrls('win32', 'screen'), ['ms-settings:privacy'])
  assert.deepEqual(permissionSettingsUrls('linux', 'screen'), [])
})
