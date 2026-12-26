// One small engraving per desk, computed from the maths the desk is about, on a 200 x 100 plate.
// `line` is the main ink, `fine` the lighter detail, `formula` is what the loupe reveals.
const W = 200, H = 100
const p = (pts) => pts.map(([x, y], i) => (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)).join('')
const range = (n) => Array.from({ length: n }, (_, i) => i)
const lerp = (a, b, t) => a + (b - a) * t
// f maps u in [0, 1] to a height in [0, 1], drawn inside the plate margins.
const curve = (f, n = 80, x0 = 10, x1 = 190) => p(range(n + 1).map(i => [lerp(x0, x1, i / n), 90 - 78 * f(i / n)]))
const bar = (x, y0, y1) => `M${x.toFixed(1)} ${y0.toFixed(1)}V${y1.toFixed(1)}`
const rule = (y, x0 = 10, x1 = 190) => `M${x0} ${y}H${x1}`
const box = (x, y, w, h) => `M${x.toFixed(1)} ${y.toFixed(1)}h${w.toFixed(1)}v${h.toFixed(1)}h${(-w).toFixed(1)}z`
const ring = (x, y, r) => `M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
const bell = (u, m = 0.5, s = 0.13) => Math.exp(-((u - m) ** 2) / (2 * s * s))
const cdf = (u, m = 0.5, s = 0.1) => 1 / (1 + Math.exp(-1.7 * (u - m) / s))
const svi = (k, a, b, r, m, s) => a + b * (r * (k - m) + Math.sqrt((k - m) ** 2 + s * s))
const clamp = (v) => Math.min(1, Math.max(0, v))

function random(seed) {
  let a = seed
  const next = () => { a = (a * 1664525 + 1013904223) % 4294967296; return a / 4294967296 }
  return { next, normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) }
}
function walk(seed, n, step, start = 0.5, drift = 0, pull = 0) {
  const r = random(seed); let v = start
  return range(n).map(() => { const out = v; v = clamp(v + drift + pull * (0.5 - v) + step * r.normal()); return out })
}
const path = (values, x0 = 10, x1 = 190) => p(values.map((v, i) => [lerp(x0, x1, i / (values.length - 1)), 90 - 78 * v]))
// Wireframe of z(u, v), both in [0, 1].
function mesh(z, nu = 18, nv = 8) {
  const at = (u, v) => [22 + u * 128 + v * 34, 88 - v * 34 - 46 * z(u, v)]
  return {
    line: range(nv + 1).map(j => p(range(nu * 2 + 1).map(i => at(i / nu / 2, j / nv)))),
    fine: range(nu + 1).map(i => p(range(nv + 1).map(j => at(i / nu, j / nv)))),
  }
}

// Candles from a random walk, scaled so every set fills the plate.
function candles(seed, n) {
  const r = random(seed); let v = 0
  const bars = range(n).map(() => {
    const o = v, c = v + 0.15 + r.normal(); v = c
    return { o, c, hi: Math.max(o, c) + 0.7 * r.next(), lo: Math.min(o, c) - 0.7 * r.next() }
  })
  const top = Math.max(...bars.map(q => q.hi)), low = Math.min(...bars.map(q => q.lo))
  const y = (q) => 10 + 78 * (top - q) / (top - low)
  return bars.map(({ o, c, hi, lo }, i) => {
    const x = lerp(16, 184, i / (n - 1)), a = y(Math.max(o, c)), z = y(Math.min(o, c))
    return { body: box(x - 2.8, a, 5.6, Math.max(1, z - a)), wick: bar(x, y(hi), a) + bar(x, z, y(lo)) }
  })
}

const ART = {
  greeks: () => ({ line: [curve(u => cdf(u))], fine: [curve(u => bell(u) * 0.9), curve(u => bell(u, 0.5, 0.2) * 0.62), curve(u => 0.5 - 0.42 * bell(u, 0.5, 0.11)), rule(90)], formula: 'Δ = e⁻qᵀ N(d₁)' }),
  breakeven: () => ({ line: [curve(u => Math.max(Math.abs(u - 0.5) - 0.12, 0) * 2.3 + 0.12)], fine: [rule(62), curve(u => 0.24 + 2.6 * (u - 0.5) ** 2), bar(66, 30, 90), bar(134, 30, 90), ring(66, 62, 3), ring(134, 62, 3)], formula: 'S* = K ± premium' }),
  scenarios: () => {
    const c = range(9).flatMap(i => range(5).map(j => ({ i, j, v: Math.abs(i - 4) / 4 * 0.75 + j / 4 * 0.25 })))
    return { line: c.filter(q => q.v > 0.12).map(q => { const s = 13 * q.v; return box(10 + q.i * 20 + 10 - s / 2, 6 + q.j * 18 + 9 - s / 2, s, s) }), fine: [...range(10).map(i => bar(10 + i * 20, 6, 96)), ...range(6).map(j => rule(6 + j * 18))], formula: 'ΔV = V(S+δ, σ+ν) − V(S, σ)' }
  },
  montecarlo: () => ({ line: [path(walk(11, 60, 0.032, 0.5), 10, 150), p(range(41).map(i => [150 + 38 * bell(i / 40, 0.5, 0.18), 12 + 78 * i / 40]))], fine: range(13).map(i => path(walk(100 + i * 37, 60, 0.032, 0.5), 10, 150)), formula: 'Sᴛ = S₀ exp((μ−½σ²)T + σ√T Z)' }),
  surfaces: () => ({ ...mesh((u, v) => bell(u, 0.5, 0.1 + 0.13 * v) * (1.05 - 0.6 * v)), formula: 'Γ = φ(d₁) / Sσ√T' }),
  vollab: () => ({ ...mesh((u, v) => (svi(u * 2 - 1, 0.02, 0.7, -0.25, 0.05, 0.2) - 0.1) * (1.25 - 0.85 * v)), formula: 'w = a + b(ρ(k−m) + √((k−m)²+s²))' }),
  volforecast: () => {
    const v = walk(77, 60, 0.07, 0.35, 0, 0.12)
    const fan = (s) => p([...range(13).map(i => [134 + i * 4.6, 90 - 78 * (0.42 + s * 0.3 * Math.sqrt(i / 12))])])
    return { line: [path(v, 10, 134), fan(0)], fine: [fan(0.45), fan(-0.45), fan(0.9), fan(-0.9), bar(134, 8, 92)], formula: 'RV = β₀ + β₁RVᵈ + β₂RVʷ + β₃RVᵐ' }
  },
  smile: () => { const f = u => 0.16 + 2.6 * (u - 0.54) ** 2 + 0.1 * (0.5 - u); return { line: [curve(f)], fine: [...[0.22, 0.52, 0.82].flatMap(u => [ring(10 + 180 * u, 90 - 78 * f(u), 3.4), bar(10 + 180 * u, 94 - 78 * f(u), 92)]), rule(92)], formula: 'σ(K) = Σ xᵢ(K) σᵢ' } },
  smiledyn: () => ({ line: [curve(u => 0.18 + 2.1 * (u - 0.5) ** 2 - 0.2 * (u - 0.5))], fine: [-3, -2, -1, 1, 2, 3].map(k => curve(u => 0.18 + 0.05 * Math.abs(k) + 2.1 * (u - 0.5 - k * 0.06) ** 2 - 0.2 * (u - 0.5))), formula: 'dF = σFᵝ dW,  dσ = νσ dZ' }),
  eventvol: () => ({ line: [curve(u => 0.2 + 0.68 * (u < 0.55 ? Math.exp((u - 0.55) * 7) : Math.exp((0.55 - u) * 14)), 160)], fine: [...range(19).map(i => bar(10 + i * 10, i % 7 > 4 ? 84 : 78, 90)), bar(109, 8, 90), rule(90)], formula: 'σ²T = σ₀²τ + σₑ²' }),
  variance: () => ({ line: range(23).map(i => { const u = i / 22; return bar(12 + i * 8, 90 - 78 * clamp(0.92 * bell(u, 0.46, 0.17) / (0.6 + u)), 90) }), fine: [curve(u => clamp(0.92 * bell(u, 0.46, 0.17) / (0.6 + u))), rule(90)], formula: 'K²ᵥₐᵣ = (2/T) ∫ Q(K)/K² dK' }),
  risk: () => ({ line: [curve(u => 0.92 * bell(u, 0.56, 0.15))], fine: [...range(15).map(i => { const u = i * 0.019; return bar(10 + 180 * u, 90 - 71.8 * bell(u, 0.56, 0.15), 90) }), bar(62, 24, 90), rule(90)], formula: 'ES = E[ L | L > VaR ]' }),
  margin: () => ({ line: range(16).map(i => { const h = [18, 26, 34, 47, 40, 30, 22, 16, 21, 33, 52, 74, 58, 41, 28, 20][i]; return box(13 + i * 11.1, 90 - h, 7, h) }), fine: [rule(16), rule(90), ring(138.6, 16, 3.2)], formula: 'M = worst of 16 scans' }),
  hedgelab: () => { const v = walk(5, 48, 0.055, 0.5); return { line: [path(v)], fine: [p(v.flatMap((q, i) => { const h = v[Math.floor(i / 4) * 4]; return [[10 + 180 * i / 47, 90 - 78 * h]] })), ...range(12).map(i => ring(10 + 180 * i * 4 / 47, 90 - 78 * v[i * 4], 2))], formula: 'P&L = ½ΓS²(σᵣ² − σᵢ²)dt' } },
  aihedger: () => { const L = [4, 6, 6, 3], at = (l, i) => [24 + l * 50, 50 + (i - (L[l] - 1) / 2) * 15]; return { line: L.flatMap((n, l) => range(n).map(i => ring(...at(l, i), 3.6))), fine: L.slice(0, 3).flatMap((n, l) => range(n).flatMap(i => range(L[l + 1]).map(j => p([at(l, i), at(l + 1, j)])))), formula: 'min CVaR(Z − Σ δ·dS)' } },
  exotics: () => { const v = walk(23, 70, 0.045, 0.3, 0.012), hit = v.findIndex(q => q > 0.78); const cut = hit > 0 ? hit : 69; const w = v.map(q => Math.min(q, 0.8)); return { line: [p(w.slice(0, cut + 1).map((q, i) => [10 + 180 * i / 69, 90 - 78 * q]))], fine: [rule(27.6), rule(24.6), p(w.slice(cut).map((q, i) => [10 + 180 * (cut + i) / 69, 90 - 78 * q])), ring(10 + 180 * cut / 69, 90 - 78 * w[cut], 4)], formula: 'H′ = H·exp(±0.5826 σ√Δt)' } },
  tarf: () => { const s = [0, 9, 20, 26, 38, 47, 62, 74]; return { line: [s.slice(1).map((h, i) => `${i ? '' : `M12 90`}V${90 - h}h23`).join('')], fine: [rule(16), rule(90), ...s.slice(1).map((h, i) => bar(12 + i * 23, 90 - h, 90)), ring(184, 16, 6), ring(184, 16, 2.4)], formula: 'Σ gains ≥ target → knocked out' } },
  jumps: () => { const v = walk(61, 90, 0.016, 0.72).map((q, i) => clamp(q - (i > 30 ? 0.3 : 0) + (i > 55 ? 0.16 : 0) - (i > 74 ? 0.32 : 0))); const seg = (a, b) => p(v.slice(a, b).map((q, i) => [10 + 180 * (a + i) / 89, 90 - 78 * q])); const j = (i) => bar(10 + 180 * (i + 0.5) / 89, 90 - 78 * v[i], 90 - 78 * v[i + 1]); return { line: [seg(0, 31), seg(31, 56), seg(56, 75), seg(75, 90)], fine: [j(30), j(55), j(74), rule(92)], formula: 'dS/S = μdt + σdW + J dN' } },
  flowmap: () => { const c = candles(9, 15); const r = random(4); return { line: c.map(q => q.body), fine: [...c.map(q => q.wick), ...range(9).map(i => { const w = 6 + 46 * bell(i / 8, 0.4, 0.22) * (0.6 + 0.4 * r.next()); return box(190 - w, 8 + i * 9.4, w, 6) }), rule(34), rule(70)], formula: 'delta = ask volume − bid volume' } },
  positioning: () => ({ line: range(21).map(i => { const u = i / 20, g = 34 * Math.sin((u - 0.42) * 5.4) * (0.5 + bell(u, 0.72, 0.08) + bell(u, 0.2, 0.07)); return bar(12 + i * 8.8, 50, 50 - g * 0.85) }), fine: [rule(50), bar(86, 10, 90), curve(u => 0.5 + 0.32 * Math.sin((u - 0.42) * 5.4))], formula: 'GEX = Σ Γ · OI · S² · 1%' }),
  rvscan: () => { const r = random(31), f = u => 0.25 + 1.9 * (u - 0.5) ** 2; return { line: range(17).map(i => { const u = 0.03 + i * 0.0587; return ring(10 + 180 * u, 90 - 78 * (f(u) + 0.07 * r.normal()), 2.3) }), fine: [curve(f), curve(u => f(u) + 0.12), curve(u => f(u) - 0.12), ring(140, 60, 14), p([[150, 70], [162, 82]])], formula: 'C − P = e⁻ʳᵀ(F − K)' } },
  xasset: () => { const a = walk(41, 60, 0.05, 0.62), b = a.map((q, i) => clamp(0.95 - q * 0.8 + 0.05 * Math.sin(i / 3))); return { line: [path(a)], fine: [path(b), ...range(20).map(i => bar(10 + 180 * i * 3 / 59, 90 - 78 * a[i * 3], 90 - 78 * b[i * 3]))], formula: 'V = S₁N(d₁) − S₂N(d₂)' } },
  signals: () => { const v = walk(88, 70, 0.075, 0.5, 0, 0.16); return { line: [path(v)], fine: [rule(28), rule(51), rule(74), ...v.flatMap((q, i) => (q > 0.79 || q < 0.21 ? [ring(10 + 180 * i / 69, 90 - 78 * q, 3)] : []))], formula: 'dx = θ(μ − x)dt + σdW' } },
  institutional: () => ({ line: range(12).map(i => { const h = 34 * Math.sin(i * 0.55 - 0.7) * (0.55 + i * 0.045); return box(13 + i * 15, h > 0 ? 50 - h : 50, 9, Math.abs(h) + 0.6) }), fine: [rule(50), curve(u => 0.5 - 0.36 * Math.sin(u * 11 * 0.55 - 0.7)), curve(u => 0.5 - 0.16 * Math.sin(u * 11 * 0.55 - 0.7))], formula: 'net = long − short' }),
  volume: () => ({ line: range(15).map(i => { const w = 24 + 142 * (0.85 * bell(i / 14, 0.42, 0.15) + 0.35 * bell(i / 14, 0.85, 0.09)); return rule(8 + i * 5.9, 10, Math.round(10 + w)) }), fine: [rule(22, 10, 190), rule(61, 10, 190), bar(10, 4, 94), path(walk(3, 50, 0.05, 0.55, 0, 0.1), 10, 190)], formula: 'POC = argmax V(price)' }),
  calendar: () => ({ line: [3, 9, 12, 18, 25].map(i => box(14 + (i % 7) * 25 + 5, 8 + Math.floor(i / 7) * 21 + 4, 13, 12)), fine: [...range(8).map(i => bar(12 + i * 25, 7, 91)), ...range(5).map(j => rule(7 + j * 21, 12, 187))], formula: 'surprise = actual − forecast' }),
  chart: () => { const c = candles(52, 19); return { line: c.map(q => q.body), fine: [...c.map(q => q.wick), rule(92), ...range(19).map(i => bar(16 + i * 9.33, 92, 97))], formula: 'open · high · low · close' } },
  newscenter: () => ({ line: [box(12, 8, 78, 40), `M100 10H188M100 20H188M100 30H170`], fine: [...range(5).flatMap(i => [rule(58 + i * 8, 12, 90 - (i === 4 ? 26 : 0)), rule(42 + i * 10, 100, 188 - (i * 17) % 40)]), p(walk(19, 24, 0.09, 0.4).map((q, i) => [16 + i * 3.05, 44 - 32 * q]))], formula: 'headline → Δσ' }),
  livefeeds: () => ({ line: [`M100 92V46`, ring(100, 42, 4), 'M88 92L100 50L112 92', 'M92 78H108'], fine: [14, 24, 34, 44, 54].flatMap(r => [-1, 1].map(s => p(range(17).map(i => { const a = (i / 16 - 0.5) * 1.5; return [100 + s * r * 1.5 * Math.cos(a), 42 + r * 0.95 * Math.sin(a)] })))), formula: 'bid · ask · last · 24h' }),
  worldmap: () => {
    const R = 42, at = (la, lo) => [100 + R * Math.cos(la) * Math.sin(lo), 50 - R * (Math.sin(la) * 0.94 - Math.cos(la) * Math.cos(lo) * 0.34)]
    const arc = (a, b) => p(range(21).map(i => { const t = i / 20, [x, y] = [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; const [px, py] = at(x, y); return [px, py - 15 * Math.sin(Math.PI * t)] }))
    return { line: [ring(100, 50, R), arc([0.2, -1], [0.75, 0.5]), arc([0.75, 0.5], [-0.3, 1]), arc([-0.5, -0.6], [0.2, -1])], fine: [...range(7).map(i => p(range(25).map(j => at(lerp(-1.5, 1.5, j / 24), -1.35 + i * 0.45)))), ...range(6).map(i => p(range(25).map(j => at(-1 + i * 0.4, lerp(-1.5, 1.5, j / 24)))))], formula: 'x = R cos φ cos λ' }
  },
}

const blank = { line: [rule(H / 2, 10, W - 10)], fine: [], formula: '' }
export const deskArt = (id) => ART[id]?.() ?? blank
