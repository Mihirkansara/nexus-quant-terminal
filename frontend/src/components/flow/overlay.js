// Canvas overlay for the Flow Map, attached to the candle series as one Lightweight Charts
// primitive. Everything on the chart that is not a candle is drawn here, in one pass, from
// `scene`: gamma, SMC zones, prints, the trader's strikes and footprint cells.

export const INK = {
  bone: '#ebe5d3', dim: '#9eab9f', faint: '#5d7066', ground: '#09130f',
  buy: '134,171,234', sell: '213,143,192', foil: '#ddb05a', warn: '#f0914a',
}
const UI = "'Geist Variable', sans-serif", MONO = "'Geist Mono Variable', monospace"
const rgba = (c, a) => `rgba(${c},${a})`
const side = (dir) => (dir > 0 ? INK.buy : INK.sell)
export const FOOTPRINT_SPACING = 96

const short = (v) => { const a = Math.abs(v); return a >= 1e9 ? (v / 1e9).toFixed(1) + 'B' : a >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : a >= 1e3 ? (v / 1e3).toFixed(0) + 'K' : a >= 10 ? v.toFixed(0) : v.toFixed(1) }

export class FlowOverlay {
  constructor() {
    this.scene = null
    const view = (zOrder, draw) => ({ zOrder: () => zOrder, renderer: () => ({ draw: (target) => target.useMediaCoordinateSpace(({ context, mediaSize }) => { if (this.scene && this.chart) { context.save(); draw.call(this, context, mediaSize); context.restore() } }) }) })
    this.views = [view('bottom', this.under), view('top', this.over)]
  }
  attached({ chart, series, requestUpdate }) { this.chart = chart; this.series = series; this.request = requestUpdate }
  detached() { this.chart = null }
  paneViews() { return this.views }
  set(scene) { this.scene = scene; this.request?.() }

  x(i) { return this.chart.timeScale().logicalToCoordinate(i) }
  y(p) { return this.series.priceToCoordinate(p) }

  under(c, { width: W, height: H }) {
    const s = this.scene, bar = this.chart.timeScale().options().barSpacing
    this.taken = []
    if (s.sessions) for (const z of s.sessions) {
      const a = this.x(z.from) - bar / 2, b = this.x(z.to) + bar / 2
      if (b < 0 || a > W) continue
      c.fillStyle = 'rgba(235,229,211,0.028)'; c.fillRect(a, 0, b - a, H)
      if (b - a > 46) { c.font = `10.5px ${UI}`; c.fillStyle = INK.faint; c.textAlign = 'left'; c.fillText(z.name, Math.max(a, 0) + 5, H - 8) }
    }
    if (s.range) {
      const { ote, mid, i } = s.range, a = Math.max(0, this.x(i)), y1 = this.y(ote.hi), y2 = this.y(ote.lo), m = this.y(mid)
      if (y1 !== null && y2 !== null) { c.fillStyle = 'rgba(235,229,211,0.05)'; c.fillRect(a, y1, W - a, y2 - y1); this.tag(c, 'OTE 62–79%', a + 5, y1 + 11, INK.dim) }
      if (m !== null) { this.line(c, a, W, m, 'rgba(235,229,211,0.28)', [2, 4]); this.tag(c, 'Equilibrium', a + 5, m - 4, INK.dim) }
    }
    for (const z of s.zones ?? []) {
      const a = this.x(z.i) - bar / 2, y1 = this.y(z.hi), y2 = this.y(z.lo)
      if (y1 === null || y2 === null || a > W) continue
      const h = Math.max(2, y2 - y1), rgb = side(z.dir), ob = z.kind === 'OB'
      c.fillStyle = rgba(rgb, ob ? 0.17 : 0.075); c.fillRect(a, y1, W - a, h)
      c.strokeStyle = rgba(rgb, ob ? 0.55 : 0.3); c.lineWidth = 1; c.setLineDash(ob ? [] : [3, 3]); c.strokeRect(a + 0.5, y1 + 0.5, W, h); c.setLineDash([])
      if (h > 9 || ob) this.tag(c, z.kind + (z.touched === null ? '' : ' · tested'), Math.max(a, 0) + 5, y1 + Math.min(h - 2, 11), rgba(rgb, 0.95))
    }
    if (s.gex) {
      const max = Math.max(...s.gex.map(g => Math.abs(g.net_gex)), 1), room = Math.min(150, W * 0.2)
      for (const g of s.gex) {
        const y = this.y(g.price)
        if (y === null || y < 0 || y > H) continue
        const w = Math.abs(g.net_gex) / max * room
        if (w < 1) continue
        c.fillStyle = rgba(g.net_gex > 0 ? INK.buy : INK.sell, 0.32); c.fillRect(W - w, y - 2.5, w, 5)
      }
    }
  }

  over(c, { width: W, height: H }) {
    const s = this.scene, bar = this.chart.timeScale().options().barSpacing
    if (s.footprint && bar >= FOOTPRINT_SPACING * 0.6) this.drawFootprint(c, W, bar)
    for (const b of s.breaks ?? []) {
      const a = this.x(b.from), e = this.x(b.i), y = this.y(b.price)
      if (y === null || e < 0 || a > W) continue
      this.line(c, a, e, y, rgba(side(b.dir), 0.8), b.kind === 'BOS' ? [] : [4, 3])
      if (e - a > 26) { c.textAlign = 'center'; this.tag(c, b.kind, (a + e) / 2, y + (b.dir > 0 ? -5 : 12), rgba(side(b.dir), 1)); c.textAlign = 'left' }
    }
    for (const w of s.sweeps ?? []) {
      const x = this.x(w.i), y = this.y(w.price)
      if (y === null || x < 0 || x > W) continue
      const d = w.dir > 0 ? 1 : -1
      c.strokeStyle = INK.warn; c.lineWidth = 1.4; c.beginPath(); c.moveTo(x - 4, y + d * 4); c.lineTo(x + 4, y + d * 12); c.moveTo(x + 4, y + d * 4); c.lineTo(x - 4, y + d * 12); c.stroke()
    }
    for (const u of s.unusual ?? []) {
      const x = this.x(u.i), y = this.y(u.dir > 0 ? u.l : u.h)
      if (y === null || x < -20 || x > W + 20) continue
      const d = u.dir > 0 ? 1 : -1, r = Math.min(11, 3.5 + u.vol * 0.9), cy = y + d * (r + 7)
      c.beginPath(); c.arc(x, cy, r, 0, 7); c.fillStyle = rgba(side(u.dir), 0.35); c.fill(); c.strokeStyle = rgba(side(u.dir), 1); c.lineWidth = 1.2; c.stroke()
    }
    for (const a of s.absorbed ?? []) {
      const x = this.x(a.i), y = this.y(a.price)
      if (y === null || x < 0 || x > W) continue
      const d = a.dir > 0 ? 1 : -1
      c.fillStyle = INK.bone; c.beginPath(); c.moveTo(x, y + d * 3); c.lineTo(x - 4, y + d * 8); c.lineTo(x, y + d * 13); c.lineTo(x + 4, y + d * 8); c.fill()
    }
    for (const p of s.prints ?? []) {
      const x = this.x(p.i), y = this.y(p.p)
      if (y === null || x < 0 || x > W) continue
      const r = Math.min(16, 3 + Math.sqrt(p.usd / s.printLimit) * 3)
      c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = rgba(side(p.buy ? 1 : -1), 0.22); c.fill(); c.strokeStyle = rgba(side(p.buy ? 1 : -1), 0.9); c.lineWidth = 1; c.stroke()
    }
    this.drawLevels(c, W, H)
  }

  // Horizontal levels, with labels pushed apart so none ever overlap.
  drawLevels(c, W, H) {
    const rows = (this.scene.levels ?? []).map(l => ({ ...l, y: this.y(l.price) })).filter(l => l.y !== null && l.y >= 0 && l.y <= H).sort((a, b) => a.y - b.y)
    const gap = 17
    let prev = -Infinity
    for (const r of rows) { r.ly = Math.max(r.y, prev + gap, 10); prev = r.ly }
    let next = H - 8
    for (const r of rows.toReversed()) { r.ly = Math.min(r.ly, next); next = r.ly - gap }
    c.font = `550 11px ${UI}`
    for (const r of rows) {
      this.line(c, r.from !== undefined ? Math.max(0, this.x(r.from)) : 0, W, r.y, r.color, r.dash ?? [], r.width ?? 1)
      const w = c.measureText(r.label).width + 12, x = W - w - 8
      c.fillStyle = INK.ground; c.strokeStyle = r.color; c.lineWidth = 1; c.beginPath(); c.roundRect(x + 0.5, r.ly - 7.5, w, 15, 3); c.fill(); c.stroke()
      c.fillStyle = r.color; c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillText(r.label, x + 6, r.ly + 0.5); c.textBaseline = 'alphabetic'
    }
  }

  drawFootprint(c, W, bar) {
    const { from, to } = this.chart.timeScale().getVisibleLogicalRange() ?? {}
    if (from === undefined) return
    for (let i = Math.max(0, Math.floor(from)); i <= Math.ceil(to); i++) {
      const fp = this.scene.footprint(i)
      if (!fp?.rows.length) continue
      const x = this.x(i), half = Math.min(bar * 0.46, 70)
      const max = Math.max(...fp.rows.map(r => Math.max(r.buy, r.sell)), 1e-9)
      for (const r of fp.rows) {
        const y1 = this.y(r.hi), y2 = this.y(r.lo)
        if (y1 === null || y2 === null) continue
        const h = y2 - y1
        c.fillStyle = INK.ground; c.fillRect(x - half, y1, half * 2, h)
        c.fillStyle = rgba(INK.sell, 0.1 + 0.5 * r.sell / max); c.fillRect(x - half, y1 + 0.5, half - 0.5, h - 1)
        c.fillStyle = rgba(INK.buy, 0.1 + 0.5 * r.buy / max); c.fillRect(x + 0.5, y1 + 0.5, half - 0.5, h - 1)
        if (r === fp.poc) { c.strokeStyle = INK.bone; c.lineWidth = 1; c.strokeRect(x - half + 0.5, y1 + 0.5, half * 2 - 1, h - 1) }
        if (h >= 11) {
          c.textBaseline = 'middle'
          c.font = `${r.sellImb ? 700 : 400} 10.5px ${MONO}`; c.fillStyle = r.sellImb ? '#f7d3ec' : INK.bone; c.textAlign = 'right'; c.fillText(short(r.sell), x - 5, (y1 + y2) / 2)
          c.font = `${r.buyImb ? 700 : 400} 10.5px ${MONO}`; c.fillStyle = r.buyImb ? '#cfe0ff' : INK.bone; c.textAlign = 'left'; c.fillText(short(r.buy), x + 5, (y1 + y2) / 2)
          c.textBaseline = 'alphabetic'
        }
      }
      const top = this.y(fp.rows.at(-1).hi)
      if (top !== null) {
        const d = fp.rows.reduce((t, r) => t + r.buy - r.sell, 0), live = fp.exact === fp.minutes
        c.font = `11px ${MONO}`; c.textAlign = 'center'; c.fillStyle = rgba(side(d), 1)
        c.fillText(`Δ ${d > 0 ? '+' : '−'}${short(Math.abs(d))}`, x, top - 18)
        c.font = `10.5px ${UI}`; c.fillStyle = INK.dim; c.fillText(live ? 'tick data' : fp.exact ? 'part estimated' : 'estimated', x, top - 5); c.textAlign = 'left'
      }
    }
  }

  line(c, x1, x2, y, color, dash = [], width = 1) { c.strokeStyle = color; c.lineWidth = width; c.setLineDash(dash); c.beginPath(); c.moveTo(x1, Math.round(y) + 0.5); c.lineTo(x2, Math.round(y) + 0.5); c.stroke(); c.setLineDash([]) }
  // Small labels give way to each other: slide right past what is there, or stay off the chart.
  tag(c, text, x, y, color) {
    c.font = `10.5px ${UI}`
    const w = c.measureText(text).width
    let l = c.textAlign === 'center' ? x - w / 2 : x
    for (let n = 0; n < 4; n++) {
      const hit = this.taken.find(b => l < b.r + 6 && l + w > b.l - 6 && Math.abs(y - b.y) < 12)
      if (!hit) {
        this.taken.push({ l, r: l + w, y })
        const align = c.textAlign
        c.textAlign = 'left'; c.fillStyle = color; c.fillText(text, l, y); c.textAlign = align
        return
      }
      l = hit.r + 7
    }
  }
}
