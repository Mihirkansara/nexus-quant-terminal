import { Suspense, lazy, Component, Fragment, useEffect, useRef } from 'react'
import { TriangleAlert, RotateCcw, Columns2, ArrowLeftRight, X, ChevronDown } from 'lucide-react'
import { deskById, groupLabel, DEFAULT_DESK } from '../desks'
import { MIN_RATIO, MAX_RATIO } from '../lib/workspace'

// Every desk is code-split; only the open desk's chunk (and Plotly, once) is loaded.
const COMPONENTS = {
  greeks:        lazy(() => import('../components/GreeksDashboard')),
  chart:         lazy(() => import('../components/TradingViewChart')),
  signals:       lazy(() => import('../components/QuantSignals')),
  vollab:        lazy(() => import('../components/VolLab')),
  volforecast:   lazy(() => import('../components/VolForecast')),
  eventvol:      lazy(() => import('../components/EventVol')),
  variance:      lazy(() => import('../components/VarianceDesk')),
  flowmap:       lazy(() => import('../components/FlowMap')),
  positioning:   lazy(() => import('../components/Positioning')),
  rvscan:        lazy(() => import('../components/RvScanner')),
  hedgelab:      lazy(() => import('../components/HedgeLab')),
  risk:          lazy(() => import('../components/RiskDesk')),
  margin:        lazy(() => import('../components/MarginDesk')),
  aihedger:      lazy(() => import('../components/AiHedger')),
  jumps:         lazy(() => import('../components/JumpLab')),
  exotics:       lazy(() => import('../components/ExoticsDesk')),
  tarf:          lazy(() => import('../components/TarfDesk')),
  xasset:        lazy(() => import('../components/CrossAsset')),
  smile:         lazy(() => import('../components/VolSmile')),
  smiledyn:      lazy(() => import('../components/SmileDynamics')),
  surfaces:      lazy(() => import('../components/SurfacePlot')),
  breakeven:     lazy(() => import('../components/BreakevenChart')),
  scenarios:     lazy(() => import('../components/ScenarioTable')),
  montecarlo:    lazy(() => import('../components/MonteCarloChart')),
  institutional: lazy(() => import('../components/InstitutionalFlow')),
  calendar:      lazy(() => import('../components/EconomicCalendar')),
  worldmap:      lazy(() => import('../components/WorldMap')),
  livefeeds:     lazy(() => import('../components/LiveFeeds')),
  volume:        lazy(() => import('../components/VolumeProfileView')),
  newscenter:    lazy(() => import('../components/NewsCenter')),
}

class DeskErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(e) { return { error: e } }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div style={{ padding: 24 }}>
        <div role="alert" style={{ display: 'flex', gap: 12, alignItems: 'flex-start', maxWidth: 640, padding: 16,
          borderRadius: 'var(--r-lg)', background: 'var(--red-bg)', border: '1px solid color-mix(in srgb, var(--neg) 35%, transparent)' }}>
          <TriangleAlert size={18} color="var(--neg)" style={{ flexShrink: 0, marginTop: 1 }} />
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 600, color: 'var(--ink)', marginBottom: 4 }}>This desk failed to render</div>
            <div style={{ fontSize: 12, color: 'var(--text-dim)', marginBottom: 12, fontFamily: 'var(--font-mono)' }}>{this.state.error.message}</div>
            <button className="btn-ghost" onClick={() => this.setState({ error: null })}><RotateCcw size={13} />Reload desk</button>
          </div>
        </div>
      </div>
    )
  }
}

const DeskLoading = () => (
  <div style={{ padding: 24 }} aria-busy="true" aria-label="Loading desk">
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
      {[0, 1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 72, borderRadius: 'var(--r-lg)' }} />)}
    </div>
    <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 16 }}>
      <div className="skeleton" style={{ height: 320, borderRadius: 'var(--r-lg)' }} />
      <div className="skeleton" style={{ height: 320, borderRadius: 'var(--r-lg)' }} />
    </div>
  </div>
)

function Pane({ id, ws, style, onSplit, onPick }) {
  const desk = deskById(id) ?? deskById(DEFAULT_DESK)
  const Desk = COMPONENTS[desk.id]
  const ref = useRef(null)
  const focused = ws.focused === id

  // Plotly and Leaflet only re-measure on window resize, so pass pane width changes on as one.
  useEffect(() => {
    let t, width = ref.current.clientWidth
    const ro = new ResizeObserver(([e]) => {
      const w = Math.round(e.contentRect.width)
      if (w === width) return
      width = w
      clearTimeout(t)
      t = setTimeout(() => window.dispatchEvent(new Event('resize')), 90)
    })
    ro.observe(ref.current)
    return () => { clearTimeout(t); ro.disconnect() }
  }, [])

  return (
    <section className="nx-pane" ref={ref} style={style} data-desk={id} data-focused={focused}
      aria-labelledby={`nx-title-${id}`} onPointerDownCapture={() => ws.focus(id)} onFocusCapture={() => ws.focus(id)}>
      <div className="nx-desk-head">
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 id={`nx-title-${id}`} className="nx-desk-title">
            {ws.split
              ? <button className="nx-pane-pick" onClick={() => onPick(id)} title="Change the desk in this pane">{desk.label}<ChevronDown size={16} aria-hidden="true" /></button>
              : desk.label}
          </h1>
          <div className="nx-desk-meta">{desk.meta}<span className="nx-desk-group"> · {groupLabel(desk.group)}</span></div>
        </div>
        {ws.split ? (
          <div className="nx-pane-tools">
            <button className="nx-icon-btn" onClick={ws.swap} aria-label="Swap panes" title="Swap panes"><ArrowLeftRight size={15} /></button>
            <button className="nx-icon-btn" onClick={() => ws.close(id)} aria-label={`Close ${desk.label}`} title="Close this pane"><X size={16} /></button>
          </div>
        ) : (
          <button className="btn-ghost" onClick={onSplit} title="Open a second desk beside this one (Ctrl \)"><Columns2 size={14} />Split view</button>
        )}
      </div>
      <div className="nx-desk-body term-scroll">
        <DeskErrorBoundary>
          <Suspense fallback={<DeskLoading />}>
            <div className="nx-desk-enter"><Desk /></div>
          </Suspense>
        </DeskErrorBoundary>
      </div>
    </section>
  )
}

function Divider({ ratio, setRatio }) {
  const drag = (e) => {
    const box = e.currentTarget.parentElement.getBoundingClientRect()
    const r = (e.clientX - box.left) / box.width
    setRatio(Math.abs(r - 0.5) < 0.012 ? 0.5 : r)
  }
  const stop = (e) => { delete e.currentTarget.parentElement.dataset.dragging }
  const onKey = (e) => {
    const next = { ArrowLeft: ratio - 0.02, ArrowRight: ratio + 0.02, Home: MIN_RATIO, End: MAX_RATIO, Enter: 0.5 }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setRatio(next)
  }
  return (
    <div className="nx-divider" role="separator" tabIndex={0} aria-orientation="vertical" aria-label="Resize panes"
      aria-valuemin={MIN_RATIO * 100} aria-valuemax={MAX_RATIO * 100} aria-valuenow={Math.round(ratio * 100)}
      title="Drag to resize, double-click to even out" onKeyDown={onKey} onDoubleClick={() => setRatio(0.5)}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); e.currentTarget.parentElement.dataset.dragging = 'true' }}
      onPointerMove={e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) drag(e) }}
      onLostPointerCapture={stop} />
  )
}

export default function Dashboard({ ws, onSplit, onPick }) {
  const { desks, split, focused, focus, ratio, setRatio } = ws

  // Clicks inside an embedded chart never reach React; the window blurring is the only sign.
  useEffect(() => {
    const onBlur = () => {
      const pane = document.activeElement?.tagName === 'IFRAME' && document.activeElement.closest('.nx-pane')
      if (pane) focus(pane.dataset.desk)
    }
    window.addEventListener('blur', onBlur)
    return () => window.removeEventListener('blur', onBlur)
  }, [focus])

  return (
    <main className="nx-main dash-content" data-split={split}>
      {split && (
        <div className="nx-pane-tabs" role="group" aria-label="Open desks">
          {desks.map(id => <button key={id} aria-pressed={id === focused} onClick={() => focus(id)}>{deskById(id).label}</button>)}
        </div>
      )}
      <div className="nx-panes">
        {desks.map((id, i) => (
          <Fragment key={id}>
            {i === 1 && <Divider ratio={ratio} setRatio={setRatio} />}
            <Pane id={id} ws={ws} onSplit={onSplit} onPick={onPick} style={split ? { flexGrow: i ? 1 - ratio : ratio } : undefined} />
          </Fragment>
        ))}
      </div>
    </main>
  )
}
