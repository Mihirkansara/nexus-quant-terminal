import { useState, useEffect, useCallback } from 'react'
import TopBar from './components/TopBar'
import DeskRail from './components/DeskRail'
import DeskIndex from './components/DeskIndex'
import BookPanel from './components/BookPanel'
import Dashboard from './pages/Dashboard'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import { usePortfolioStore } from './store/portfolio'
import { deskById } from './desks'
import { useWorkspace } from './lib/workspace'
import { session, clearSession, wakeServer, SIGNED_OUT } from './lib/auth'

const NARROW = '(max-width: 820px)'
const CRAMPED = '(max-width: 1500px)'

function Terminal({ onLogout }) {
  const ws = useWorkspace()
  const [picker, setPicker] = useState(null) // null | { title?, choose }
  const [drawer, setDrawer] = useState(false) // phones: the book slides over the desk
  // Wider screens: null follows the layout (hidden when a split would be cramped) until the user decides.
  const [bookPref, setBookPref] = useState(null)
  const [cramped, setCramped] = useState(() => window.matchMedia(CRAMPED).matches)
  const bookShown = bookPref ?? !(ws.split && cramped)

  useEffect(() => {
    const mq = window.matchMedia(CRAMPED)
    const on = () => setCramped(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])

  const { split, focused, desks, openBeside, close, replace } = ws
  const pickBeside = useCallback(() => setPicker({ title: `Open beside ${deskById(focused).label}`, choose: openBeside }), [focused, openBeside])
  const pickFor = useCallback((id) => setPicker({ title: `Replace ${deskById(id).label} with`, choose: (next) => replace(id, next) }), [replace])

  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return
      if (e.key.toLowerCase() === 'k') { e.preventDefault(); setPicker(p => (p ? null : {})) }
      else if (e.key === '\\') {
        e.preventDefault()
        if (split) close(desks.find(d => d !== focused))
        else pickBeside()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [split, desks, focused, close, pickBeside])

  const select = (id, beside) => {
    if (beside) openBeside(id)
    else ws.open(id)
    setDrawer(false)
  }
  const toggleBook = () => {
    if (window.matchMedia(NARROW).matches) setDrawer(o => !o)
    else setBookPref(!bookShown)
  }

  return (
    <div className="nx-app" data-split={split} data-book={bookShown ? 'shown' : 'hidden'}>
      <TopBar onLogout={onLogout} onOpenIndex={() => setPicker({})} onToggleBook={toggleBook} bookShown={bookShown} ws={ws} onSplit={pickBeside} />
      <div className="nx-body">
        <DeskRail active={focused} desks={desks} onSelect={select} />
        <BookPanel open={drawer} />
        <Dashboard ws={ws} onSplit={pickBeside} onPick={pickFor} />
      </div>
      {picker && <DeskIndex title={picker.title} openDesks={desks} onClose={() => setPicker(null)} onSelect={picker.choose ?? select} />}
    </div>
  )
}

export default function App() {
  const { fromURL } = usePortfolioStore()
  const [authed, setAuthed] = useState(() => !!session())
  const [ended, setEnded] = useState(false)
  // The link always opens on the landing page; only a signed-in tab that was already inside skips it.
  const [inApp, setInApp] = useState(() => !!session() && sessionStorage.getItem('qfx-v') === '1')

  useEffect(() => { fromURL() }, [fromURL])
  useEffect(() => { wakeServer() }, []) // a head start while the visitor reads the landing page
  useEffect(() => { if (authed && inApp) sessionStorage.setItem('qfx-v', '1') }, [authed, inApp])
  // Back from the sign-in page returns to the landing page instead of leaving the site.
  useEffect(() => {
    if (authed) return
    const on = () => { setEnded(false); setInApp(false) }
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [authed])
  useEffect(() => {
    const on = () => { setEnded(true); setAuthed(false) }
    window.addEventListener(SIGNED_OUT, on)
    return () => window.removeEventListener(SIGNED_OUT, on)
  }, [])

  function handleLogin() {
    setEnded(false)
    setAuthed(true)
  }

  function handleLogout() {
    clearSession()
    sessionStorage.removeItem('qfx-v')
    setAuthed(false)
    setInApp(false)
  }

  function enterApp(desk) {
    const url = desk ? '#/' + desk : undefined
    if (!authed) window.history.pushState({ signIn: true }, '', url)
    else if (url) window.history.pushState(null, '', url)
    window.scrollTo(0, 0)
    setInApp(true)
  }

  function backHome() {
    if (window.history.state?.signIn) window.history.back()
    else { setEnded(false); setInApp(false) }
  }

  if (!inApp) return <LandingPage onEnter={enterApp} />
  if (!authed) return <LoginPage onLogin={handleLogin} onBack={backHome} ended={ended} />
  return <Terminal onLogout={handleLogout} />
}
