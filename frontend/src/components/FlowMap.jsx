import { useEffect, useMemo, useState, useCallback } from 'react'
import { RotateCcw, Magnet, Boxes, Footprints, Landmark, Crosshair, Clock } from 'lucide-react'
import { usePortfolioStore } from '../store/portfolio'
import { fetchGammaMap } from '../api/client'
import { startFeed, goldAt, MARKETS, INTERVALS } from '../lib/flow/feed'
import { analyse, killzones, killzoneAt } from '../lib/flow/smc'
import { unusualCandles, absorption, positionFlow, deltaUsd, niceStep } from '../lib/flow/orderflow'
import { confluence } from '../lib/flow/confluence'
import FlowChart from './flow/FlowChart'
import { INK } from './flow/overlay'
import KpiStrip from './KpiStrip'

const BUY = 'var(--blue)', SELL = 'var(--mauve)'
const LAYERS = [
  { id: 'gamma', label: 'Gamma',      icon: Magnet,     hint: 'Dealer gamma walls, flip and gamma by strike' },
  { id: 'smc',   label: 'SMC / ICT',  icon: Boxes,      hint: 'Structure breaks, order blocks, fair value gaps, liquidity and sweeps' },
  { id: 'inst',  label: 'Big money',  icon: Landmark,   hint: 'Unusual-size candles, absorption and large live prints' },
  { id: 'foot',  label: 'Footprint',  icon: Footprints, hint: 'Sells and buys at every price inside each candle' },
  { id: 'kill',  label: 'Kill zones', icon: Clock,      hint: 'Asia, London and New York windows, in New York time' },
  { id: 'book',  label: 'My strikes', icon: Crosshair,  hint: 'Strikes from your own book' },
]
const DEFAULT_ON = { gamma: true, smc: true, inst: true, foot: false, kill: false, book: true }
const readLayers = () => { try { return { ...DEFAULT_ON, ...JSON.parse(localStorage.getItem('nx-flow-layers')), foot: false } } catch { return DEFAULT_ON } }

const usd = (v, sign = false) => {
  if (v == null || !Number.isFinite(v)) return '—'
  const a = Math.abs(v), s = v < 0 ? '−' : sign && v > 0 ? '+' : ''
  return s + '$' + (a >= 1e9 ? (a / 1e9).toFixed(2) + 'B' : a >= 1e6 ? (a / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (a / 1e3).toFixed(0) + 'K' : a.toFixed(0))
}
const px = (v, dp = 0) => (v == null ? '—' : v.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }))
const pct = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(2)}%`
const utc = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'UTC', hour12: false })
const windowName = (ms) => (ms >= 3600000 ? `${ms / 3600000}h` : `${ms / 60000}m`)

function useFeed(market, interval, attempt) {
  const [snap, setSnap] = useState(null)
  useEffect(() => startFeed(market, interval, setSnap), [market, interval, attempt])
  return snap
}

function useGamma(market) {
  const [res, setRes] = useState({ data: null, error: null })
  useEffect(() => {
    let off = false
    const load = async () => {
      try {
        const d = await fetchGammaMap(market)
        const k = market === 'XAU' ? (await goldAt(d.asof)) / d.spot : 1
        const lv = Object.fromEntries(Object.entries(d.levels).map(([n, l]) => [n, l && { ...l, price: l.price * k }]))
        if (!off) setRes({ error: null, data: { ...d, k, levels: lv, strikes: d.strikes.map(s => ({ ...s, price: s.strike * k })), maxPain: d.next_expiry.max_pain * k } })
      } catch (e) {
        if (!off) setRes(r => ({ ...r, error: e?.response?.data?.detail?.toString() ?? 'Options data is not reachable' }))
      }
    }
    load()
    const id = setInterval(load, 60000)
    return () => { off = true; clearInterval(id) }
  }, [market])
  return res
}

export default function FlowMap() {
  const pair = usePortfolioStore(s => s.pair)
  const fromPair = Object.keys(MARKETS).find(m => MARKETS[m].pair === pair) ?? 'BTC'
  return <Desk key={fromPair} initial={fromPair} />
}

function Desk({ initial }) {
  const [market, setMarket] = useState(initial)
  const [interval, setIntervalId] = useState('15m')
  const [layers, setLayers] = useState(readLayers)
  const [attempt, setAttempt] = useState(0)
  const toggle = (id) => setLayers(l => {
    const next = { ...l, [id]: !l[id] }
    try { localStorage.setItem('nx-flow-layers', JSON.stringify(next)) } catch { /* layers just reset next visit */ }
    return next
  })
  return (
    <div className="fm">
      <div className="fm-bar">
        <div className="fm-seg" role="group" aria-label="Market">
          {Object.entries(MARKETS).map(([id, m]) => <button key={id} aria-pressed={market === id} onClick={() => setMarket(id)}>{m.label}</button>)}
        </div>
        <div className="fm-seg" role="group" aria-label="Candle interval">
          {Object.keys(INTERVALS).map(i => <button key={i} aria-pressed={interval === i} onClick={() => setIntervalId(i)}>{i}</button>)}
        </div>
        <div className="fm-layers" role="group" aria-label="Chart layers">
          {LAYERS.map(l => { const Icon = l.icon; return (
            <button key={l.id} className="btn-ghost" aria-pressed={layers[l.id]} onClick={() => toggle(l.id)} title={l.hint}><Icon size={13} aria-hidden="true" />{l.label}</button>
          ) })}
        </div>
      </div>
      <Live key={`${market}|${interval}|${attempt}`} market={market} interval={interval} attempt={attempt} layers={layers} onRetry={() => setAttempt(a => a + 1)} />
    </div>
  )
}

function Live({ market, interval, attempt, layers, onRetry }) {
  const M = MARKETS[market], span = INTERVALS[interval]
  const f = useFeed(market, interval, attempt)
  const gamma = useGamma(market)
  const [tab, setTab] = useState('levels')
  const { pair, legs } = usePortfolioStore()
  const closed = f?.closed, last = f?.last, tape = f?.tape, g = gamma.data

  // Structure is rebuilt only when a candle closes; the live candle never moves a zone.
  const s = useMemo(() => (closed?.length ? { ...analyse(closed), unusual: unusualCandles(closed), absorbed: absorption(closed), kill: span <= 3600000 ? killzones(closed) : [] } : null), [closed, span])
  const lastT = last?.t
  const poc = useMemo(() => {
    if (!tape || !lastT || !s) return null
    const now = Math.floor(lastT / 60000) * 60000 + span
    return tape.profile(now - 86400000, now, niceStep(s.atr / 3)).poc
  }, [tape, lastT, s, span])
  const strikes = useMemo(() => (pair === M.pair ? legs.filter(l => Number(l.K) > 0 && Number(l.qty)).map(l => ({ price: Number(l.K), label: `${l.qty > 0 ? '+' : '−'}${Math.abs(l.qty)} ${l.type} ${px(Number(l.K))}` })) : []), [pair, legs, M.pair])

  const ref = closed?.at(-1)?.c
  const zones = useMemo(() => {
    if (!s) return []
    const live = [...s.blocks, ...s.gaps].filter(z => z.broken === null)
    const mid = (z) => Math.abs((z.lo + z.hi) / 2 - ref)
    const nearest = (kind, n) => live.filter(z => z.kind === kind && mid(z) < 8 * s.atr).sort((a, b) => mid(a) - mid(b)).slice(0, n)
    return [...nearest('OB', 5), ...nearest('FVG', 5)]
  }, [s, ref])

  const day = f?.days?.[0], week = f?.weeks?.[0]
  const book = f?.book
  const items = useMemo(() => {
    if (!s) return []
    const out = [], add = (family, label, price) => price != null && out.push({ family, label, price })
    if (g) {
      add('Gamma', 'Call wall', g.levels.call_wall?.price); add('Gamma', 'Put wall', g.levels.put_wall?.price); add('Gamma', 'Gamma flip', g.levels.gamma_flip?.price)
      add('Gamma', 'Max pain, next expiry', g.maxPain)
    }
    zones.forEach(z => out.push({ family: 'Structure', label: `${z.dir > 0 ? 'Bullish' : 'Bearish'} ${z.kind === 'OB' ? 'order block' : 'fair value gap'}${z.touched === null ? '' : ', tested'}`, lo: z.lo, hi: z.hi }))
    if (s.range) out.push({ family: 'Structure', label: 'OTE 62–79% entry zone', ...s.range.ote })
    s.equal.forEach(e => add('Liquidity', `${e.count} equal ${e.type}s`, e.price))
    if (day) { add('Liquidity', 'Previous day high', day.h); add('Liquidity', 'Previous day low', day.l) }
    if (week) { add('Liquidity', 'Previous week high', week.h); add('Liquidity', 'Previous week low', week.l) }
    if (poc) add('Order flow', '24h most-traded price', (poc.lo + poc.hi) / 2)
    s.absorbed.slice(-4).forEach(a => add('Order flow', a.dir > 0 ? 'Selling absorbed' : 'Buying absorbed', a.price))
    strikes.forEach(k => add('Your book', k.label, k.price))
    return out
  }, [s, g, zones, day, week, poc, strikes])
  const spot = last?.c
  const ranked = useMemo(() => (s && ref ? confluence(items, ref, s.atr) : []), [items, s, ref])

  const footprint = useCallback((i) => {
    if (!tape || !closed || !s) return null
    const c = i < closed.length ? closed[i] : i === closed.length ? last : null
    return c && tape.profile(c.t, c.t + span, niceStep(s.atr / 9))
  }, [tape, closed, last, s, span])

  const prints = f?.prints, printLimit = f?.printLimit
  const scene = useMemo(() => {
    if (!s || !closed) return null
    const levels = []
    if (layers.gamma && g) {
      const lv = g.levels
      if (lv.call_wall) levels.push({ price: lv.call_wall.price, label: 'Call wall', color: INK.bone, width: 1.5 })
      if (lv.put_wall) levels.push({ price: lv.put_wall.price, label: 'Put wall', color: INK.bone, width: 1.5 })
      if (lv.gamma_flip) levels.push({ price: lv.gamma_flip.price, label: 'Gamma flip', color: '#a99aff', dash: [6, 4], width: 1.5 })
    }
    if (layers.smc) {
      if (day) levels.push({ price: day.h, label: 'PDH', color: INK.dim, dash: [1, 3] }, { price: day.l, label: 'PDL', color: INK.dim, dash: [1, 3] })
      s.equal.filter(e => Math.abs(e.price - ref) < 10 * s.atr).slice(0, 4).forEach(e => levels.push({ price: e.price, label: e.type === 'high' ? 'EQH' : 'EQL', color: INK.warn, dash: [2, 3], from: e.i }))
    }
    if (layers.book) strikes.forEach(k => levels.push({ ...k, color: INK.foil, width: 1.5 }))
    return {
      levels, gex: layers.gamma && !layers.foot && g ? g.strikes : null, printLimit,
      ...(layers.smc && { zones, range: s.range, breaks: s.breaks.slice(-14), sweeps: s.sweeps.slice(-14) }),
      ...(layers.inst && {
        unusual: layers.foot ? [] : s.unusual.map(u => ({ ...u, l: closed[u.i].l, h: closed[u.i].h })), absorbed: layers.foot ? [] : s.absorbed,
        prints: (prints ?? []).map(p => ({ ...p, i: closed.length - 1 + Math.floor((p.t - closed.at(-1).t) / span) })),
      }),
      sessions: layers.kill ? s.kill : null, footprint: layers.foot ? footprint : null,
    }
  }, [s, closed, layers, g, zones, day, ref, strikes, prints, printLimit, footprint, span])

  if (f?.status === 'error') return (
    <div className="fm-state" role="alert"><b>No live market data</b><span>{f.error}</span><button className="btn-ghost" onClick={onRetry}><RotateCcw size={13} />Try again</button></div>
  )
  if (!s || !scene) return <div className="fm-state skeleton" role="status">Connecting to {M.label} order flow</div>

  const recent = [...closed, last].slice(-Math.max(1, Math.round(3600000 / span)))
  const hour = recent.reduce((t, c) => t + deltaUsd(c), 0), hourVol = recent.reduce((t, c) => t + c.q, 0)
  const flow = positionFlow([...closed, last], f.oi)
  const top = f.top?.at(-1), crowd = f.crowd?.at(-1)
  const flip = g?.levels.gamma_flip?.price
  const zone = killzoneAt(last.t)
  const flowWindow = span > 3600000 ? windowName(span) : '1h'
  const lean = hourVol ? hour / hourVol : 0
  const read = [
    s.trend > 0 ? 'Structure is bullish' : s.trend < 0 ? 'Structure is bearish' : 'No structure yet',
    g && (g.net_gex > 0 ? 'dealers are long gamma, so moves tend to fade' : 'dealers are short gamma, so moves tend to extend'),
    Math.abs(lean) < 0.02 ? 'buyers and sellers are balanced' : `${lean > 0 ? 'buyers' : 'sellers'} have been more aggressive over the last ${flowWindow}`,
  ].filter(Boolean).join('; ') + '.'

  return (
    <>
      <p className="fm-read"><span className={f.status === 'live' ? 'live-dot' : 'live-dot-blink fm-dot'} aria-hidden="true" />
        <b className="serial">{px(spot, M.dp)}</b><span>{read}{zone ? ` ${zone} kill zone is open.` : ''}</span>
        {f.status !== 'live' && <em>{f.status === 'reconnecting' ? 'Feed dropped, reconnecting' : 'Connecting'}</em>}</p>
      <KpiStrip items={[
        { label: 'Net dealer gamma', value: g ? usd(g.net_gex, true) : '—', sub: g ? 'per 1% move' : gamma.error ? 'options data offline' : 'loading', hint: 'What dealers must trade to stay hedged if price moves 1%. Assumes dealers are long calls and short puts.' },
        { label: 'Gamma flip', value: px(flip), sub: flip ? `price is ${Math.abs((spot / flip - 1) * 100).toFixed(2)}% ${spot >= flip ? 'above' : 'below'}` : g ? 'none within 25%' : gamma.error ? 'options data offline' : 'loading', hint: 'Below this level dealer hedging tends to amplify moves; above it, dampen them.' },
        { label: `Net aggression, ${flowWindow}`, value: usd(hour, true), sub: `${pct(lean * 100)} of volume`, color: lean >= 0 ? BUY : SELL, hint: 'Market buys minus market sells' },
        { label: 'Open interest', value: flow ? pct(flow.oiPct) : '—', sub: flow ? `${flow.label}, ${flow.hours < 1 ? Math.round(flow.hours * 60) + 'm' : flow.hours + 'h'}` : 'loading', hint: 'Read from price and open interest together' },
        { label: 'Top traders long', value: top ? `${(top.long * 100).toFixed(0)}%` : '—', sub: crowd ? `all accounts ${(crowd.long * 100).toFixed(0)}%` : '', hint: 'Position share of Binance’s top 20% of accounts by margin balance, against the share of all accounts that are long' },
      ]} style={{ marginBottom: 0 }} />
      <div className="fm-main">
        <div className="fm-chart">
          <FlowChart closed={closed} last={last} scene={scene} footprint={layers.foot} dp={M.dp} label={`${M.label} ${interval} candles with gamma, order flow and market structure`} />
          <Legend layers={layers} />
        </div>
        <aside className="fm-side" aria-label="Flow details">
          <div className="fm-seg fm-tabs" role="group" aria-label="Details">
            {[['levels', 'Key levels'], ['tape', 'Big money'], ['heat', 'Heatmap'], ['method', 'How it works']].map(([id, l]) => <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>{l}</button>)}
          </div>
          <div className="fm-panel">
            {tab === 'levels' && <Levels zones={ranked} spot={spot} dp={M.dp} s={s} g={g} />}
            {tab === 'tape' && <Tape f={f} dp={M.dp} market={market} book={book} />}
            {tab === 'heat' && <Heat g={g} error={gamma.error} spot={spot} />}
            {tab === 'method' && <Method market={market} g={g} />}
          </div>
        </aside>
      </div>
    </>
  )
}

function Legend({ layers }) {
  const keys = [
    layers.inst && !layers.foot && ['fm-k-dot', 'Unusual size'], layers.inst && !layers.foot && ['fm-k-dia', 'Absorption'], layers.smc && ['fm-k-x', 'Liquidity sweep'],
    layers.foot && ['', 'Left: sold at bid. Right: bought at ask. Bold: 3:1 imbalance'],
  ].filter(Boolean)
  return <div className="fm-legend"><span><i className="fm-k-buy" />Buy side</span><span><i className="fm-k-sell" />Sell side</span>{keys.map(([c, l]) => <span key={l}>{c && <i className={c} />}{l}</span>)}</div>
}

function Levels({ zones, spot, dp, s, g }) {
  const rec = (r) => (r.tested ? `${r.held} of ${r.tested} held` : 'none tested yet')
  const rows = [...zones].sort((a, b) => b.price - a.price)
  const row = (z) => (
    <li key={z.price} data-strong={z.families.length > 2}>
      <div><b className="serial">{px(z.price, dp > 1 ? 1 : 0)}</b><span>{pct((z.price / spot - 1) * 100)}</span><em>{z.families.length} kinds of evidence</em></div>
      <p>{z.items.map(i => i.label).join(' · ')}</p>
    </li>
  )
  return (
    <>
      <p className="fm-note">Prices where different kinds of evidence meet. A level backed by one kind only is left out.</p>
      {rows.length === 0 && <p className="fm-empty">Nothing overlaps near price right now.</p>}
      <ol className="fm-levels">{rows.filter(z => z.price >= spot).map(row)}<li className="fm-here"><b className="serial">{px(spot, dp)}</b><span>price now</span></li>{rows.filter(z => z.price < spot).map(row)}</ol>
      <h3>Track record on this chart</h3>
      <dl className="fm-dl">
        <dt>Order blocks, first retest</dt><dd>{rec(s.record.OB)}</dd>
        <dt>Fair value gaps, first retest</dt><dd>{rec(s.record.FVG)}</dd>
      </dl>
      <p className="fm-note">Held means price moved one average candle range (ATR) away before closing through. Past candles only; a small sample proves little.</p>
      {g && <><h3>How firm are the gamma levels?</h3>
        <dl className="fm-dl">{[['call_wall', 'Call wall'], ['gamma_flip', 'Gamma flip'], ['put_wall', 'Put wall']].map(([k, l]) => { const v = g.levels[k]; return [<dt key={k}>{l} {v ? px(v.price) : ''}</dt>, <dd key={k + 'v'}>{v ? `${v.agree} of ${v.windows} windows agree` : 'none'}</dd>] })}</dl>
        <p className="fm-note">Recalculated on options up to 7, 30 and 60 days out. {Math.round(g.next_expiry.share * 100)}% of all gamma expires on {g.next_expiry.date}.</p></>}
    </>
  )
}

function Tape({ f, dp, market, book }) {
  const prints = f.prints.slice(-40).reverse()
  const buys = f.prints.reduce((t, p) => t + (p.buy ? p.usd : 0), 0), all = f.prints.reduce((t, p) => t + p.usd, 0)
  return (
    <>
      {book && <><h3>Order book, within {(book.reach * 100).toFixed(2)}% of price</h3>
        <div className="fm-balance" role="img" aria-label={`Bids ${usd(book.bid)}, asks ${usd(book.ask)}`}><i style={{ flexGrow: book.bid }} /><i style={{ flexGrow: book.ask }} /></div>
        <dl className="fm-dl"><dt>Bids {usd(book.bid)}</dt><dd>Asks {usd(book.ask)}</dd>
          <dt>Largest bid</dt><dd>{usd(book.bigBid?.usd)} at {px(book.bigBid?.p, dp)}</dd><dt>Largest ask</dt><dd>{usd(book.bigAsk?.usd)} at {px(book.bigAsk?.p, dp)}</dd></dl>
        <p className="fm-note">Resting orders can be pulled at any moment.</p></>}
      <h3>Large prints, {usd(f.printLimit)} and up</h3>
      {all > 0 && <p className="fm-note">{Math.round(buys / all * 100)}% of large-print value was buying.</p>}
      {prints.length === 0 ? <p className="fm-empty">Waiting for the first large trade.</p> : (
        <table className="fm-table"><thead><tr><th>UTC</th><th>Side</th><th>Price</th><th>Size</th></tr></thead>
          <tbody>{prints.map((p, i) => <tr key={`${p.t}-${i}`}><td>{utc(p.t)}</td><td style={{ color: p.buy ? BUY : SELL }}>{p.buy ? 'Buy' : 'Sell'}</td><td>{px(p.p, dp)}</td><td>{usd(p.usd)}</td></tr>)}</tbody></table>)}
      {market !== 'XAU' && <><h3>Option blocks on Deribit</h3>
        <p className="fm-note">Privately negotiated trades: the clearest institutional footprint here.</p>
        {!f.blocks?.length && <p className="fm-empty">{f.blocks ? 'No blocks in the last 1,000 option trades.' : 'Block trades are not available right now.'}</p>}
        <ul className="fm-blocks">{f.blocks?.map(b => <li key={b.id}><div><b className="serial">{usd(b.usd)}</b><span>{utc(b.t).slice(0, 5)} UTC</span></div>
          <p>{b.legs.slice(0, 4).map(l => `${l.side === 'buy' ? 'Buy' : 'Sell'} ${l.amount} × ${l.expiry} ${px(l.strike)} ${l.type}`).join('; ')}{b.legs.length > 4 ? `; ${b.legs.length - 4} more legs` : ''}</p></li>)}</ul></>}
    </>
  )
}

function Heat({ g, error, spot }) {
  if (!g) return <p className="fm-empty">{error ?? 'Loading options data'}</p>
  const { strikes, expiries, gex } = g.heatmap
  const max = Math.max(...gex.flat().map(Math.abs), 1)
  const below = strikes.findIndex(k => k * g.k < spot)
  return (
    <>
      <p className="fm-note">Dealer gamma by strike and expiry, USD per 1% move. Blue dampens moves, mauve amplifies them.</p>
      <div className="fm-scroll"><table className="fm-heat"><thead><tr><th>Strike</th>{expiries.map(e => <th key={e}>{e.slice(5)}</th>)}</tr></thead>
        <tbody>{strikes.map((k, i) => <tr key={k} data-spot={i === below}><th>{px(k * g.k)}</th>{gex[i].map((v, j) => (
          <td key={j} title={`${px(k * g.k)}, ${expiries[j]}: ${usd(v, true)}`} style={{ background: `color-mix(in srgb, ${v >= 0 ? BUY : SELL} ${Math.round(Math.sqrt(Math.abs(v) / max) * 62)}%, transparent)` }}>{Math.abs(v) / max > 0.015 ? usd(v).replace('$', '') : ''}</td>))}</tr>)}</tbody></table></div>
      <p className="fm-note">The violet rule marks the current price. Source: {g.source}.</p>
    </>
  )
}

function Method({ market, g }) {
  return (
    <div className="fm-method">
      <h3>Order flow</h3>
      <p>Trades come live from Binance {market === 'XAU' ? 'gold perpetuals. This is a proxy for gold demand, not COMEX futures' : 'perpetual futures'}. Footprints are exact for minutes watched live. Earlier minutes are estimated from 1-minute buy and sell totals, and labelled that way.</p>
      <h3>Big money</h3>
      <p>No public feed says who traded. “Unusual size” means a candle’s volume was at least 2.2× normal and its average trade at least 1.25× normal. Large prints are the biggest 0.5% of orders. “Absorption” is heavy one-sided trading that price closed against. These are clues to large players, not proof.</p>
      <h3>SMC and ICT</h3>
      <p>Kill zones follow New York time and skip weekends. A swing needs four candles on each side. BOS is a close beyond the last swing with the trend; CHoCH is the first one against it. An order block is the last opposing candle before that break. Everything is drawn from closed candles and never moves afterwards.</p>
      <h3>Gamma</h3>
      <p>{g?.source ?? 'Options open interest'}. We assume dealers are long calls and short puts; nobody publishes their real positions. Open interest updates daily for ETFs, continuously on Deribit.{market === 'XAU' ? ' GLD strikes are converted using gold’s price when GLD last traded.' : ''}</p>
      <p>This is analysis, not trading advice.</p>
    </div>
  )
}
