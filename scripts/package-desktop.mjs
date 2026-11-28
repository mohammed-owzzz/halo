import { cpSync, copyFileSync, createReadStream, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { basename, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'

const require = createRequire(import.meta.url)
const root = fileURLToPath(new URL('..', import.meta.url))
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8'))
const bundledRendererPackages = ['react', 'react-dom', 'scheduler', 'lucide-react']
const platform = process.platform
if (platform !== 'darwin' && platform !== 'win32') throw new Error('Run this packaging command on macOS or Windows.')

const runtime = require('electron')
const output = join(root, 'releases')
const stage = mkdtempSync(join(tmpdir(), 'halo-package-'))
const filename = `Halo-${platform === 'darwin' ? 'macOS' : 'Windows'}-${process.arch}.zip`
const stagedZip = join(stage, filename)
const installer = process.argv.includes('--installer')
const files = [stagedZip]

function command(executable, args) {
  execFileSync(executable, args, { stdio: 'inherit' })
}

function addApplication(resources) {
  const application = join(resources, 'app')
  mkdirSync(application, { recursive: true })
  cpSync(join(root, 'dist'), join(application, 'dist'), { recursive: true })
  writeFileSync(join(application, 'package.json'), JSON.stringify({
    name: manifest.name,
    productName: 'Halo',
    version: manifest.version,
    type: 'module',
    main: manifest.main,
  }, null, 2) + '\n')

  for (const [path, dependency] of Object.entries(lock.packages)) {
    if (!path.startsWith('node_modules/') || dependency.dev || bundledRendererPackages.some(name => path === `node_modules/${name}`)) continue
    const source = join(root, path)
    if (dependency.optional && !existsSync(source)) continue
    cpSync(source, join(application, path), { recursive: true, filter: file => basename(file) !== 'node_modules' })
  }

  const licenses = join(resources, 'Third-Party Notices')
  mkdirSync(licenses)
  for (const name of bundledRendererPackages) {
    copyFileSync(join(root, 'node_modules', name, 'LICENSE'), join(licenses, `${name}.txt`))
  }
  for (const name of ['LICENSE', 'LICENSES.chromium.html']) {
    copyFileSync(join(root, 'node_modules', 'electron', 'dist', name), join(licenses, `Electron-${name}`))
  }
}

function packageMac() {
  const app = join(stage, 'Halo.app')
  const contents = join(app, 'Contents')
  const resources = join(contents, 'Resources')
  command('/usr/bin/ditto', [join(dirname(runtime), '..', '..'), app])
  addApplication(resources)

  function iconChunk(type, data) {
    const header = Buffer.alloc(8)
    header.write(type, 0, 'ascii')
    header.writeUInt32BE(data.length + header.length, 4)
    return Buffer.concat([header, data])
  }
  const icons = [[16, 'icp4'], [32, 'icp5'], [64, 'icp6'], [128, 'ic07'], [256, 'ic08'], [512, 'ic09'], [1024, 'ic10']]
  const chunks = icons.map(([size, type]) => {
    const target = join(stage, `icon-${size}.png`)
    command('/usr/bin/sips', ['-z', String(size), String(size), join(root, 'public', 'halo-icon.png'), '--out', target])
    return iconChunk(type, readFileSync(target))
  })
  writeFileSync(join(resources, 'Halo.icns'), iconChunk('icns', Buffer.concat(chunks)))

  const plist = join(contents, 'Info.plist')
  for (const [key, value] of Object.entries({
    CFBundleIdentifier: 'com.owzify.halo',
    CFBundleName: 'Halo',
    CFBundleDisplayName: 'Halo',
    CFBundleIconFile: 'Halo.icns',
    CFBundleShortVersionString: manifest.version,
    NSMicrophoneUsageDescription: 'Halo uses the microphone only when you start recording audio in Assistant.',
    NSAudioCaptureUsageDescription: 'Halo records system audio when you select System audio and start recording in Assistant.',
  })) {
    command('/usr/bin/plutil', ['-replace', key, '-string', value, plist])
  }
  command('/usr/bin/codesign', ['--force', '--deep', '--sign', '-', '--preserve-metadata=entitlements,flags', app])
  command('/usr/bin/codesign', ['--verify', '--deep', '--strict', app])
  command('/usr/bin/ditto', ['-c', '-k', '--keepParent', app, stagedZip])
  command('/usr/bin/unzip', ['-tq', stagedZip])
  if (installer) {
    const image = join(stage, `Halo-macOS-${process.arch}.dmg`)
    const imageRoot = join(stage, 'disk-image')
    mkdirSync(imageRoot)
    renameSync(app, join(imageRoot, 'Halo.app'))
    symlinkSync('/Applications', join(imageRoot, 'Applications'))
    command('/usr/bin/hdiutil', ['create', '-volname', 'Halo', '-srcfolder', imageRoot, '-format', 'UDZO', image])
    command('/usr/bin/hdiutil', ['verify', image])
    files.push(image)
  }
}

function packageWindows() {
  const folder = join(stage, 'Halo')
  cpSync(dirname(runtime), folder, { recursive: true })
  renameSync(join(folder, 'electron.exe'), join(folder, 'Halo.exe'))
  addApplication(join(folder, 'resources'))
  command('tar.exe', ['-a', '-c', '-f', stagedZip, '-C', stage, 'Halo'])
  if (installer) {
    if (process.arch !== 'x64') throw new Error('The Windows installer currently supports x64 only.')
    const compiler = process.env.HALO_ISCC || join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Inno Setup 6', 'ISCC.exe')
    command(compiler, [`/DHaloVersion=${manifest.version}`, `/DHaloSource=${folder}`, `/O${stage}`, join(root, 'scripts', 'halo.iss')])
    files.push(join(stage, 'Halo-Windows-x64-Setup.exe'))
  }
}

try {
  if (platform === 'darwin') packageMac()
  else packageWindows()
  mkdirSync(output, { recursive: true })
  for (const file of files) {
    const name = basename(file)
    const hash = createHash('sha256')
    for await (const chunk of createReadStream(file)) hash.update(chunk)
    const target = join(output, name)
    copyFileSync(file, target)
    writeFileSync(`${target}.sha256`, `${hash.digest('hex')}  ${name}\n`)
    console.log(`Created ${target}`)
  }
} finally {
  rmSync(stage, { recursive: true, force: true })
}
