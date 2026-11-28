import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import {
  ArrowRight, ArrowUpRight, AudioLines, ChevronDown, ChevronRight,
  BookOpen, CircleHelp, Clock3, House, Layers3, MessageSquare, PanelTop, ScanLine, Settings, Timer, X, Search, MonitorUp,
} from 'lucide-react'
import { APP_NAME } from '../shared'
import type { DesktopBridge } from '../shared'
import { Button, Dialog, IconButton, Select, Toggle } from './components'
import { ProductPages, productSections, sessionModes as modes } from './product-pages'
import { useProviderConnection } from './provider-controls'
import { FloatingAssistant } from './floating-assistant'
import { CommandPalette } from './command-palette'

const sections = { workspace: 'Home', ...productSections, components: 'Components' } as const

const navigation = [
  { page: 'workspace', icon: House },
  { page: 'assistant', icon: MessageSquare },
  { page: 'sessions', icon: Timer },
  { page: 'history', icon: Clock3 },
  { page: 'knowledge', icon: BookOpen },
  { page: 'settings', icon: Settings },
] as const

type Page = keyof typeof sections

function HaloMark({ size }: { size: number }) {
  return <img className="halo-mark" src="./halo-icon.png" width={size} height={size} alt="" />
}

export function Companion({ assistantWindow, desktop }: { assistantWindow: boolean; desktop?: DesktopBridge }) {
  const connection = useProviderConnection(desktop)
  const [palette, setPalette] = useState(false)
  const [page, setPage] = useState<Page>('workspace')
  const [dialog, setDialog] = useState<'assistant' | 'error' | 'about' | 'presenter' | null>(null)
  const [opening, setOpening] = useState(false)
  const [presenting, setPresenting] = useState(false)
  const [presenterBusy, setPresenterBusy] = useState(false)
  const [presenterNotice, setPresenterNotice] = useState('')
  const openingLock = useRef(false)
  const main = useRef<HTMLElement>(null)
  const previousPage = useRef(page)
  const presenterHeading = useRef<HTMLHeadingElement>(null)
  const launcher = useRef<HTMLDivElement>(null)

  function navigate(next: Page) {
    setPage(next)
  }

  useLayoutEffect(() => {
    if (previousPage.current === page) return
    previousPage.current = page
    main.current?.focus({ preventScroll: true })
  }, [page])

  async function openAssistant() {
    if (openingLock.current) return
    if (!desktop) {
      setDialog('assistant')
      return
    }
    openingLock.current = true
    setOpening(true)
    try {
      await desktop.openAssistant()
    } catch {
      setDialog('error')
    } finally {
      openingLock.current = false
      setOpening(false)
    }
  }

  async function changePresenter(active: boolean) {
    if (!desktop || presenterBusy) return
    setPresenterBusy(true)
    setPresenterNotice('')
    try {
      setPresenting(await desktop.setPresenterMode(active))
      setDialog(null)
      setPalette(false)
    } catch {
      setPresenterNotice('Couldn’t change Presenter Mode. Try again.')
    } finally {
      setPresenterBusy(false)
    }
  }

  useEffect(() => {
    if (assistantWindow || !desktop) return
    let current = true
    void desktop.presenterMode().then(value => {
      if (current) setPresenting(value)
    }).catch(() => undefined)
    return () => { current = false }
  }, [assistantWindow, desktop])

  useEffect(() => {
    if (presenting) presenterHeading.current?.focus({ preventScroll: true })
  }, [presenting])

  useEffect(() => {
    if (assistantWindow || presenting) return
    const unsubscribe = desktop?.onWorkspaceCommand(command => {
      if (command === 'palette') setPalette(true)
      else setPage(command)
    })
    function key(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPalette(true)
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      unsubscribe?.()
      window.removeEventListener('keydown', key)
    }
  }, [assistantWindow, desktop, presenting])

  if (assistantWindow && desktop) return <FloatingAssistant desktop={desktop} connection={connection} />
  if (assistantWindow) return <AssistantControls />

  if (presenting) return (
    <main className="presenter-page">
      <section className="showcase-panel preview-stack">
        <HaloMark size={40} />
        <h1 ref={presenterHeading} tabIndex={-1}>Presenter Mode is active</h1>
        <p>Halo has stopped its capture and paused the assistant. Minimize Halo, then choose the window you want to share in your meeting app.</p>
        <div className="button-row">
          <Button variant="primary" disabled={presenterBusy} onClick={() => void desktop?.minimizePresenterWindow().catch(() => setPresenterNotice('Couldn’t minimize Halo. Use the title bar to minimize it.'))}>Minimize Halo</Button>
          <Button disabled={presenterBusy} onClick={() => void changePresenter(false)}>End Presenter Mode</Button>
        </div>
        <p className="provider-feedback" role="status">{presenterNotice}</p>
      </section>
    </main>
  )

  return (
    <div className="app">
      <a href="#main" className="skip" onClick={event => {
        event.preventDefault()
        main.current?.focus()
      }}>Skip to content</a>
      <aside className="rail">
        <div className="product"><HaloMark size={19} /><span>{APP_NAME}</span></div>
        <nav aria-label="Main navigation">
          {navigation.map(({ page: target, icon: Icon }) => (
            <Button key={target} className="nav-button" variant="ghost" aria-current={page === target ? 'page' : undefined} onClick={() => navigate(target)}>
              <Icon size={17} aria-hidden="true" />{sections[target]}
            </Button>
          ))}
        </nav>
        <Button className="nav-button about-button" variant="ghost" onClick={() => setDialog('about')}><CircleHelp size={17} aria-hidden="true" />About</Button>
      </aside>
      <div className="body">
        <header className="topbar">
          <div className="breadcrumb"><span>Desktop</span><ChevronRight size={14} aria-hidden="true" /><span>{sections[page]}</span></div>
          <div ref={launcher} className="toolbar button-row">
            <IconButton label="Presenter Mode" disabled={!desktop} onClick={() => setDialog('presenter')}><MonitorUp size={17} aria-hidden="true" /></IconButton>
            <IconButton label="Command palette" onClick={() => setPalette(true)}><Search size={17} aria-hidden="true" /></IconButton>
            <Button onClick={openAssistant} aria-busy={opening} aria-disabled={opening}><PanelTop size={16} aria-hidden="true" /><span>Floating assistant</span></Button>
          </div>
        </header>
        <main id="main" ref={main} tabIndex={-1} className="main">
          {page === 'workspace' ? <Workspace onOpen={openAssistant} opening={opening} onNavigate={navigate} providerConnected={Object.values(connection.statuses).some(status => status.key !== 'missing')} /> : page === 'components' ? <Showcase /> : null}
          <ProductPages page={page === 'workspace' || page === 'components' ? null : page} onNavigate={navigate} connection={connection} desktop={desktop} />
        </main>
      </div>
      <CommandPalette open={palette} close={() => setPalette(false)} actions={[
        ...navigation.map(({ page: target }) => ({ id: target, label: `Open ${sections[target]}`, run: () => navigate(target) })),
        ...(desktop ? [{ id: 'presenter', label: 'Start Presenter Mode', run: () => setDialog('presenter') }] : []),
        { id: 'floating', label: 'Open floating assistant', run: () => void openAssistant() },
        ...(!connection.attempt?.pending && !connection.busy ? [{ id: 'new', label: 'Start new conversation', run: () => { connection.resetConversation(); navigate('assistant') } }] : []),
      ]} />
      <Dialog open={dialog === 'presenter'} title="Start Presenter Mode?" description="This stops audio capture and active replies, closes capture controls, and hides the floating assistant. The transcript in Sessions is cleared." onClose={() => { if (!presenterBusy) setDialog(null) }}
        footer={<><Button disabled={presenterBusy} onClick={() => setDialog(null)}>Cancel</Button><Button variant="primary" disabled={presenterBusy} onClick={() => void changePresenter(true)}>Start Presenter Mode</Button></>}>
        <p className="provider-feedback" role="status">{presenterNotice}</p>
      </Dialog>
      <Dialog open={dialog === 'about'} title={APP_NAME} description="The desktop foundation includes the workspace, shared controls and the compact assistant preview." onClose={() => setDialog(null)}>
        <Button variant="primary" onClick={() => setDialog(null)}>Done</Button>
      </Dialog>
      <Dialog open={dialog === 'assistant'} title="Assistant preview" description="Choose a preview mode and check capture status." onClose={() => setDialog(null)} footer={<Button variant="primary" onClick={() => setDialog(null)}>Done</Button>}>
        <AssistantControls />
      </Dialog>
      <Dialog open={dialog === 'error'} error title="Couldn’t open the assistant" description="Try opening the preview again." onClose={() => setDialog(null)}>
        <Button onClick={() => setDialog(null)}>Close</Button>
        <Button variant="primary" onClick={() => {
          setDialog(null)
          launcher.current?.querySelector('button')?.focus({ preventScroll: true })
          void openAssistant()
        }}>Try again</Button>
      </Dialog>
    </div>
  )
}

function Workspace({ onOpen, opening, onNavigate, providerConnected }: { onOpen(): void; opening: boolean; onNavigate(page: Page): void; providerConnected: boolean }) {
  return (
    <div className="page">
      <div className="lead">
        <h1>Home</h1>
        <p>Start a session, open the assistant, or check what’s ready to use.</p>
      </div>
      <section className="hero-panel" aria-labelledby="assistant-heading">
        <div className="hero-copy">
          <div className="symbol"><HaloMark size={24} /></div>
          <h2 id="assistant-heading">Compact assistant</h2>
          <p>Choose a session mode and check capture status.</p>
          <div className="button-row"><Button variant="primary" onClick={() => onNavigate('sessions')}>Start session</Button><Button onClick={onOpen} aria-busy={opening} aria-disabled={opening}>Open assistant<ArrowUpRight size={17} aria-hidden="true" /></Button></div>
        </div>
        <div className="hero-view" aria-hidden="true">
          <div className="hero-frame">
            <div className="hero-frame-title"><HaloMark size={16} /><span>Assistant</span><X size={15} /></div>
            <div className="hero-frame-content">
              <div><span className="status-dot" />Capture inactive</div>
              <div className="hero-frame-prompt">General assistant<ChevronDown size={16} /></div>
            </div>
          </div>
        </div>
      </section>
      <section className="desk-grid" aria-label="Workspace tools">
        <button className="card-link" type="button" onClick={() => onNavigate('components')}>
          <Layers3 size={20} aria-hidden="true" />
          <span className="card-copy"><span className="card-title">Component library</span><span className="card-description">Inspect controls and interaction states.</span></span>
          <ArrowRight className="card-arrow" size={17} aria-hidden="true" />
        </button>
        <div className="card-status">
          <ScanLine size={20} aria-hidden="true" />
          <div><h2>Capture</h2><p>Microphone and screen capture are inactive.</p></div>
        </div>
        <button className="card-link" type="button" onClick={() => onNavigate('onboarding')}>
          <CircleHelp size={20} aria-hidden="true" />
          <span className="card-copy"><span className="card-title">Get started</span><span className="card-description">See what you can try and what needs setup.</span></span>
          <ArrowRight className="card-arrow" size={17} aria-hidden="true" />
        </button>
        <button className="card-link" type="button" onClick={() => onNavigate('settings')}>
          <Settings size={20} aria-hidden="true" />
          <span className="card-copy"><span className="card-title">AI provider</span><span className="card-description">{providerConnected ? 'Provider key configured.' : 'No provider connected.'}</span></span>
          <ArrowRight className="card-arrow" size={17} aria-hidden="true" />
        </button>
      </section>
    </div>
  )
}

function Showcase() {
  const [mode, setMode] = useState('general')
  const [enabled, setEnabled] = useState(false)
  const [description, setDescription] = useState('')
  const [feedback, setFeedback] = useState('')
  const [dialog, setDialog] = useState<'confirmation' | 'error' | null>(null)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!description.trim()) {
      setFeedback('')
      setDialog('error')
      return
    }
    setFeedback('Preview settings applied.')
  }

  return (
    <div className="page">
      <div className="lead">
        <h1>Components</h1>
        <p>Try the shared buttons, selection controls, and dialogs.</p>
      </div>
      <div className="showcase-grid">
        <section className="showcase-panel" aria-labelledby="controls-heading">
          <h2 id="controls-heading">Form controls</h2>
          <form onSubmit={submit}>
            <Select label="Session mode" options={modes} value={mode} onChange={setMode} />
            <label className="field">
              <span className="field-label">Session name</span>
              <input className="text-field" placeholder="Example session" value={description} maxLength={80} onChange={(event) => { setDescription(event.currentTarget.value); setFeedback('') }} />
            </label>
            <Toggle checked={enabled} onChange={setEnabled}>Show session details</Toggle>
            <p className="form-details" data-visible={enabled}>Mode: {modes.find((item) => item.value === mode)?.label}</p>
            <div className="button-row"><Button type="submit" variant="primary">Apply preview</Button></div>
            <p className="form-feedback" role="status">{feedback}</p>
          </form>
        </section>
        <section className="showcase-panel" aria-labelledby="dialogs-heading">
          <h2 id="dialogs-heading">Dialogs</h2>
          <div className="dialog-sample">
            <h3>Confirmation</h3>
            <p>Review the change before resetting these preview controls.</p>
            <Button onClick={() => setDialog('confirmation')}>Reset preview</Button>
          </div>
          <div className="dialog-sample">
            <h3>Validation error</h3>
            <p>Apply the preview with a blank session name to see an example.</p>
            <Button variant="ghost" onClick={() => setDialog('error')}>Show example</Button>
          </div>
        </section>
      </div>
      <Dialog open={dialog === 'confirmation'} title="Reset preview controls?" description="This clears the example session name and restores the default mode and details setting." onClose={() => setDialog(null)}>
        <Button onClick={() => setDialog(null)}>Cancel</Button>
        <Button variant="primary" onClick={() => {
          setMode('general')
          setEnabled(false)
          setDescription('')
          setFeedback('Preview controls reset.')
          setDialog(null)
        }}>Reset preview</Button>
      </Dialog>
      <Dialog open={dialog === 'error'} error title="Session name required" description="Enter a session name before applying the preview settings." onClose={() => setDialog(null)}>
        <Button variant="primary" onClick={() => setDialog(null)}>Done</Button>
      </Dialog>
    </div>
  )
}

function AssistantControls() {
  const [mode, setMode] = useState('general')
  return (
    <div className="compact-body">
      <Select label="Session mode" options={modes} value={mode} onChange={setMode} />
      <div className="compact-status"><AudioLines size={17} aria-hidden="true" /><p>Audio and screen capture are inactive.</p></div>
    </div>
  )
}
