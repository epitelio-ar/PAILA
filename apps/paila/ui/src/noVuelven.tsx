// «Cuántos no vuelven»: lo que se borró para siempre (con «Borrar definitivo» o al vaciar la papelera) no vuelve al deshacer, y se dice
// siempre con las mismas palabras (D229). Antes de deshacer, a la vista y arriba del «Sí» (`NoVuelven`, lo pone Confirmar.tsx); después,
// en el resultado (`noVolvieron`). Es un dato, no una falla: va con el aviso común, sin rojo. `borradosAlDeshacer`: cuántos son, sumando
// lo que se deshace junto. Lo usan History.tsx, HistoryVolver.tsx, ChangesBar.tsx, Cleanup.tsx y Space.tsx.
import type { HistoryEntry, HistoryRef } from '@paila/shared/types'
import { Aviso, Rico } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'

const T = textos({
  noVuelven: {
    es: (k: number) => (k === 1 ? '**1 archivo no vuelve**: se borró para siempre.' : `**${num(k)} archivos no vuelven**: se borraron para siempre.`),
    en: (k: number) => (k === 1 ? "**1 file won't come back**: it was deleted for good." : `**${num(k)} files won't come back**: they were deleted for good.`),
  },
  loDemas: { es: 'Lo demás vuelve a como estaba.', en: 'The rest goes back to how it was.' },
  noVolvieron: {
    es: (k: number) => (k === 1 ? '1 archivo no volvió: se borró para siempre.' : `${num(k)} archivos no volvieron: se borraron para siempre.`),
    en: (k: number) => (k === 1 ? "1 file didn't come back: it was deleted for good." : `${num(k)} files didn't come back: they were deleted for good.`),
  },
  tapas: {
    es: (k: number) => `${cant(k, 'tapa de carpeta (cover.jpg) no volvió', 'tapas de carpeta (cover.jpg) no volvieron')}: ${k === 1 ? 'su carpeta ya no existe' : 'sus carpetas ya no existen'}.`,
    en: (k: number) => `${cant(k, 'folder cover (cover.jpg)', 'folder covers (cover.jpg)')} didn't come back: ${k === 1 ? 'its folder is gone' : 'their folders are gone'}.`,
  },
})

/** Antes de decir que sí: cuántos archivos no vuelven y que lo demás sí. */
export function NoVuelven({ n }: { n: number }) {
  return <Aviso className="no-vuelven"><Rico texto={T.noVuelven(n)} /> {T.loDemas}</Aviso>
}

/** Lo mismo en un renglón, para una lista (los puntos de «Volver a como estaba»). */
export const noVuelvenTexto = (n: number) => T.noVuelven(n)

/** Para sumar al final del resultado: lo que no volvió, o nada. */
export const noVolvieron = (r: { borrados?: number; tapasSinCarpeta?: number }) =>
  `${r.borrados ? ` ${T.noVolvieron(r.borrados)}` : ''}${r.tapasSinCarpeta ? ` ${T.tapas(r.tapasSinCarpeta)}` : ''}`

/**
 * Cuántos archivos no vuelven si se deshacen esas tandas: los de cada una y los de su cadena (lo que se deshace antes), cada tanda una
 * sola vez. Es la misma cuenta que hace core/history.ts al deshacer.
 */
export function borradosAlDeshacer(es: HistoryEntry[], lista: HistoryEntry[]): number {
  const clave = (x: HistoryRef) => `${x.kind}:${x.id}`
  const van = new Set(es.flatMap((e) => [clave(e), ...(e.cadena ?? []).map(clave)]))
  return lista.reduce((a, e) => a + (van.has(clave(e)) ? e.borrados ?? 0 : 0), 0)
}

/** ¿La nota del renglón dice solo cuántos no vuelven? (core/history-cadena.ts la suma a las demás con « · »). */
export const soloBorrados = (e: Pick<HistoryEntry, 'borrados' | 'agotada' | 'note'>) => !!e.borrados && !e.agotada && !!e.note && !e.note.includes(' · ')
