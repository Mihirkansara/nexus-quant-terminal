// Order flow maths. Volumes are in base units (BTC, ETH, oz); buy = taker bought.
// Candle also carries: v (volume), b (taker-buy volume), q (USD volume), n (trades).

export const delta = (c) => 2 * c.b - c.v
export const deltaUsd = (c) => (c.v ? (delta(c) / c.v) * c.q : 0)

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[s.length >> 1] : 0 }

export function niceStep(x) {
  if (!(x > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(x)), m = x / p
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p
}

// Unusual size: volume AND average trade size both far above their own recent normal.
// Big volume alone is often just many small traders.
export function unusualCandles(k, look = 96, minVol = 2.2, minSize = 1.25) {
  const out = []
  for (let i = 24; i < k.length; i++) {
    const w = k.slice(Math.max(0, i - look), i)
    const mv = median(w.map(c => c.q)), ms = median(w.map(c => c.q / (c.n || 1)))
    const vol = k[i].q / (mv || 1), size = k[i].q / (k[i].n || 1) / (ms || 1)
    if (vol >= minVol && size >= minSize) out.push({ i, vol, size, dir: Math.sign(delta(k[i])) || 1, usd: k[i].q })
  }
  return out
}

// Absorption: one side hits hard on above-normal volume, yet price closes against them.
export function absorption(k, look = 96) {
  const out = []
  for (let i = 24; i < k.length; i++) {
    const c = k[i], span = c.h - c.l
    if (!span || !c.v) continue
    const mv = median(k.slice(Math.max(0, i - look), i).map(x => x.q))
    const push = delta(c) / c.v, pos = (c.c - c.l) / span
    if (c.q < mv * 1.5) continue
    if (push < -0.08 && pos > 0.6) out.push({ i, dir: 1, price: c.l })
    else if (push > 0.08 && pos < 0.4) out.push({ i, dir: -1, price: c.h })
  }
  return out
}

// Volume at price, kept per minute. A minute watched live from start to end is exact; any other is
// estimated by spreading the 1-minute bar's buys and sells evenly over its range.
export class MinuteTape {
  constructor(step) { this.step = step; this.min = new Map(); this.liveFrom = Infinity }

  key(p) { return Math.floor(p / this.step + 1e-9) }

  add(bins, key, buy, sell) {
    const b = bins.get(key)
    if (b) { b[0] += buy; b[1] += sell } else bins.set(key, [buy, sell])
  }

  bar(c) {
    if (this.min.get(c.t)?.exact) return
    const bins = new Map(), lo = this.key(c.l), hi = this.key(c.h), n = hi - lo + 1
    for (let j = lo; j <= hi; j++) this.add(bins, j, c.b / n, (c.v - c.b) / n)
    this.min.set(c.t, { exact: false, bins })
  }

  // Trades arrive in order; the first live minute is partial, so it stays an estimate.
  trade({ t, p, q, buy }) {
    if (this.liveFrom === Infinity) this.liveFrom = Math.floor(t / 60000) * 60000 + 60000
    const m = Math.floor(t / 60000) * 60000
    if (m < this.liveFrom) return
    let r = this.min.get(m)
    if (!r?.exact) this.min.set(m, r = { exact: true, bins: new Map() })
    this.add(r.bins, this.key(p), buy ? q : 0, buy ? 0 : q)
  }

  // After a dropped connection the current minute has a hole in it.
  gap(now) { this.liveFrom = Infinity; this.min.delete(Math.floor(now / 60000) * 60000) }

  profile(from, to, step = this.step) {
    const mult = Math.max(1, Math.round(step / this.step)), bins = new Map()
    let minutes = 0, exact = 0
    for (let m = from; m < to; m += 60000) {
      const r = this.min.get(m)
      if (!r) continue
      minutes++; if (r.exact) exact++
      for (const [k, [b, s]] of r.bins) this.add(bins, Math.floor(k / mult), b, s)
    }
    const size = mult * this.step
    const rows = [...bins].map(([k, [buy, sell]]) => ({ lo: k * size, hi: (k + 1) * size, buy, sell })).sort((a, b) => a.lo - b.lo)
    // Diagonal imbalance: buyers at a price against sellers one step below, and the mirror.
    rows.forEach((r, i) => {
      const under = rows[i - 1], over = rows[i + 1]
      r.buyImb = !!under && r.buy > 3 * under.sell && r.buy > 0
      r.sellImb = !!over && r.sell > 3 * over.buy && r.sell > 0
    })
    const poc = rows.reduce((m, r) => (!m || r.buy + r.sell > m.buy + m.sell ? r : m), null)
    return { rows, poc, minutes, exact }
  }
}

// Large prints. Fills with the same millisecond and side are one order walking the book.
export class PrintWatch {
  constructor(floorUsd) { this.floor = floorUsd; this.sizes = []; this.prints = []; this.cur = null; this.limit = floorUsd }

  push(x) {
    const usd = x.p * x.q
    if (this.cur && this.cur.t === x.t && this.cur.buy === x.buy) { this.cur.usd += usd; this.cur.q += x.q; this.cur.p = x.p; return }
    this.flush()
    this.cur = { t: x.t, p: x.p, q: x.q, usd, buy: x.buy }
  }

  flush() {
    const o = this.cur
    if (!o) return
    this.cur = null
    this.sizes.push(o.usd)
    if (this.sizes.length > 6000) this.sizes.splice(0, 2000)
    if (this.sizes.length % 250 === 0) {
      const s = [...this.sizes].sort((a, b) => a - b)
      this.limit = Math.max(this.floor, s[Math.floor(s.length * 0.995)])
    }
    if (o.usd >= this.limit) { this.prints.push(o); if (this.prints.length > 200) this.prints.shift() }
  }
}

// Order book: who is heavier within `pct` of mid, and the biggest resting order on each side.
export function readBook({ bids, asks }, pct = 0.002) {
  if (!bids?.length || !asks?.length) return null
  const num = (r) => ({ p: +r[0], usd: r[0] * r[1] })
  const B = bids.map(num), A = asks.map(num), mid = (B[0].p + A[0].p) / 2
  // The API returns a fixed number of rows, so compare only the depth both sides cover.
  const reach = Math.min(pct, 1 - B.at(-1).p / mid, A.at(-1).p / mid - 1)
  const inB = B.filter(r => 1 - r.p / mid <= reach), inA = A.filter(r => r.p / mid - 1 <= reach)
  const sum = (xs) => xs.reduce((s, r) => s + r.usd, 0), max = (xs) => xs.reduce((m, r) => (!m || r.usd > m.usd ? r : m), null)
  const b = sum(inB), a = sum(inA)
  return { mid, reach, bid: b, ask: a, skew: a + b ? (b - a) / (a + b) : 0, bigBid: max(inB), bigAsk: max(inA) }
}

// Price and open interest together say whether positions are being opened or closed.
export function positionFlow(k, oi) {
  if (!oi || oi.length < 2 || !k.length) return null
  const a = oi.at(-5) ?? oi[0], b = oi.at(-1)
  const from = k.findLast(c => c.t <= a.t), to = k.findLast(c => c.t <= b.t)
  if (!from || !to || from === to || !a.v) return null
  const oiPct = (b.v / a.v - 1) * 100, up = to.c >= from.c
  const label = Math.abs(oiPct) < 0.15 ? 'Positions flat' : oiPct > 0 ? (up ? 'New longs opening' : 'New shorts opening') : (up ? 'Shorts closing' : 'Longs closing')
  return { oiPct, up, label, hours: (b.t - a.t) / 3.6e6 }
}
