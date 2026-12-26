import { useState, useEffect, useRef } from 'react'
import { Columns2, Trash2, Save, Square } from 'lucide-react'
import { deskById } from '../desks'
import { PRESETS } from '../lib/workspace'

const names = (l) => l.desks.map(d => deskById(d).label).join(' + ')

// Miniature of the split, drawn at the layout's real proportions.
const Glyph = ({ ratio }) => (
  <span className="nx-layout-glyph" aria-hidden="true"><i style={{ flexGrow: ratio }} /><i style={{ flexGrow: 1 - ratio }} /></span>
)

export default function LayoutMenu({ ws, onSplit }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const root = useRef(null)
  const trigger = useRef(null)

  useEffect(() => {
    if (!open) return
    const away = (e) => { if (!root.current?.contains(e.target)) setOpen(false) }
    const esc = (e) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    const blur = () => setOpen(false) // a click inside an embedded chart only shows up as a blur
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    window.addEventListener('blur', blur)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
      window.removeEventListener('blur', blur)
    }
  }, [open])

  const isCurrent = (l) => l.desks.join('+') === ws.desks.join('+') && Math.abs(l.ratio - ws.ratio) < 0.005
  const apply = (l) => { ws.applyLayout(l); setOpen(false); trigger.current?.focus() }
  const typed = name.trim()
  const exists = ws.layouts.some(l => l.name.toLowerCase() === typed.toLowerCase())

  const save = (e) => {
    e.preventDefault()
    if (!typed) return
    if (ws.saveLayout(typed)) { setNote(`Saved “${typed}”`); setName('') }
    else setNote('This browser is blocking storage, so the layout was not saved.')
  }
  const remove = (l) => setNote(ws.deleteLayout(l.name) ? `Deleted “${l.name}”` : 'This browser is blocking storage, so nothing was deleted.')

  const row = (l) => (
    <button className="nx-layout-row" onClick={() => apply(l)} aria-current={isCurrent(l) ? 'true' : undefined}>
      <Glyph ratio={l.ratio} />
      <span><b>{l.name}</b><small>{names(l)}</small></span>
    </button>
  )

  return (
    <div className="nx-layouts" ref={root}>
      <button ref={trigger} className="btn-ghost nx-layout-btn" aria-expanded={open} aria-controls="nx-layout-pop"
        aria-label="Layouts" title="Split view and saved layouts" onClick={() => { setNote(''); setOpen(o => !o) }}>
        <Columns2 size={14} /><span>Layouts</span>
      </button>
      {open && (
        <div className="nx-layout-pop" id="nx-layout-pop" role="group" aria-label="Layouts">
          <button className="nx-layout-row" onClick={() => { setOpen(false); if (ws.split) ws.close(ws.desks.find(d => d !== ws.focused)); else onSplit() }}>
            {ws.split ? <Square size={16} aria-hidden="true" /> : <Columns2 size={16} aria-hidden="true" />}
            <span><b>{ws.split ? 'Back to one desk' : 'Split view'}</b>
              <small>{ws.split ? `Keep ${deskById(ws.focused).label}` : 'Choose a second desk to open beside this one'}</small></span>
            <span className="nx-kbd">Ctrl \</span>
          </button>

          <h3>Saved</h3>
          {ws.layouts.length === 0 && <p>{ws.split ? 'Name this split below to keep it.' : 'Open a split, then save it here.'}</p>}
          {ws.layouts.map(l => (
            <div className="nx-layout-saved" key={l.name}>
              {row(l)}
              <button className="nx-icon-btn" onClick={() => remove(l)} aria-label={`Delete layout ${l.name}`} title="Delete layout"><Trash2 size={14} /></button>
            </div>
          ))}
          {ws.split && (
            <form className="nx-layout-save" onSubmit={save}>
              <input className="input-field" value={name} maxLength={40} onChange={e => { setName(e.target.value); setNote('') }}
                placeholder="Name this layout" aria-label="Layout name" />
              <button className="btn-primary" type="submit" disabled={!typed}><Save size={13} />{exists ? 'Replace' : 'Save'}</button>
            </form>
          )}
          <p role="status" className="nx-layout-note">{note}</p>

          <h3>Starting points</h3>
          {PRESETS.map(l => <div key={l.name}>{row(l)}</div>)}
        </div>
      )}
    </div>
  )
}
