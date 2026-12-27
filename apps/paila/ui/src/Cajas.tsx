// Las cajas con tapa y la grilla que las muestra (Discos.tsx y Artistas.tsx; la caja, también en la página de un artista). Solo se dibujan los renglones
// que se ven, se anda con las flechas y, al volver de adentro de una, queda donde estabas (dondeEstabas.ts).
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useVirtualizer } from '@tanstack/react-virtual'
import { dondeEstabas } from './dondeEstabas'
import { useAncho } from './grilla'
import { abrirMenuTema, menuDebajo } from './pedidosTema'
import { Tapa } from './Tapas'

/** Lo que mide cada caja: el ancho mínimo y lo que ocupan el nombre (hasta dos renglones) y la línea de abajo, con el aire. */
const ANCHO = 150, AIRE = 18, LETRAS = 72

/** La caja de un disco (o de un artista, que trae su `tapa`): su tapa, cómo se llama y una línea más. Un solo botón. */
export function CajaDisco({ id = null, tapa, titulo, sub, tip, ids, onAbrir, foco, onFoco, extra }: {
  id?: number | null; tapa?: ReactNode; titulo: string; sub: string; tip?: string; ids: number[]; onAbrir: () => void
  /** Con las flechas del teclado: si es la que toma el Tab, y qué hacer cuando lo toma. */
  foco?: boolean; onFoco?: () => void; extra?: ReactNode
}) {
  return (
    <button type="button" className="caja-disco" title={tip} tabIndex={foco === false ? -1 : 0} onFocus={onFoco} onClick={onAbrir}
      onContextMenu={(e) => { e.preventDefault(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids, desde: 'pantalla', de: e.currentTarget }) }}
      onKeyDown={(e) => { if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) { e.preventDefault(); menuDebajo(e.currentTarget, ids, 'pantalla') } }}>
      <span className="caja-disco-tapa">{tapa ?? <Tapa id={id} name={titulo} disco />}{extra}</span>
      <b className="dos-renglones">{titulo}</b><small>{sub}</small>
    </button>
  )
}

/**
 * Muchas cajas, con su propio desplazamiento. `clave`: de qué pantalla es, para acordarse dónde estabas. `caja`: dibuja la número `i`
 * con lo que le toca del teclado. `pie`: lo que va después de la última.
 */
export function GrillaCajas({ clave, n, caja, pie }: { clave: string; n: number; caja: (i: number, teclado: { foco: boolean; onFoco: () => void }) => ReactNode; pie?: ReactNode }) {
  const [zona, ancho] = useAncho<HTMLDivElement>()
  const lugar = dondeEstabas(clave)
  const porFila = Math.max(2, Math.floor((ancho + AIRE) / (ANCHO + AIRE)))
  const alto = (ancho - AIRE * (porFila - 1)) / porFila + LETRAS
  const virt = useVirtualizer({ count: ancho ? Math.ceil(n / porFila) : 0, getScrollElement: () => zona.current, estimateSize: () => alto, overscan: 2 })
  useEffect(() => { virt.measure() }, [alto]) // eslint-disable-line react-hooks/exhaustive-deps
  // recién con el ancho hay renglones y se puede bajar: antes la zona se quedaba arriba y la grilla se creía abajo (en blanco)
  useLayoutEffect(() => { if (zona.current) lugar.volver(zona.current, ancho) }, [ancho > 0]) // eslint-disable-line react-hooks/exhaustive-deps
  const [foco, setFoco] = useState(lugar.ultimo)
  const elFoco = Math.min(foco, n - 1)
  // si bajaste con el mouse y la última que tocaste ya no está dibujada, el Tab entra por la primera que se ve
  const filas = virt.getVirtualItems(), deLaVista = filas.find((f) => f.end > (virt.scrollOffset ?? 0)) ?? filas[0]
  const entra = !deLaVista || filas.some((f) => f.index === Math.floor(elFoco / porFila)) ? elFoco : deLaVista.index * porFila
  // el Tab entra por una sola y adentro se va con las flechas, como en la tabla de temas
  const ir = useRef<number | null>(null)
  useEffect(() => {
    const el = ir.current == null ? null : zona.current?.querySelector<HTMLElement>(`[data-i="${ir.current}"] .caja-disco`)
    if (el) { ir.current = null; el.focus({ preventScroll: true }) }
  })
  const tecla = (e: KeyboardEvent) => {
    if (!(e.target as HTMLElement).closest('.caja-disco')) return // en el pie las teclas son del navegador
    const paso = ({ ArrowRight: 1, ArrowLeft: -1, ArrowDown: porFila, ArrowUp: -porFila, Home: -Infinity, End: Infinity } as Record<string, number>)[e.key]
    if (!paso || e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    const a = Math.max(0, Math.min(n - 1, elFoco + paso))
    ir.current = a; setFoco(a)
    virt.scrollToIndex(Math.floor(a / porFila))
  }
  return (
    <div className="discos-zona" ref={zona} onScroll={(e) => lugar.bajo(e.currentTarget, ancho)} onKeyDown={tecla}>
      <div style={{ height: virt.getTotalSize(), position: 'relative' }}>
        {filas.map((f) => (
          <div key={f.key} className="discos-fila" style={{ transform: `translateY(${f.start}px)`, gridTemplateColumns: `repeat(${porFila}, minmax(0, 1fr))`, columnGap: AIRE }}>
            {Array.from({ length: Math.min(porFila, n - f.index * porFila) }, (_, j) => f.index * porFila + j).map((i) => (
              <div key={i} data-i={i}>{caja(i, { foco: i === entra, onFoco: () => { lugar.ultimo = i; setFoco(i) } })}</div>
            ))}
          </div>
        ))}
      </div>
      {pie}
    </div>
  )
}
