import { useEffect, useRef } from 'react'
import { DESKS, groupLabel } from '../desks'
import { deskArt } from '../lib/deskArt'

const ZOOM = 1.35 // matches the scale on .ds-proof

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
// On touch it is dragged like a real one: it stays where it is put, dragging to the edge of the screen
// scrolls, a flick still scrolls the page, and a tap opens the desk seen through the glass.
export default function DeskSheet({ onOpen }) {
  const sheet = useRef(null)
  const aim = useRef(null)

  useEffect(() => {
    const el = sheet.current
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0, x = null, y = null, held = null, placed = false
    const step = (now) => {
      const box = el.getBoundingClientRect()
      if (held) {
        const top = 130, bottom = window.innerHeight - 70
        const push = held.y < top && box.top < 80 ? held.y - top : held.y > bottom && box.bottom > window.innerHeight - 20 ? held.y - bottom : 0
        if (push && held.moved) window.scrollBy({ top: Math.max(-14, Math.min(14, push * 0.2)), behavior: 'instant' })
        aim.current = [Math.max(0, Math.min(box.width, held.x + held.dx - box.left)), Math.max(0, Math.min(box.height, held.y + held.dy - box.top))]
      } else if (placed && aim.current && (box.top + aim.current[1] < 0 || box.top + aim.current[1] > window.innerHeight)) {
        aim.current = null; placed = false
      }
      let to = aim.current
      if (!to) {
        const t = still ? 0 : now / 2600
        const top = Math.max(0, -box.top), bottom = Math.min(box.height, window.innerHeight - box.top)
        to = [box.width * (0.5 + 0.36 * Math.sin(t)), (top + bottom) / 2 + (bottom - top) * 0.2 * Math.sin(t * 0.7)]
      }
      const lost = !aim.current && Math.abs(to[1] - y) > window.innerHeight // after a long scroll, do not crawl back
      const k = x === null || still || lost ? 1 : held ? 0.6 : aim.current ? 0.24 : 0.06
      x = x === null ? to[0] : x + (to[0] - x) * k
      y = y === null ? to[1] : y + (to[1] - y) * k
      el.style.setProperty('--mx', x.toFixed(1) + 'px')
      el.style.setProperty('--my', y.toFixed(1) + 'px')
      frame = requestAnimationFrame(step)
    }

    const grab = (e) => {
      if (e.touches.length > 1) { held = null; return }
      const t = e.touches[0], box = el.getBoundingClientRect()
      const cx = box.left + x, cy = box.top + y
      if (x === null || Math.hypot(t.clientX - cx, t.clientY - cy) > parseFloat(getComputedStyle(el).getPropertyValue('--loupe')) + 6) return
      e.preventDefault()
      held = { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, dx: cx - t.clientX, dy: cy - t.clientY, at: e.timeStamp, moved: false }
    }
    const drag = (e) => {
      if (!held) return
      if (e.cancelable) e.preventDefault()
      held.x = e.touches[0].clientX; held.y = e.touches[0].clientY
      if (Math.hypot(held.x - held.x0, held.y - held.y0) > 8) held.moved = true
    }
    const drop = (e) => {
      if (!held) return
      const h = held, mx = h.x - h.x0, my = h.y - h.y0
      held = null; placed = true
      if (e.type === 'touchcancel') return
      if (!h.moved) {
        const cx = h.x0 + h.dx, cy = h.y0 + h.dy
        document.elementsFromPoint(cx - h.dx / ZOOM, cy - h.dy / ZOOM).find(n => n.closest('button.ds-note'))?.closest('button.ds-note').click()
      } else if (e.timeStamp - h.at < 380 && Math.abs(my) > 40 && Math.abs(my) > (e.timeStamp - h.at) * 0.3 && Math.abs(my) > Math.abs(mx) * 1.5) {
        aim.current = null; placed = false
        window.scrollBy({ top: -my * 4, behavior: still ? 'instant' : 'smooth' })
      }
    }
    el.addEventListener('touchstart', grab, { passive: false })
    el.addEventListener('touchmove', drag, { passive: false })
    el.addEventListener('touchend', drop)
    el.addEventListener('touchcancel', drop)
    const seen = new IntersectionObserver(([e]) => {
      cancelAnimationFrame(frame)
      if (e.isIntersecting) frame = requestAnimationFrame(step)
    })
    seen.observe(el)
    return () => {
      seen.disconnect(); cancelAnimationFrame(frame)
      el.removeEventListener('touchstart', grab); el.removeEventListener('touchmove', drag)
      el.removeEventListener('touchend', drop); el.removeEventListener('touchcancel', drop)
    }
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
  const release = (e) => { if (e.pointerType !== 'touch') aim.current = null }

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
