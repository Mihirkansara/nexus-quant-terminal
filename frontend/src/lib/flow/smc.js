// Smart Money Concepts / ICT structure, computed from closed candles only.
// Nothing here repaints: a swing exists only once `n` later candles confirm it, and every
// break, zone and sweep is dated at the candle that completed it.
// Candle: { t (ms), o, h, l, c }.

export function atr(k, period = 14) {
  if (k.length < 2) return 0
  const from = Math.max(1, k.length - period * 4)
  let v = null
  for (let i = from; i < k.length; i++) {
    const tr = Math.max(k[i].h - k[i].l, Math.abs(k[i].h - k[i - 1].c), Math.abs(k[i].l - k[i - 1].c))
    v = v === null ? tr : v + (tr - v) / period
  }
  return v
}

export function swings(k, n = 4) {
  const out = []
  for (let i = n; i < k.length - n; i++) {
    let hi = true, lo = true
    for (let j = 1; j <= n; j++) {
      // Strict on the left, loose on the right: a flat top counts once.
      if (k[i - j].h >= k[i].h || k[i + j].h > k[i].h) hi = false
      if (k[i - j].l <= k[i].l || k[i + j].l < k[i].l) lo = false
    }
    if (hi) out.push({ i, type: 'high', price: k[i].h, known: i + n })
    if (lo) out.push({ i, type: 'low', price: k[i].l, known: i + n })
  }
  return out
}

// Walk forward once: breaks of structure (BOS), changes of character (CHoCH), order blocks, sweeps.
export function structure(k, n = 4) {
  const sw = swings(k, n)
  const breaks = [], blocks = [], sweeps = []
  const open = { high: [], low: [] }
  let trend = 0, next = 0
  for (let i = 0; i < k.length; i++) {
    while (next < sw.length && sw[next].known < i) { open[sw[next].type].push(sw[next]); next++ }
    for (const [type, dir] of [['high', 1], ['low', -1]]) {
      const list = open[type]
      const last = list.at(-1)
      const beyond = (p, price) => dir * (p - price) > 0
      if (last && beyond(k[i].c, last.price)) {
        breaks.push({ i, from: last.i, price: last.price, dir, kind: trend === -dir ? 'CHoCH' : 'BOS' })
        trend = dir
        // Order block: the last opposing candle before the impulse that broke structure.
        for (let j = i - 1; j >= Math.max(last.i, i - 30); j--) {
          if (dir * (k[j].c - k[j].o) < 0) {
            if (!blocks.some(b => b.i === j && b.dir === dir)) blocks.push({ kind: 'OB', i: j, born: i, dir, lo: k[j].l, hi: k[j].h })
            break
          }
        }
        open[type] = list.filter(s => !beyond(k[i].c, s.price))
      } else {
        const wick = dir > 0 ? k[i].h : k[i].l
        const taken = list.filter(s => beyond(wick, s.price))
        if (taken.length) {
          sweeps.push({ i, dir: -dir, price: taken.at(-1).price, count: taken.length }) // taking highs is bearish, lows bullish
          open[type] = list.filter(s => !beyond(wick, s.price))
        }
      }
    }
  }
  return { trend, breaks, blocks, sweeps, swings: sw, resting: open }
}

export function fairValueGaps(k, minSize = 0) {
  const out = []
  for (let i = 1; i < k.length - 1; i++) {
    const a = k[i - 1], c = k[i + 1]
    if (c.l - a.h > minSize) out.push({ kind: 'FVG', i, born: i + 1, dir: 1, lo: a.h, hi: c.l })
    else if (a.l - c.h > minSize) out.push({ kind: 'FVG', i, born: i + 1, dir: -1, lo: c.h, hi: a.l })
  }
  return out
}

// What happened after a zone formed. `result` scores only the first retest:
// held = price then travelled `target` away before any close through the far side.
export function trackZone(z, k, target) {
  const near = z.dir > 0 ? z.hi : z.lo, far = z.dir > 0 ? z.lo : z.hi
  let touched = null, result = null, broken = null
  for (let i = z.born + 1; i < k.length; i++) {
    const wasTouched = touched !== null
    if (!wasTouched && z.dir * (near - (z.dir > 0 ? k[i].l : k[i].h)) >= 0) touched = i
    if (z.dir * (far - k[i].c) > 0) { broken = i; if (touched !== null && !result) result = 'failed'; break }
    // From the candle after the touch: inside one candle we cannot know which came first.
    if (wasTouched && !result && z.dir * ((z.dir > 0 ? k[i].h : k[i].l) - near) >= target) result = 'held'
  }
  return { ...z, touched, broken, result }
}

// Resting liquidity: untouched swing highs or lows stacked at almost the same price.
export function equalLevels(resting, tol) {
  const out = []
  for (const type of ['high', 'low']) {
    const s = [...resting[type]].sort((a, b) => a.price - b.price)
    for (let i = 0; i < s.length;) {
      let j = i + 1
      while (j < s.length && s[j].price - s[i].price <= tol) j++
      if (j - i >= 2) out.push({ type, count: j - i, price: type === 'high' ? s[j - 1].price : s[i].price, i: Math.min(...s.slice(i, j).map(x => x.i)) })
      i = j
    }
  }
  return out
}

// The current dealing range: the last confirmed swing leg, its midpoint and the 62–79 % entry zone.
export function dealingRange(sw) {
  const last = sw.at(-1)
  const prev = last && sw.findLast(s => s.type !== last.type && s.i <= last.i && s !== last)
  if (!prev) return null
  const hi = Math.max(last.price, prev.price), lo = Math.min(last.price, prev.price)
  if (!(hi > lo)) return null
  const dir = last.type === 'high' ? 1 : -1 // leg up → buy the pullback
  const at = (f) => last.price - dir * f * (hi - lo)
  return { hi, lo, mid: (hi + lo) / 2, dir, i: prev.i, ote: { lo: Math.min(at(0.62), at(0.79)), hi: Math.max(at(0.62), at(0.79)) } }
}

const nyHour = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: 'numeric', hourCycle: 'h23' })
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
// Asia opens the evening before in New York, so its week runs Sunday to Thursday.
const KILLZONES = [{ name: 'Asia', from: 20, to: 24, days: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu'] }, { name: 'London', from: 2, to: 5, days: WEEK }, { name: 'New York', from: 7, to: 10, days: WEEK }]
export const killzoneAt = (t) => {
  const p = Object.fromEntries(nyHour.formatToParts(t).map(x => [x.type, x.value])), h = Number(p.hour)
  return KILLZONES.find(z => h >= z.from && h < z.to && z.days.includes(p.weekday))?.name ?? null
}

export function killzones(k) {
  const out = []
  k.forEach((c, i) => {
    const name = killzoneAt(c.t), cur = out.at(-1)
    if (!name) return
    if (cur && cur.name === name && cur.to === i - 1) cur.to = i
    else out.push({ name, from: i, to: i })
  })
  return out
}

export function analyse(k) {
  const a = atr(k)
  const st = structure(k)
  const track = (z) => trackZone(z, k, a)
  const blocks = st.blocks.map(track)
  const gaps = fairValueGaps(k, a * 0.25).map(track)
  const score = (zs) => { const d = zs.filter(z => z.result); return { held: d.filter(z => z.result === 'held').length, tested: d.length } }
  return { atr: a, ...st, blocks, gaps, equal: equalLevels(st.resting, a * 0.15), range: dealingRange(st.swings),
    record: { OB: score(blocks), FVG: score(gaps) } }
}
