// Where independent reads agree. Each item is { price | lo+hi, family, label }.
// A zone is ranked by how many different FAMILIES meet there, never by item count alone:
// three order blocks on top of each other are still one kind of evidence.
export function confluence(items, spot, atr, { reach = 8, half = 0.4, max = 7 } = {}) {
  if (!(atr > 0)) return []
  const near = items.map(x => ({ ...x, lo: x.lo ?? x.price, hi: x.hi ?? x.price }))
    .filter(x => Number.isFinite(x.lo) && x.hi >= spot - reach * atr && x.lo <= spot + reach * atr)
  const seeds = near.map(x => x.price ?? (x.lo + x.hi) / 2)
  const zones = seeds.map(p => {
    const lo = p - half * atr, hi = p + half * atr
    const hit = near.filter(x => x.hi >= lo && x.lo <= hi)
    const seen = new Set()
    const unique = hit.filter(x => !seen.has(x.label) && seen.add(x.label))
    return { price: p, lo, hi, items: unique, families: [...new Set(unique.map(x => x.family))] }
  }).sort((a, b) => b.families.length - a.families.length || b.items.length - a.items.length || Math.abs(a.price - spot) - Math.abs(b.price - spot))
  const out = []
  for (const z of zones) {
    if (z.families.length < 2) break
    if (out.every(o => z.lo > o.hi || z.hi < o.lo)) out.push(z)
    if (out.length === max) break
  }
  return out.map(z => ({ ...z, distPct: (z.price / spot - 1) * 100 }))
}
