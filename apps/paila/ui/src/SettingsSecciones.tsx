// Las piezas de Configuración (14/12): el bloque de ajustes con su título y su ⓘ (lleva el ancla de siempre, `cfg-…`), cada
// categoría (se ve solo la elegida) y la lista de categorías, que va en la columna de la izquierda.
import type { ReactNode } from 'react'
import { Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { Columna } from './Columna'
import { bloque, CATEGORIAS, elegirCategoria, useCategoria, type CategoriaId } from './cfg-categorias'

const T = textos({ titulo: { es: 'Configuración', en: 'Settings' } })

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

/** Las categorías, en la columna de la izquierda de la pantalla (Columna.tsx). */
export function CategoriasColumna() {
  const actual = useCategoria()
  return <Columna titulo={T.titulo} partes={[CATEGORIAS.map((c) => ({ id: c.id, icon: c.icon, label: c.label, help: c.help, on: actual === c.id, abrir: () => elegirCategoria(c.id) }))]} />
}
