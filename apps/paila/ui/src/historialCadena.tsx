// Deshacer encadenado en el Historial (MASTERPLAN-5, 3.4): qué dice el botón y la pregunta cuando después vino algo que toca la
// tanda ("Después, se cambió la tapa de 17 temas. ¿Deshago las dos?"), y el resultado. Lo usan History.tsx y HistoryVolver.tsx.
import type { HistoryEntry, HistoryUndoResult } from '@paila/shared/types'
import { cant, fechaHora, lista, num, textos } from '@paila/shared/idioma'
import { noVolvieron } from './noVuelven'

export const X = textos({
  // la etiqueta de la tanda en el Historial: «Aplicar» en verde parecía un botón al lado de «Aplicaste…» (pasada de diseño, 13/12)
  aplicar: { es: 'Aplicado', en: 'Applied' },
  aplicarAyuda: {
    es: 'Todo lo que aplicaste junto con el botón Aplicar: lo que fue a la papelera, los nombres y tags, lo movido y las tapas. Se deshace todo junto, al revés de como se aplicó. Lo que se haya borrado para siempre no vuelve',
    en: "Everything you applied together with the Apply button: what went to the trash, names and tags, what was moved and the covers. It is undone all together, in reverse order. Whatever was deleted for good doesn't come back",
  },
  cAplicar: {
    es: 'Se deshace todo junto, al revés de como se aplicó: las tapas, lo movido, los nombres y tags y lo que siga en la papelera. Las carpetas que creó PAILA y quedan vacías se sacan, y la tapa que puso va a la papelera.',
    en: 'It is all undone together, in reverse order: the covers, what was moved, names and tags and what is still in the trash. The folders PAILA created that end up empty are removed, and the cover it added goes to the trash.',
  },
  // las de después que tocan lo mismo, no todas las de después: «la que vino después», con tres, parecía que faltaban dos
  deshacerCon: { es: (k: number) => `Deshacer esta y ${k === 1 ? 'la otra que tocó lo mismo después' : `las ${num(k)} que tocaron lo mismo después`}`, en: (k: number) => `Undo this one and ${k === 1 ? 'the other one that touched the same things later' : `the ${num(k)} that touched the same things later`}` },
  quedan: { es: (k: number) => (k === 1 ? 'La otra que vino después no toca lo mismo: queda como está.' : `Las otras ${num(k)} que vinieron después no tocan lo mismo: quedan como están.`), en: (k: number) => (k === 1 ? "The other one that came after doesn't touch the same things: it stays as it is." : `The other ${num(k)} that came after don't touch the same things: they stay as they are.`) },
  pregunta: {
    es: (despues: string, total: number) => `Después, ${despues}. ¿Deshago ${total === 2 ? 'las dos' : `las ${num(total)}`}, de la más nueva a la más vieja?`,
    en: (despues: string, total: number) => `Afterwards: ${despues}. Undo ${total === 2 ? 'both' : `all ${num(total)}`}, newest first?`,
  },
  porque: { es: 'Tocan lo mismo: si se deshace solo esta, quedaría a medias.', en: "They touch the same things: undoing only this one would leave it half-done." },
  tambien: { es: (k: number) => (k === 1 ? 'También se deshace 1 tanda que vino después y las toca.' : `También se deshacen ${num(k)} tandas que vinieron después y las tocan.`), en: (k: number) => `${k === 1 ? '1 batch' : `${num(k)} batches`} that came after and touch them ${k === 1 ? 'is' : 'are'} undone too.` },
  tandas: { es: (k: number) => ` (${cant(k, 'tanda', 'tandas')})`, en: (k: number) => ` (${cant(k, 'batch', 'batches')})` },
  carpetas: { es: (k: number) => ` Se ${k === 1 ? 'sacó 1 carpeta vacía' : `sacaron ${num(k)} carpetas vacías`} que había creado PAILA.`, en: (k: number) => ` Removed ${cant(k, 'empty folder', 'empty folders')} PAILA had created.` },
})

const minus = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

/** El botón de deshacer de una tanda con cadena dice cuántas más deshace. */
export const botonCadena = (e: HistoryEntry) => X.deshacerCon(e.cadena!.length)
/** La pregunta: qué vino después (de la más vieja a la más nueva, como pasó) y cuántas se deshacen. */
export const preguntaCadena = (e: HistoryEntry) => X.pregunta(lista([...e.cadena!].reverse().map((c) => minus(c.summary))), e.cadena!.length + 1)

/** Cuántas de las que vinieron después (en la lista, de la más nueva a la más vieja) no se deshacen con esta. */
export const quedanDespues = (e: HistoryEntry, lista: HistoryEntry[]) => {
  const van = new Set((e.cadena ?? []).map((c) => `${c.kind}:${c.id}`)), i = lista.findIndex((x) => x.kind === e.kind && x.id === e.id)
  return lista.slice(0, Math.max(0, i)).filter((x) => !x.undone && !van.has(`${x.kind}:${x.id}`)).length
}

/** Lo que se deshace antes, con su hora, para leer antes de decir que sí. `quedan`: las otras de después, que no se tocan. */
export function AvisoCadena({ e, queHace, quedan }: { e: HistoryEntry; queHace: string; quedan: number }) {
  return (
    <span className="small">
      {X.porque}
      <ul className="hist-cadena">{e.cadena!.map((c) => <li key={`${c.kind}:${c.id}`}>{c.summary} <span className="muted">· {fechaHora(c.at, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}</span></li>)}</ul>
      {quedan > 0 && `${X.quedan(quedan)} `}{queHace}
    </span>
  )
}

/** Lo que se agrega al resultado: cuántas tandas, las carpetas vacías que se sacaron y lo que no volvió (se borró para siempre). */
export const extraResultado = (r: Pick<HistoryUndoResult, 'tandas' | 'carpetas' | 'borrados' | 'tapasSinCarpeta'>) => `${r.tandas && r.tandas > 1 ? X.tandas(r.tandas) : ''}${r.carpetas ? X.carpetas(r.carpetas) : ''}${noVolvieron(r)}`

type Fallas = HistoryUndoResult['failed']
/** ¿Algo no se pudo de verdad? Lo que la persona cambió después queda como lo dejó y no frena lo demás (la misma regla de core/history.ts). */
export const frena = (f: Fallas) => f.some((x) => !x.tuyo)
/** Lo único que quedó sin volver es lo que cambió la persona: ya no hay nada más para deshacer ahí. */
export const soloLoTuyo = (f: Fallas) => f.length > 0 && !frena(f)

/** Deshace las elegidas, de la más nueva a la más vieja. Si una no pudo con algo, las más viejas esperan (nada a medias). */
export async function deshacerVarias(es: HistoryEntry[], una: (e: HistoryEntry) => Promise<HistoryUndoResult>) {
  const out = { hechos: 0, borrados: 0, tapasSinCarpeta: 0, fallados: [] as Fallas }
  for (const e of es) {
    const r = await una(e)
    out.hechos += r.renglones || r.done; out.fallados.push(...r.failed)
    out.borrados += r.borrados ?? 0; out.tapasSinCarpeta += r.tapasSinCarpeta ?? 0
    if (frena(r.failed)) break
  }
  return out
}
