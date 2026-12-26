import { useEffect, useRef } from 'react'
import { DESKS, groupLabel } from '../desks'
import { deskArt } from '../lib/deskArt'

const NOTES = DESKS.map((d, i) => {
  const { line, fine, formula } = deskArt(d.id)
  return { ...d, serial: String(i + 1).padStart(3, '0'), line: line.join(''), fine: fine.join(''), formula }
})

function Face({ note, proof }) {
  return (
    <>
      <span className="ds-serial"><span>Nº {note.serial}</span><span>{groupLabel(note.group)}</span></span>
      <svg viewBox="0 0 200 100" aria-hidden="true" fill="none" strokeLinejoin="round" strokeLinecap="round">
        <path className="ds-fine" d={note.fine} />
        <path className="ds-line" d={note.line} pathLength="1" />
      </svg>
      <span className="ds-name">{note.label}</span>
      <span className="ds-meta"><span>{note.meta}</span>{proof && <i>{note.formula}</i>}</span>
    </>
  )
}

// An uncut sheet of notes, one per desk. A loupe enlarges the paper proof underneath: it follows the
// pointer or keyboard focus, and otherwise drifts across whatever part of the sheet is on screen.
export default function DeskSheet({ onOpen }) {
  const sheet = useRef(null)
  const aim = useRef(null)

  useEffect(() => {
    const el = sheet.current
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0, x = null, y = null
    const step = (now) => {
      const box = el.getBoundingClientRect()
      let to = aim.current
      if (!to) {
        const t = still ? 0 : now / 2600
        const top = Math.max(0, -box.top), bottom = Math.min(box.height, window.innerHeight - box.top)
        to = [box.width * (0.5 + 0.36 * Math.sin(t)), (top + bottom) / 2 + (bottom - top) * 0.2 * Math.sin(t * 0.7)]
      }
      const k = x === null || still ? 1 : aim.current ? 0.24 : 0.06
      x = x === null ? to[0] : x + (to[0] - x) * k
      y = y === null ? to[1] : y + (to[1] - y) * k
      el.style.setProperty('--mx', x.toFixed(1) + 'px')
      el.style.setProperty('--my', y.toFixed(1) + 'px')
      frame = requestAnimationFrame(step)
    }
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      if (e.isIntersecting) frame = requestAnimationFrame(step)
    })
    seen.observe(el)
    return () => { seen.disconnect(); cancelAnimationFrame(frame) }
  }, [])

  const follow = (e) => {
    if (e.pointerType === 'touch') return
    const box = sheet.current.getBoundingClientRect()
    aim.current = [e.clientX - box.left, e.clientY - box.top]
  }
  const focus = (e) => {
    if (!e.target.matches(':focus-visible')) return
    const box = sheet.current.getBoundingClientRect(), b = e.target.getBoundingClientRect()
    aim.current = [b.left + b.width / 2 - box.left, b.top + b.height / 2 - box.top]
  }
  const release = () => { aim.current = null }

  return (
    <div className="ds" ref={sheet} onPointerMove={follow} onPointerLeave={release} onFocus={focus} onBlur={release}>
      <ul className="ds-grid">
        {NOTES.map(n => <li key={n.id}><button type="button" className="ds-note" onClick={() => onOpen(n.id)}><Face note={n} /></button></li>)}
      </ul>
      <div className="ds-proof" aria-hidden="true">
        <div className="ds-grid">{NOTES.map(n => <div key={n.id}><div className="ds-note"><Face note={n} proof /></div></div>)}</div>
      </div>
      <div className="ds-loupe" aria-hidden="true" />
    </div>
  )
}
