import test from 'node:test'
import assert from 'node:assert/strict'
import { swings, structure, fairValueGaps, trackZone, equalLevels, dealingRange, killzoneAt, analyse } from '../src/lib/flow/smc.js'
import { MinuteTape, PrintWatch, unusualCandles, absorption, readBook, positionFlow, niceStep } from '../src/lib/flow/orderflow.js'
import { confluence } from '../src/lib/flow/confluence.js'

const C = (o, h, l, c, x = {}) => ({ o, h, l, c, v: 10, b: 5, q: 1000, n: 10, ...x })
const at = (rows) => rows.map((r, i) => ({ t: i * 60000, ...r }))
// Random walk with a fixed seed.
const walk = (n, seed = 7) => { let s = seed, p = 100; const r = () => (s = (s * 16807) % 2147483647) / 2147483647
  return at(Array.from({ length: n }, () => { const o = p; p += (r() - 0.5) * 2; return C(o, Math.max(o, p) + r(), Math.min(o, p) - r(), p) })) }

test('a swing needs confirmation on both sides', () => {
  const k = at([1, 2, 3, 2, 1].map(x => C(x, x + 0.5, x - 0.5, x)))
  assert.deepEqual(swings(k, 2).map(s => [s.i, s.type, s.known]), [[2, 'high', 4]])
  assert.equal(swings(k.slice(0, 4), 2).length, 0)
})

test('nothing repaints: past breaks, blocks and sweeps never change as candles arrive', () => {
  const k = walk(400), full = structure(k)
  for (const cut of [120, 233, 350]) {
    const part = structure(k.slice(0, cut))
    assert.deepEqual(part.breaks, full.breaks.filter(b => b.i < cut))
    assert.deepEqual(part.sweeps, full.sweeps.filter(b => b.i < cut))
    assert.deepEqual(part.blocks, full.blocks.filter(b => b.born < cut))
  }
  assert.ok(full.breaks.length > 5 && full.sweeps.length > 3)
})

test('first reversal of trend is a CHoCH, continuation a BOS', () => {
  const { breaks } = structure(walk(600))
  breaks.forEach((b, i) => { if (i) assert.equal(b.kind, breaks[i - 1].dir === b.dir ? 'BOS' : 'CHoCH') })
})

test('fair value gap bounds', () => {
  const k = at([C(1, 2, 1, 2), C(2, 5, 2, 5), C(5, 6, 4, 6)])
  assert.deepEqual(fairValueGaps(k).map(g => [g.dir, g.lo, g.hi, g.born]), [[1, 2, 4, 2]])
})

test('zone outcome: held, failed, untested', () => {
  const z = { dir: 1, lo: 10, hi: 11, born: 0 }, first = C(12, 13, 12, 12)
  assert.equal(trackZone(z, [first, C(12, 12, 10.5, 11.5), C(11.5, 13.5, 11, 13)], 2).result, 'held')
  assert.equal(trackZone(z, [first, C(12, 12, 9, 9.5)], 2).result, 'failed')
  // A touch and a big high inside one candle is ambiguous, so it is not scored.
  assert.equal(trackZone(z, [first, C(12, 15, 10.5, 14)], 2).result, null)
  const never = trackZone(z, [first, C(12, 13, 12, 13)], 2)
  assert.deepEqual([never.touched, never.result], [null, null])
})

test('equal highs cluster and dealing range entry zone', () => {
  const eq = equalLevels({ high: [{ i: 1, price: 10 }, { i: 5, price: 10.05 }, { i: 9, price: 12 }], low: [] }, 0.1)
  assert.deepEqual(eq.map(e => [e.price, e.count]), [[10.05, 2]])
  const r = dealingRange([{ i: 1, type: 'low', price: 100 }, { i: 9, type: 'high', price: 200 }])
  assert.equal(r.mid, 150)
  assert.ok(Math.abs(r.ote.lo - 121) < 1e-9 && Math.abs(r.ote.hi - 138) < 1e-9)
})

test('kill zones follow New York time through daylight saving', () => {
  assert.equal(killzoneAt(Date.UTC(2026, 0, 15, 12, 30)), 'New York') // 07:30 EST
  assert.equal(killzoneAt(Date.UTC(2026, 6, 15, 11, 30)), 'New York') // 07:30 EDT
  assert.equal(killzoneAt(Date.UTC(2026, 0, 15, 11, 30)), null)
  assert.equal(killzoneAt(Date.UTC(2026, 11, 26, 9, 0)), null)       // Saturday
  assert.equal(killzoneAt(Date.UTC(2026, 11, 28, 1, 30)), 'Asia')    // Sunday 20:30 in New York
})

test('minute tape conserves volume and marks exact minutes', () => {
  const t = new MinuteTape(1)
  t.bar({ t: 0, h: 104, l: 100, v: 10, b: 4 })
  t.trade({ t: 90000, p: 100, q: 1, buy: true })                      // partial first minute: ignored
  t.trade({ t: 121000, p: 101, q: 3, buy: true }); t.trade({ t: 122000, p: 100.5, q: 2, buy: false })
  t.bar({ t: 120000, h: 200, l: 100, v: 99, b: 1 })                   // must not overwrite exact data
  const p = t.profile(0, 180000)
  const sum = (f) => p.rows.reduce((s, r) => s + r[f], 0)
  assert.ok(Math.abs(sum('buy') - 7) < 1e-9 && Math.abs(sum('sell') - 8) < 1e-9)
  assert.deepEqual([p.minutes, p.exact], [2, 1])
  const wide = t.profile(0, 180000, 5)
  assert.ok(Math.abs(wide.rows.reduce((s, r) => s + r.buy + r.sell, 0) - 15) < 1e-9)
})

test('fills of one order are merged before judging size', () => {
  const w = new PrintWatch(1000)
  for (let i = 0; i < 4; i++) w.push({ t: 5, p: 100, q: 3, buy: true })
  w.push({ t: 6, p: 100, q: 3, buy: true }); w.flush()
  assert.deepEqual(w.prints.map(p => p.usd), [1200])
})

test('unusual size needs volume and trade size together', () => {
  const base = at(Array.from({ length: 40 }, () => C(1, 2, 0, 1)))
  assert.equal(unusualCandles([...base, C(1, 2, 0, 1, { q: 5000, n: 50 })]).length, 0)
  assert.equal(unusualCandles([...base, C(1, 2, 0, 1, { q: 5000, n: 10, b: 8 })])[0].dir, 1)
})

test('absorption: heavy selling that closes high', () => {
  const base = at(Array.from({ length: 40 }, () => C(1, 2, 0, 1)))
  const a = absorption([...base, C(1, 2, 0, 1.8, { q: 3000, b: 3 })])
  assert.deepEqual([a.length, a[0].dir, a[0].price], [1, 1, 0])
})

test('order book compares equal depth on both sides', () => {
  const b = readBook({ bids: [['99.9', '10'], ['99.8', '10']], asks: [['100.1', '10'], ['100.2', '10'], ['110', '999']] }, 0.01)
  assert.ok(Math.abs(b.skew) < 0.01)
})

test('position flow label', () => {
  const k = [{ t: 0, c: 100 }, { t: 1, c: 100 }, { t: 2, c: 90 }]
  assert.equal(positionFlow(k, [{ t: 0, v: 100 }, { t: 2, v: 105 }]).label, 'New shorts opening')
  assert.equal(positionFlow(k, [{ t: 0, v: 100 }, { t: 2, v: 95 }]).label, 'Longs closing')
})

test('confluence ranks families above repeats and needs at least two', () => {
  const z = confluence([
    { price: 105, family: 'Gamma', label: 'Call wall' }, { lo: 104.9, hi: 105.4, family: 'Structure', label: 'OB' },
    { price: 95, family: 'Structure', label: 'a' }, { price: 95.1, family: 'Structure', label: 'b' }, { price: 95.2, family: 'Structure', label: 'c' },
  ], 100, 1)
  assert.equal(z.length, 1)
  assert.deepEqual(z[0].families.sort(), ['Gamma', 'Structure'])
})

test('nice steps and an end-to-end pass', () => {
  assert.deepEqual([niceStep(0.13), niceStep(42), niceStep(8)], [0.1, 50, 10])
  const a = analyse(walk(500))
  assert.ok(a.atr > 0 && a.record.OB.held <= a.record.OB.tested && a.record.FVG.tested > 0)
})
