import { useEffect, useRef } from 'react'
import { ASPECT, BODY, COLUMNS, RUNS } from '../lib/nexusCandles'

const GOLD_TO_GREEN = [[0, '#eba93a'], [0.3, '#ebc864'], [0.62, '#8fd383'], [1, '#2cc78b']]
const CHART_MS = 1150 // the opening price chart holds this long before it becomes the word
const SCENE_MS = 3000 // full length, from empty water to the finished word
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

function seeded(seed) {
  let s = seed
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
}

// One opening candle per column, walking like a price chart.
function openingChart() {
  const rnd = seeded(48271)
  let p = 0.72
  return Array.from({ length: COLUMNS }, (_, i) => {
    const trend = 0.78 - 0.56 * (i / COLUMNS) + 0.13 * Math.sin(i * 0.33)
    const next = clamp(p + (trend - p) * 0.35 + (rnd() - 0.5) * 0.17, 0.06, 0.94)
    const c = [Math.min(p, next) - 0.015, Math.max(p, next) + 0.015, 0.5 + rnd() * 0.5, 0.5 + rnd() * 0.5]
    p = next
    return c
  })
}

export default function FooterScene() {
  const ref = useRef(null)

  useEffect(() => {
    const cv = ref.current
    const host = cv.parentElement
    const cx = cv.getContext('2d')
    const land = document.createElement('canvas') // the word alone, reused for its reflection
    const lx = land.getContext('2d')
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const chart = openingChart()
    const bars = RUNS.map(([col, x, top, bottom, up, down]) => ({ col, x, top, bottom, up, down, a: chart[col][0], b: chart[col][1], va: 0, vb: 0, lift: 0 }))
    const pointer = { x: -9999, on: false }
    const waves = []
    let m = null, raf = 0, clock = 0, last = 0, seen = false, drawn = false

    function measure() {
      const W = cv.clientWidth, dpr = Math.min(window.devicePixelRatio || 1, 2)
      const phone = W < 640
      const w = Math.min(W - (phone ? 32 : 48), 1240)
      const h = w * ASPECT * (phone ? 1.75 : 1)
      const head = Math.max(h * 0.34, 64)
      const size = w * 0.0515
      const base = head + h + size * 2.1
      const H = Math.round(base + Math.max(h * 0.72, 170))
      cv.style.height = `${H}px`
      for (const c of [cv, land]) { c.width = Math.round(W * dpr); c.height = Math.round((c === cv ? H : base) * dpr) }
      const x0 = (W - w) / 2
      const hue = lx.createLinearGradient(x0, 0, x0 + w, 0)
      GOLD_TO_GREEN.forEach(s => hue.addColorStop(...s))
      const shade = lx.createLinearGradient(0, head, 0, head + h)
      shade.addColorStop(0, 'rgba(255,255,255,.62)'); shade.addColorStop(0.4, 'rgba(255,255,255,0)')
      shade.addColorStop(0.55, 'rgba(4,20,13,0)'); shade.addColorStop(1, 'rgba(4,20,13,.42)')
      m = { W, H, w, h, head, base, size, x0, dpr, hue, shade }
    }

    // How far into the scene the page is scrolled, in scene time.
    function scrolledTo() {
      const shown = (window.innerHeight - cv.getBoundingClientRect().top) / m.H
      return clamp((shown - 0.3) / 0.6, 0, 1) * SCENE_MS
    }

    // Off screen, everything returns to the opening chart so the next visit plays from the start.
    function rewind() {
      clock = 0
      waves.length = 0
      for (const b of bars) { b.a = chart[b.col][0]; b.b = chart[b.col][1]; b.va = b.vb = 0 }
    }

    function step(t, dt, age) {
      for (const b of bars) {
        const px = m.x0 + (b.x + BODY / 2) * m.w
        const open = !still && age < CHART_MS + b.col * 17
        let A = open ? chart[b.col][0] : b.top, B = open ? chart[b.col][1] : b.bottom
        let lift = 0
        if (!open && !still) {
          const near = pointer.on ? clamp(1 - Math.abs(px - pointer.x) / (m.w * 0.13), 0, 1) : 0
          lift = near * near * (3 - 2 * near) * 0.2
          for (const v of waves) lift += 0.24 * Math.exp(-(((Math.abs(px - v.x) - (t - v.t) * m.w * 0.0009) / (m.w * 0.035)) ** 2)) * Math.exp(-(t - v.t) / 900)
          const live = 0.007 * Math.sin(t * 0.0021 + b.col * 1.7)
          A += live - lift; B += -live - lift
        }
        b.lift = lift
        if (still) { b.a = A; b.b = B; continue }
        b.va += ((A - b.a) * 120 - b.va * 14) * dt; b.vb += ((B - b.b) * 120 - b.vb * 14) * dt
        b.a += b.va * dt; b.b += b.vb * dt
      }
      while (waves.length && t - waves[0].t > 3000) waves.shift()
    }

    function drawWord(age) {
      const { W, w, h, head, base, size, x0, dpr, hue, shade } = m
      lx.setTransform(dpr, 0, 0, dpr, 0, 0)
      lx.clearRect(0, 0, W, base)
      const bw = BODY * w, ww = Math.max(1, bw * 0.13)
      const p = new Path2D()
      for (const b of bars) {
        if (!still && age < b.col * 13) continue
        const x = x0 + b.x * w, y = head + b.a * h, bh = Math.max(2, (b.b - b.a) * h)
        p.roundRect(x, y, bw, bh, Math.min(bw * 0.18, bh / 2))
        const wick = h * (0.045 + b.lift * 0.35)
        if (b.up) p.rect(x + bw / 2 - ww / 2, y - wick * chart[b.col][2] * 1.3, ww, wick * chart[b.col][2] * 1.3 + 2)
        if (b.down) p.rect(x + bw / 2 - ww / 2, y + bh - 2, ww, wick * chart[b.col][3] * 1.3 + 2)
      }
      lx.fillStyle = hue; lx.fill(p)
      lx.fillStyle = shade; lx.fill(p)

      // QUANT TERMINAL, spaced to exactly the width of the word above it.
      const text = 'QUANT TERMINAL'
      const show = still ? 1 : clamp((age - CHART_MS - 900) / 900, 0, 1)
      lx.font = `600 ${size}px 'Geist Variable', system-ui, sans-serif`
      lx.textBaseline = 'alphabetic'
      const widths = [...text].map(c => lx.measureText(c).width)
      const gap = (w - widths.reduce((s, v) => s + v, 0)) / (text.length - 1)
      lx.fillStyle = hue
      let x = x0
      ;[...text].forEach((c, i) => {
        const k = clamp(show * 2.2 - i / text.length * 1.2, 0, 1)
        lx.globalAlpha = k
        lx.fillText(c, x, base - size * 0.62 + (1 - k) * size * 0.5)
        x += widths[i] + gap
      })
      lx.globalAlpha = 1
    }

    function draw(t, age) {
      const { W, H, w, h, base, x0, dpr } = m
      drawWord(age)
      cx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cx.clearRect(0, 0, W, H)

      // Light on the horizon, gold to the left and emerald to the right.
      const dawn = still ? 1 : clamp(age / 2600, 0, 1)
      for (const [at, color] of [[0.3, '232,166,58'], [0.74, '38,170,118']]) {
        const ry = base * 0.98
        cx.save()
        cx.translate(x0 + w * at, base); cx.scale(w * 0.56 / ry, 1)
        const g = cx.createRadialGradient(0, 0, 0, 0, 0, ry)
        g.addColorStop(0, `rgba(${color},${0.36 * dawn})`); g.addColorStop(0.45, `rgba(${color},${0.12 * dawn})`); g.addColorStop(1, `rgba(${color},0)`)
        cx.fillStyle = g
        cx.fillRect(-ry, -ry, ry * 2, ry)
        cx.scale(1, 0.55); cx.globalAlpha = 0.55
        cx.fillRect(-ry, 0, ry * 2, ry)
        cx.restore()
      }

      cx.drawImage(land, 0, 0, W, base)

      // The reflection: thin strips of the word, mirrored and shifted by the ripples.
      const depth = H - base, strip = 3
      for (let y = 0; y < depth; y += strip) {
        const q = y / depth
        const from = base - (y + strip) * (h * 1.32 / depth)
        if (from < 0) break
        const sway = still ? Math.sin(y * 0.35) * 2 * q : (Math.sin(y * 0.16 - t * 0.0023) * 5 + Math.sin(y * 0.41 + t * 0.0031) * 2.5) * (0.15 + q)
        cx.globalAlpha = 0.5 * (1 - q) ** 1.5
        cx.drawImage(land, 0, from * dpr, land.width, strip * (h * 1.32 / depth) * dpr, sway, base + y, W, strip + 0.5)
      }
      cx.globalAlpha = 1

      const line = cx.createLinearGradient(0, 0, W, 0)
      line.addColorStop(0, 'rgba(240,200,104,0)'); line.addColorStop(0.3, 'rgba(255,226,150,.95)'); line.addColorStop(0.72, 'rgba(110,226,170,.85)'); line.addColorStop(1, 'rgba(47,196,138,0)')
      const reach = W * (still ? 1 : 1 - (1 - clamp(age / 1200, 0, 1)) ** 3)
      cx.fillStyle = line
      cx.fillRect((W - reach) / 2, base - 0.75, reach, 1.5)
    }

    function frame(t) {
      raf = 0
      const dt = clamp((t - last) / 1000, 0, 0.033)
      last = t
      // The clock chases the scroll position at a limited speed, in both directions, so a fast flick still plays.
      clock += clamp(scrolledTo() - clock, -dt * 1700, dt * 1200)
      step(t, dt / 2, clock)
      step(t, dt / 2, clock)
      draw(t, clock)
      drawn = true
      if (seen && !still) raf = requestAnimationFrame(frame)
    }
    const wake = () => { if (!raf) raf = requestAnimationFrame(frame) }

    const onMove = (e) => { if (e.pointerType === 'touch') return; pointer.x = e.clientX - cv.getBoundingClientRect().left; pointer.on = true }
    const onLeave = () => { pointer.on = false }
    const onDown = (e) => { waves.push({ x: e.clientX - cv.getBoundingClientRect().left, t: performance.now() }); if (waves.length > 4) waves.shift() }
    measure()
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) { last = performance.now(); wake() } else rewind() })
    io.observe(cv)
    let width = cv.clientWidth
    const ro = new ResizeObserver(() => { if (cv.clientWidth !== width) { width = cv.clientWidth; measure(); if (drawn) wake() } })
    ro.observe(host)
    document.fonts?.load("600 40px 'Geist Variable'").then(() => { if (drawn) wake() }).catch(() => {})
    host.addEventListener('pointermove', onMove); host.addEventListener('pointerleave', onLeave); host.addEventListener('pointerdown', onDown)
    return () => {
      cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      host.removeEventListener('pointermove', onMove); host.removeEventListener('pointerleave', onLeave); host.removeEventListener('pointerdown', onDown)
    }
  }, [])

  return <canvas ref={ref} className="lp-scene" role="img" aria-label="Nexus Quant Terminal" />
}
