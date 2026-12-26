import { useEffect, useRef, useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { METHODS, ringPath, ringRadii } from '../lib/methods'
import { deskById } from '../desks'

const RADII = ringRadii()
const RINGS = METHODS.map((m, i) => [ringPath(m, RADII[i]), ringPath(m, RADII[i], -1)])
const VIEW = 310

// One seal, one ring per paper. It turns through the years by itself until the visitor takes over.
export default function MethodSeal({ onOpen }) {
  const [at, setAt] = useState(0)
  const root = useRef(null)
  const held = useRef(false)
  const m = METHODS[at], desk = deskById(m.desk)

  useEffect(() => {
    const el = root.current
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timer
    const seen = new IntersectionObserver(([e]) => {
      clearInterval(timer)
      if (!e.isIntersecting) return
      el.dataset.drawn = 'true'
      timer = setInterval(() => { if (!held.current) setAt(i => (i + 1) % METHODS.length) }, 2600)
    }, { threshold: 0.15 })
    seen.observe(el)
    return () => { seen.disconnect(); clearInterval(timer) }
  }, [])

  const choose = (i) => { held.current = true; setAt(i) }
  const nearest = (e) => {
    const b = e.currentTarget.getBoundingClientRect(), k = (2 * VIEW) / b.width
    const r = Math.hypot(e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2) * k
    if (r < 40 || r > VIEW) return
    choose(RADII.reduce((best, q, i) => (Math.abs(q - r) < Math.abs(RADII[best] - r) ? i : best), 0))
  }

  return (
    <div className="ms" ref={root}>
      <svg className="ms-seal" viewBox={`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`} fill="none" aria-hidden="true"
        onPointerMove={e => { if (e.pointerType !== 'touch') nearest(e) }} onPointerDown={nearest}>
        <circle r={VIEW - 4} className="ms-rim" />
        <circle r={VIEW - 9} className="ms-rim" />
        {RINGS.map((strands, i) => (
          <g key={i} className="ms-ring" data-on={i === at} style={{ '--i': i }}>
            {strands.map((d, j) => <path key={j} d={d} pathLength="1" />)}
          </g>
        ))}
        <text className="ms-year" y="10" textAnchor="middle">{m.year}</text>
        <text className="ms-count" y="34" textAnchor="middle">ring {at + 1} of {METHODS.length}</text>
      </svg>

      <div className="ms-side">
        <div className="ms-card">
          <h3>{m.what}</h3>
          <p className="ms-who">{m.who}, {m.year}</p>
          <p className="ms-formula">{m.formula}</p>
          <button type="button" className="btn-ghost" onClick={() => onOpen(m.desk)}>See it in {desk.label}<ArrowRight size={14} aria-hidden="true" /></button>
        </div>
        <ol className="ms-list">
          {METHODS.map((q, i) => (
            <li key={q.who}>
              <button type="button" aria-pressed={i === at} onClick={() => choose(i)} onFocus={e => { if (e.target.matches(':focus-visible')) choose(i) }}
                onPointerEnter={e => { if (e.pointerType !== 'touch') choose(i) }}>
                <span>{q.year}</span>{q.who}
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  )
}
