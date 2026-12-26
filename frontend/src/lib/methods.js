// The papers behind the desks, oldest first. `wave(t, i, n)` is the signature of the model:
// how far the paper's ring on the Method Seal swings at angle t, roughly in [-1, 1].
const { abs, cos, sin, sign, sqrt, exp, PI } = Math
const jump = (t, at) => at.reduce((s, [a, d]) => s + (t > a ? d : 0), 0)
const clip = (v, a) => Math.min(a, Math.max(-a, v))
const turn = (t, k) => ((t * k) / (2 * PI)) % 1 // position inside the current one of k repeats
const spikes = (t, at) => at.reduce((s, a) => s + exp(-(((t - a) / 0.035) ** 2)), 0)

export const METHODS = [
  { who: 'Merton', year: 1976, what: 'Jump-diffusion', formula: 'dS/S = (μ − λk)dt + σdW + (J − 1)dN', desk: 'jumps', wave: t => 0.25 * sin(24 * t) + jump(t, [[1, 0.9], [2.4, -1.5], [3.9, 1.3], [5.3, -0.7]]) },
  { who: 'Garman & Kohlhagen', year: 1983, what: 'FX option pricing and Greeks', formula: 'C = Se⁻ᑫᵀN(d₁) − Ke⁻ʳᵀN(d₂)', desk: 'greeks', wave: t => 0.8 * cos(12 * t) },
  { who: 'Leland', year: 1985, what: 'Hedging with transaction costs', formula: 'σ̂² = σ²(1 + √(2/π) · k / σ√Δt)', desk: 'hedgelab', wave: t => 1.6 * turn(t, 28) - 0.8 },
  { who: 'Burghardt & Lane', year: 1990, what: 'Realised-volatility cone', formula: 'cone(τ) = quantiles of σ over τ days', desk: 'vollab', wave: t => cos(40 * t) * (0.15 + 0.85 * abs(cos(t * 2))) },
  { who: 'Glosten, Jagannathan & Runkle', year: 1993, what: 'GJR-GARCH', formula: 'σₜ² = ω + (α + γ·I)ε² + βσ²', desk: 'volforecast', wave: t => { const s = sin(18 * t); return s < 0 ? 1.1 * s : 0.35 * s } },
  { who: 'Kupiec', year: 1995, what: 'VaR backtest, proportion of failures', formula: 'LR = −2 ln( L(p) / L(x/n) )', desk: 'risk', wave: t => 1.3 * spikes(t, [0.5, 1.35, 2.1, 3.2, 4.05, 4.9, 5.8]) - 0.3 },
  { who: 'Bates', year: 1996, what: 'Stochastic vol with jumps', formula: 'dv = κ(θ − v)dt + ξ√v dW,  plus J dN', desk: 'jumps', wave: t => 0.55 * sin(32 * t) * (1 + 0.8 * sin(3 * t)) + jump(t, [[1.6, 0.7], [3.3, -1.2], [5, 0.5]]) },
  { who: 'Broadie, Glasserman & Kou', year: 1997, what: 'Discrete barrier correction', formula: 'H′ = H·exp(±0.5826 σ√Δt)', desk: 'exotics', wave: t => (turn(t, 36) < 0.5 ? 0.6 : -0.6) },
  { who: 'Whalley & Wilmott', year: 1997, what: 'Optimal no-trade band', formula: 'Δ ± (3/2 · c S Γ² / γ)^⅓', desk: 'aihedger', wave: t => sign(sin(16 * t)) * abs(sin(16 * t)) ** (1 / 3) * 0.8 },
  { who: 'Christoffersen', year: 1998, what: 'Conditional coverage test', formula: 'LR꜀꜀ = LRᵤ꜀ + LRᵢₙ꜀', desk: 'risk', wave: t => 1.2 * spikes(t, [0.8, 0.93, 1.06, 3.3, 3.43, 3.56, 5.2, 5.33]) - 0.3 },
  { who: 'Barone-Adesi, Giannopoulos & Vosper', year: 1999, what: 'Filtered historical simulation', formula: 'r* = (ε / σ) · σₜ₊₁', desk: 'risk', wave: t => 0.6 * (sin(47 * t) + sin(71 * t + 1)) * (0.35 + 0.65 * sin(t * 1.5) ** 2) },
  { who: 'Hagan, Kumar, Lesniewski & Woodward', year: 2002, what: 'SABR', formula: 'dF = αFᵝ dW,  dα = να dZ', desk: 'smiledyn', wave: t => 5.6 * (turn(t, 14) - 0.55) ** 2 - 0.6 },
  { who: 'Gatheral', year: 2004, what: 'Raw SVI parameterisation', formula: 'w(k) = a + b(ρ(k − m) + √((k − m)² + s²))', desk: 'vollab', wave: t => { const k = turn(t, 20) * 2 - 1; return 1.7 * sqrt(k * k + 0.02) - 0.9 } },
  { who: 'Castagna & Mercurio', year: 2007, what: 'Vanna-volga smile', formula: 'σ(K) from ATM, 25Δ RR and 25Δ BF', desk: 'smile', wave: t => 0.6 * cos(24 * t) + 0.4 * cos(48 * t) },
  { who: 'Corsi', year: 2009, what: 'HAR-RV forecasting', formula: 'RV = β₀ + β₁RVᵈ + β₂RVʷ + β₃RVᵐ', desk: 'volforecast', wave: t => 0.35 * sin(66 * t) + 0.4 * sin(15 * t) + 0.4 * sin(3 * t) },
  { who: 'Buehler, Gonon, Teichmann & Wood', year: 2019, what: 'Deep hedging', formula: 'min ρ( −Z + (δ·S) − C(δ) )', desk: 'aihedger', wave: t => { const u = turn(t, 22); return 1.7 * Math.max(0, u - 0.3) + 0.9 * Math.max(0, 0.2 - u) * 4 - 0.7 } },
  { who: 'Imaki, Imajo, Ito, Minami & Nakagawa', year: 2021, what: 'No-transaction band network', formula: 'δ′ = clamp(δ, lower, upper)', desk: 'aihedger', wave: t => 1.7 * clip(sin(26 * t), 0.45) },
]

const INNER = 88, OUTER = 292, GAP = 10.5

// Ring spacing follows the calendar like a tree's growth rings, with a minimum gap so that
// neighbouring years stay apart.
export function ringRadii(years = METHODS.map(m => m.year)) {
  const from = years[0], to = years[years.length - 1], out = []
  for (const y of years) out.push(Math.max(INNER + (OUTER - INNER) * (y - from) / (to - from), out.length ? out[out.length - 1] + GAP : INNER))
  // The crowded nineties push outwards; pull back from the edge where that overshoots.
  for (let i = out.length - 1, max = OUTER; i >= 0; i--, max -= GAP) out[i] = Math.min(out[i], max)
  return out
}

// `side` -1 gives the mirrored strand that weaves with the first, as in banknote guilloche.
export function ringPath(method, radius, side = 1) {
  const n = 900
  let d = ''
  for (let i = 0; i < n; i++) {
    const t = (i / n) * 2 * PI
    const r = radius + side * 4.6 * clip(method.wave(t), 1.1), a = t - PI / 2
    d += (i ? 'L' : 'M') + (r * cos(a)).toFixed(1) + ' ' + (r * sin(a)).toFixed(1)
  }
  return d + 'Z'
}
