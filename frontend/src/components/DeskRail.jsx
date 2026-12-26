import { DESKS, DESK_GROUPS } from '../desks'

export default function DeskRail({ active, desks, onSelect }) {
  return (
    <nav className="nx-rail" aria-label="Desks">
      {DESK_GROUPS.map(g => (
        <div className="nx-rail-group" key={g.id}>
          <div className="nx-rail-label"><span>{g.label}</span></div>
          {DESKS.filter(d => d.group === g.id).map(d => {
            const Icon = d.icon
            return (
              <button key={d.id} className="nx-rail-item" onClick={e => onSelect(d.id, e.ctrlKey || e.metaKey)}
                aria-current={active === d.id ? 'page' : undefined} data-open={desks.includes(d.id)} title={`${d.label} (Ctrl+click to open beside)`}>
                <Icon size={15} strokeWidth={1.7} aria-hidden="true" />
                <span className="nx-rail-name">{d.label}</span>
              </button>
            )
          })}
        </div>
      ))}
    </nav>
  )
}
