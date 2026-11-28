import type { CapturePermission, DesktopBridge } from '../shared'

export function permissionSteps(platform: string | undefined, permission: CapturePermission) {
  if (platform === 'darwin') {
    if (permission === 'system-audio') return 'Under System Audio Recording Only, enable Halo. If you launched from a terminal or IDE, open the packaged Halo app and try again.'
    return permission === 'screen'
      ? 'Under Screen & System Audio Recording, enable Halo (Electron in a development run). Quit and reopen Halo.'
      : 'Under Microphone, enable Halo (Electron in a development run), then return and try again.'
  }
  if (platform === 'win32') {
    return permission !== 'microphone'
      ? 'In Windows 11, use Privacy & security. In Windows 10, use Privacy. If Screenshots and apps is listed, check its capture settings, then retry.'
      : 'Enable Microphone access and Let desktop apps access your microphone. Return to Halo and try again.'
  }
  return 'Check your desktop’s capture permissions, then try again.'
}

export async function openCapturePermission(desktop: DesktopBridge | undefined, permission: CapturePermission) {
  const opened = await desktop?.openPermissionSettings(permission).catch(() => false)
  const steps = permissionSteps(desktop?.platform, permission)
  if (opened) return steps
  if (desktop?.platform === 'darwin') return 'Open Apple menu → System Settings → Privacy & Security. ' + steps
  if (desktop?.platform === 'win32') return 'Open Start → Settings. ' + steps
  return steps
}
