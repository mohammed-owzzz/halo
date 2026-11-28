import type { CapturePermission } from '../shared.js'

export function permissionSettingsUrls(platform: string, permission: CapturePermission): string[] {
  if (platform === 'darwin') {
    const pane = permission === 'screen' ? 'Privacy_ScreenCapture' : 'Privacy_Microphone'
    return [
      `x-apple.systempreferences:com.apple.settings.PrivacySecurity.extension?${pane}`,
      `x-apple.systempreferences:com.apple.preference.security?${pane}`,
    ]
  }
  if (platform === 'win32') {
    return [permission === 'microphone' ? 'ms-settings:privacy-microphone' : 'ms-settings:privacy']
  }
  return []
}
