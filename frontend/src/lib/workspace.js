import { useState, useEffect, useCallback } from 'react'
import { deskById, DEFAULT_DESK } from '../desks'

// The workspace lives in the hash: #/risk is one desk, #/chart+greeks is a split. That keeps
// a split linkable and reload-proof, and the query string free to carry the shared book.
const LAYOUTS_KEY = 'nx-layouts'
const RATIO_KEY = 'nx-split-ratio'
export const MIN_RATIO = 0.25
export const MAX_RATIO = 0.75

export const PRESETS = [
  { name: 'Price and Greeks',   desks: ['chart', 'greeks'],      ratio: 0.55 },
  { name: 'Flow and Greeks',    desks: ['flowmap', 'greeks'],    ratio: 0.65 },
  { name: 'Structure a trade',  desks: ['breakeven', 'scenarios'], ratio: 0.5 },
  { name: 'Risk check',         desks: ['risk', 'margin'],       ratio: 0.5 },
  { name: 'Event day',          desks: ['calendar', 'eventvol'], ratio: 0.45 },
  { name: 'Crypto vol',         desks: ['vollab', 'positioning'], ratio: 0.5 },
]

export const clampRatio = (r) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, Number.isFinite(r) ? r : 0.5))

const validDesks = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter(id => deskById(id)))].slice(0, 2)

const desksFromHash = () => {
  const ids = validDesks(window.location.hash.replace(/^#\/?/, '').split('+'))
  return ids.length ? ids : [DEFAULT_DESK]
}

// Storage can be blocked or hold something stale; the terminal must open either way.
const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback } catch { return fallback }
}
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true } catch { return false }
}

const readLayouts = () => {
  const raw = read(LAYOUTS_KEY, [])
  return (Array.isArray(raw) ? raw : [])
    .filter(l => l && typeof l.name === 'string')
    .map(l => ({ name: l.name, desks: validDesks(l.desks), ratio: clampRatio(l.ratio) }))
    .filter(l => l.desks.length === 2)
}

export function useWorkspace() {
  const [desks, setDesks] = useState(desksFromHash)
  const [focusId, setFocusId] = useState(null)
  const [ratio, setRatioState] = useState(() => clampRatio(read(RATIO_KEY, 0.5)))
  const [layouts, setLayouts] = useState(readLayouts)

  useEffect(() => {
    const onHash = () => setDesks(desksFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const focused = desks.includes(focusId) ? focusId : desks[0]
  const split = desks.length === 2

  const show = useCallback((next, focus) => {
    const hash = '#/' + next.join('+')
    if (window.location.hash !== hash) window.location.hash = hash
    setDesks(next)
    setFocusId(focus)
  }, [])

  // Open in the focused pane; a desk that is already on screen is focused, never duplicated.
  const open = useCallback((id) => {
    show(desks.includes(id) ? desks : desks.map(d => (d === focused ? id : d)), id)
  }, [desks, focused, show])

  const openBeside = useCallback((id) => {
    if (desks.includes(id)) return show(desks, id)
    show(split ? desks.map(d => (d === focused ? d : id)) : [desks[0], id], id)
  }, [desks, focused, split, show])

  const replace = useCallback((oldId, id) => {
    show(desks.includes(id) ? desks : desks.map(d => (d === oldId ? id : d)), id)
  }, [desks, show])

  const close = useCallback((id) => {
    const rest = desks.filter(d => d !== id)
    if (rest.length) show(rest, rest[0])
  }, [desks, show])

  const swap = useCallback(() => show([...desks].reverse(), focused), [desks, focused, show])

  const setRatio = useCallback((r) => {
    const next = clampRatio(r)
    setRatioState(next)
    write(RATIO_KEY, next)
  }, [])

  const applyLayout = useCallback((l) => { setRatio(l.ratio); show(l.desks, l.desks[0]) }, [setRatio, show])

  // Both return false when the browser refuses to store, so the UI can say so.
  const saveLayout = useCallback((name) => {
    const next = [...layouts.filter(l => l.name.toLowerCase() !== name.toLowerCase()), { name, desks, ratio }]
    if (!write(LAYOUTS_KEY, next)) return false
    setLayouts(next)
    return true
  }, [layouts, desks, ratio])

  const deleteLayout = useCallback((name) => {
    const next = layouts.filter(l => l.name !== name)
    if (!write(LAYOUTS_KEY, next)) return false
    setLayouts(next)
    return true
  }, [layouts])

  return { desks, split, focused, ratio, layouts, focus: setFocusId, open, openBeside, replace, close, swap, setRatio, applyLayout, saveLayout, deleteLayout }
}
