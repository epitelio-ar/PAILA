// LA ventana de Aplicar (E208, la opción A que eligió el autor el 26/12): una sola, que sirve de vista previa, de avance y de
// comprobante, con los mismos renglones y el mismo número en los tres momentos. Cerrarla no frena nada: la línea de arriba
// (ChangesBar.tsx) sigue diciendo cómo va. Acá va el marco (el título, el foco, lo que lee un lector de pantalla); el contenido, en
// AplicarAntes.tsx y AplicarRecibo.tsx.
import { useEffect, useRef, type ReactNode } from 'react'
import { Barra, Ventana } from '@paila/diseno'
import type { ReciboAplicar } from '@paila/shared/aplicar-cuenta'
import { T } from './Aplicar.textos'

export type Momento = 'antes' | 'durante' | 'listo'
const TITULO = 'aplicar-titulo'

/** Cuántos cambios terminaron por alguno de estos motivos. */
const terminaron = (r: ReciboAplicar, cuales: readonly string[]) => r.tipos.flatMap((t) => t.no).filter((x) => cuales.includes(x.resultado)).reduce((n, x) => n + x.cuantos, 0)
const MAL = ['fallaron', 'cambiaron', 'yaNoVan', 'destildados', 'sinExplicar']
/** ¿Algo no se pudo? Lo que ya no hacía falta (un tema que iba a la papelera) o lo que quedó sin tocar al cancelar no es una falla. */
export const algoMal = (r: ReciboAplicar) => terminaron(r, MAL) > 0 || !!r.sinPoderBorrar?.length

/** Las frases que resumen cómo terminó: lo que no se pudo, lo que quedó sin tocar y lo que ya no hacía falta. */
export function resumenDe(r: ReciboAplicar): string {
  if (r.aplicados === r.pedidos) return T.todos(r.pedidos)
  const mal = terminaron(r, MAL), quedan = terminaron(r, ['sinTocar']), sobran = terminaron(r, ['conSuTema', 'yaEstaban', 'sobraron'])
  return [mal && T.quedoComoEstaba(mal), quedan && T.sinTocar(quedan), sobran && T.noHacianFalta(sobran)].filter(Boolean).join(' ')
}

export function AplicarVentana({ momento, titulo, debajo, pct, anuncio, sello, onCerrar, children }: {
  momento: Momento; titulo: ReactNode; debajo: ReactNode
  /** Mientras aplica: cuánto va, de 0 a 100. */
  pct?: number
  /** Lo que lee un lector de pantalla cuando cambia (no el archivo de ahora: cambia muchas veces por segundo). */
  anuncio: string
  sello?: string; onCerrar: () => void; children: ReactNode
}) {
  // al pasar de un momento al otro, el botón que tenía el foco ya no está: el foco va al título, que dice qué pasó
  const h = useRef<HTMLHeadingElement>(null), primero = useRef(true)
  useEffect(() => { if (primero.current) { primero.current = false; return } h.current?.focus() }, [momento])
  return (
    <Ventana onClose={onCerrar} className={`aplicar-ventana ${momento}`} titulo={TITULO}>
      <header className="ap-cab">
        <h2 id={TITULO} ref={h} tabIndex={-1} className="titulo">{titulo}</h2>
        {sello && <span className="sello sello-bien">{sello}</span>}
        <div className="ap-debajo">{debajo}</div>
        {pct != null && <Barra big value={pct} />}
        <span className="solo-lector" role="status">{anuncio}</span>
      </header>
      {children}
    </Ventana>
  )
}
