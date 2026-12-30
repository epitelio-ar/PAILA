// Lo que la copia que queda toma de la que va a la papelera (core/heredar.ts), para decirlo en su renglón antes de aplicar: «El FLAC toma
// el lugar del MP3 en el disco «Salón»: número, año y tapa». Puro. Tests: tests/arreglar-avisos.test.tsx.
import type { FilaParte } from '@paila/shared/arreglar-partes'

/** Una copia que queda, con la que se va y todo lo que toma de ella (tildado o no). */
export interface Toma { queda: string; sale: string; filas: FilaParte[] }

const dir = (rel: string) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')))
const ext = (rel: string) => (/\.([^./]+)$/.exec(rel)?.[1] ?? '').toUpperCase()

/** Por la clave del renglón de la que se va. Si se van varias, va una sola vez: con la que le deja el lugar o, si no, con la primera. */
export function tomasDe(papelera: FilaParte[], hereda: FilaParte[]): Map<string, Toma> {
  const salen = new Map<string, FilaParte[]>(), suyo = new Map<string, FilaParte[]>(), out = new Map<string, Toma>()
  for (const f of papelera) if (f.antes) salen.set(f.antes, [...(salen.get(f.antes) ?? []), f])
  for (const f of hereda) suyo.set(f.rel, [...(suyo.get(f.rel) ?? []), f])
  for (const [rel, filas] of suyo) {
    const van = salen.get(rel), lugar = filas.find((f) => f.campo === 'mover')?.despues
    const sale = van && ((lugar != null && van.find((f) => dir(f.rel) === dir(lugar))) || van[0])
    if (sale) out.set(sale.clave, { queda: rel, sale: sale.rel, filas })
  }
  return out
}

/** Lo que quedó por escribir cuando su copia ya se fue a la papelera (un Aplicar que se cortó en el medio): se muestra aparte y se puede terminar. */
export function sinSuCopia(papelera: FilaParte[], hereda: FilaParte[]): FilaParte[] {
  const quedan = new Set(papelera.map((f) => f.antes))
  return hereda.filter((f) => !quedan.has(f.rel))
}

/** `lugar`: todas ocupan el lugar de la que se va. `discos`: en cuáles. `datos`: los que toman, sin el disco si ya se nombró. `formatos`: de la que queda y de la que se va, si es una y cambian. */
export interface ResumenToma { cuantas: number; lugar: boolean; discos: string[]; datos: string[]; formatos: [string, string] | null }
const ORDEN = ['album', 'track', 'year', 'genre', 'albumArtist', 'cover']
/** Solo de lo tildado: lo que de verdad se aplica. Null si no toman nada. */
export function resumenDe(tomas: Toma[]): ResumenToma | null {
  const con = tomas.map((t) => ({ ...t, van: t.filas.filter((f) => f.on && !f.error && !f.espera) })).filter((t) => t.van.length)
  if (!con.length) return null
  const mover = (t: { van: FilaParte[] }) => t.van.find((f) => f.campo === 'mover')?.despues, lugar = con.every(mover)
  const discos = lugar ? [...new Set(con.map((t) => t.van.find((f) => f.campo === 'album')?.despues ?? dir(mover(t)!).split('/').pop()!))] : []
  const campos = new Set(con.flatMap((t) => t.van.map((f) => f.campo)))
  const de: [string, string] = [ext(con[0].queda), ext(con[0].sale)]
  return { cuantas: con.length, lugar, discos, datos: ORDEN.filter((c) => campos.has(c) && !(lugar && c === 'album')), formatos: con.length === 1 && de[0] !== de[1] ? de : null }
}
