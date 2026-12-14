// Pestañas compartidas: cambiar entre vistas de la misma pantalla. Se manejan con el mouse o con las flechas del teclado.
import type { ReactNode } from 'react'

export interface PestanaItem<K extends string> { key: K; label: ReactNode; /** Un número chico al lado (cuántos hay). */ count?: number | string; /** La explicación que sale al dejar el mouse encima. */ title?: string }

/** `children`: lo que va después de las pestañas en el mismo renglón (un ⓘ, un salto a otra pantalla): no entra en el recorrido de las flechas. */
export function Pestanas<K extends string>({ items, value, onChange, label, children }: { items: PestanaItem<K>[]; value: K; onChange: (k: K) => void; label?: string; children?: ReactNode }) {
  // con las flechas cambia la pestaña y el foco va con ella (antes el contorno quedaba en la pestaña vieja)
  const move = (dir: 1 | -1, en: HTMLElement) => {
    const i = (items.findIndex((x) => x.key === value) + dir + items.length) % items.length
    onChange(items[i].key)
    en.querySelectorAll<HTMLElement>('[role="tab"]')[i]?.focus()
  }
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={(e) => { if (!(e.target as HTMLElement).matches('[role="tab"]')) return; if (e.key === 'ArrowRight') { e.preventDefault(); move(1, e.currentTarget) } else if (e.key === 'ArrowLeft') { e.preventDefault(); move(-1, e.currentTarget) } }}>
      {items.map((it) => (
        <button key={it.key} role="tab" aria-selected={it.key === value} tabIndex={it.key === value ? 0 : -1} className={`tab${it.key === value ? ' on' : ''}`} title={it.title} onClick={() => onChange(it.key)}>
          {it.label}{it.count != null && <span className="tab-count num">{it.count}</span>}
        </button>
      ))}
      {children}
    </div>
  )
}
