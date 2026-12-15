// Las piezas de Configuración (14/12): el bloque de ajustes con su título y su ⓘ (lleva el ancla de siempre, `cfg-…`), cada
// categoría (se ve solo la elegida) y la lista de categorías que va en la barra lateral cuando estás en Configuración.
import type { ReactNode } from 'react'
import { Info } from '@paila/diseno'
import { Icon } from './icons'
import { bloque, CATEGORIAS, elegirCategoria, useCategoria, type CategoriaId } from './cfg-categorias'

/** Un bloque: el título sale de cfg-categorias.ts (el mismo que encuentra el buscador y Ctrl+K). */
export function Bloque({ id, info, children }: { id: string; info?: string; children: ReactNode }) {
  return (
    <section className="cfg-bloque" id={id} data-bloque={id}>
      <h3 className="cfg-bloque-titulo">{bloque(id)?.label ?? id}{info && <Info tip={info} />}</h3>
      <div className="cfg-cuerpo">{children}</div>
    </section>
  )
}

/** Una categoría: lo de adentro queda armado aunque no se vea (conserva lo escrito y el buscador lee su texto). */
export function Categoria({ id, actual, children }: { id: CategoriaId; actual: CategoriaId | null; children: ReactNode }) {
  return <div className="cfg-cat" data-cat={id} hidden={actual !== id}>{children}</div>
}

/** La lista de categorías de la barra lateral: ícono y nombre, la elegida marcada. */
export function CategoriasBarra({ onPage }: { onPage: () => void }) {
  const actual = useCategoria()
  return (
    <div className="side-seccion cfg-categorias">
      {CATEGORIAS.map((c) => (
        <button key={c.id} type="button" data-cat={c.id} className={`side-item ${actual === c.id ? 'on' : ''}`} title={c.help} aria-current={actual === c.id ? 'page' : undefined}
          onClick={() => { elegirCategoria(c.id); onPage() }}>
          <Icon name={c.icon} className="side-ico" /><span className="side-label">{c.label}</span>
        </button>
      ))}
    </div>
  )
}
