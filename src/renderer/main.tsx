import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { DesktopBridge } from '../shared'
import { Companion } from './companion'

declare global {
  interface Window { haloDesktop?: DesktopBridge }
}

const root = document.getElementById('root')
if (!root) throw new Error('Missing renderer root.')

createRoot(root).render(
  <StrictMode>
    <Companion assistantWindow={location.hash === '#assistant'} desktop={window.haloDesktop} />
  </StrictMode>,
)
