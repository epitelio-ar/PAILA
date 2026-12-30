// Las partes de Arreglar: guardar lo que llegó, repetidos, nombres y tapas, carpetas y lo que suena mal. Cada renglón de la revisión
// (core/revision.ts) y cada pregunta está en una sola parte y ninguno queda afuera: de acá salen los números del Inicio, de Arreglar,
// de cada puerta y de su botón. Acá no se cuenta música ni se decide nada: se reparte lo que la revisión ya trae. Puro.
// Lo que se mueve se muestra con el lugar de HOY (`hoy`, core/arreglar-hoy.ts): aplicar una parte sola no escribe los nombres de las
// otras, así que el destino no puede contar con ellos. Tests: tests/arreglar-partes.test.ts.
import type { CartaRevision, FilaRevision, LugarDeHoy, RevisionOrdenar } from './types'

/** En el orden en que se proponen (arreglar-propone.ts). */
export type ParteArreglar = 'llego' | 'repetidos' | 'nombres' | 'carpetas' | 'mal'
export const PARTES_ARREGLAR: readonly ParteArreglar[] = ['llego', 'repetidos', 'nombres', 'carpetas', 'mal']
/** Las que salen de la revisión. «Suenan mal» no propone ningún cambio de archivos: su número es el del estado de la colección. */
export type ParteConCambios = Exclude<ParteArreglar, 'mal'>

/** Donde la Bandeja guarda lo que pasa a tu música y todavía no tiene su carpeta. */
export const RECIBIDOS = 'Recibidos' // idioma-ok: el nombre de la carpeta en el disco
export const estaEnRecibidos = (rel: string) => rel.toLowerCase().startsWith(`${RECIBIDOS.toLowerCase()}/`)

const carpeta = (rel: string) => rel.slice(0, rel.lastIndexOf('/') + 1)
const letras = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** ¿Solo cambian mayúsculas, acentos o signos del nombre del archivo, en su misma carpeta? */
export const soloLetras = (de: string, a: string) => de !== a && carpeta(de) === carpeta(a) && letras(de.slice(carpeta(de).length)) === letras(a.slice(carpeta(a).length))

/** En qué parte va un renglón. */
export function parteDe(f: Pick<FilaRevision, 'campo' | 'rel' | 'hereda'>): ParteConCambios {
  if (f.campo === 'papelera' || f.hereda) return 'repetidos'
  if (f.campo !== 'mover') return 'nombres'
  return estaEnRecibidos(f.rel) ? 'llego' : 'carpetas'
}
/** En qué parte va una pregunta: los parecidos, a repetidos; de quién es, a nombres; dos que irían al mismo lugar, donde está el que se mueve. */
export const parteDeCarta = (c: CartaRevision): ParteConCambios => (c.tipo === 'par' ? 'repetidos' : c.tipo === 'quien' ? 'nombres' : estaEnRecibidos(c.rel) ? 'llego' : 'carpetas')

/** Un renglón de una parte. `espera`: hoy, sin aplicar otra parte antes, no tiene adónde ir (o iría arriba de otro): se ve y no se aplica. */
export interface FilaParte extends FilaRevision { espera?: true }
export interface Parte {
  /** Lo que propone, tildado o no, con el lugar de hoy si se mueve. */
  filas: FilaParte[]
  /** Solo mayúsculas, acentos o signos del nombre del archivo: van aparte y sin tildar. Solo en carpetas. */
  letras: FilaParte[]
  /** Lo que espera que la persona conteste (las primeras; `decidir` dice cuántas hay). */
  cartas: CartaRevision[]
  decidir: number
  /** Los que aplica su botón: tildados, sin falla y que hoy pueden (también los de `letras` que la persona tildó). */
  aplica: FilaParte[]
  /** Solo en repetidos: lo que la copia que queda toma de la que se va (datos que le faltan y su lugar en el disco), tildado o no. Se aplica junto con
   * `aplica` (`loQueAplica`); no suma en `n` ni en el número del botón, que dice cuántas se van. */
  hereda: FilaParte[]
  /** Los tildados que esperan a otra parte. */
  esperan: number
  /** El número de la parte: lo que aplica, lo que espera y lo que hay que contestar. */
  n: number
}
export type Partes = Record<ParteConCambios, Parte>

const va = (f: FilaRevision) => f.on && !f.error
/** Todo lo que manda el botón de una parte: lo suyo y, en repetidos, lo que la que queda toma de la que se va. */
export const loQueAplica = (p: Parte): FilaParte[] => [...p.aplica, ...p.hereda.filter((f) => va(f) && !f.espera)]

export function repartir(r: Pick<RevisionOrdenar, 'grupos' | 'decidir' | 'decidirN'>, hoy: LugarDeHoy[]): Partes {
  const lugar = new Map(hoy.map((h) => [h.fileId, h]))
  const nueva = (): Parte => ({ filas: [], letras: [], cartas: [], decidir: 0, aplica: [], hereda: [], esperan: 0, n: 0 })
  const p: Partes = { llego: nueva(), repetidos: nueva(), nombres: nueva(), carpetas: nueva() }
  for (const f of Object.values(r.grupos).flat()) {
    const parte = p[parteDe(f)], letras = (a: string | null | undefined) => !!a && soloLetras(f.rel, a)
    // si hoy solo le cambiaría las letras pero con los nombres va a otro lado, espera a los nombres; y si es al revés (hoy iría a otra
    // carpeta), no va con los de mayúsculas: se vería como un retoque del nombre y mudaría el tema
    const suyo = lugar.get(f.fileId), h = parte === p.carpetas && letras(suyo?.despues) && !letras(f.despues) ? undefined : suyo
    const aparte = parte === p.carpetas && letras(f.despues) && (!h || letras(h.despues))
    const fila: FilaParte = f.campo !== 'mover' ? f : h ? { ...f, despues: h.despues, huella: h.huella } : { ...f, espera: true }
    if (f.hereda) { parte.hereda.push(fila); continue }
    ;(aparte ? parte.letras : parte.filas).push(fila)
    if (!va(f)) continue
    if (fila.espera) parte.esperan++; else parte.aplica.push(fila)
  }
  const vistas = { par: 0, choque: 0, quien: 0 }
  for (const c of r.decidir) { const parte = p[parteDeCarta(c)]; parte.cartas.push(c); parte.decidir++; vistas[c.tipo]++ }
  // en `decidir` vienen las primeras de cada una; las que no entraron cuentan igual en su parte
  const resto = (t: keyof typeof vistas) => Math.max(0, (r.decidirN?.[t] ?? 0) - vistas[t])
  p.repetidos.decidir += resto('par'); p.nombres.decidir += resto('quien'); p.carpetas.decidir += resto('choque')
  for (const x of Object.values(p)) x.n = x.aplica.length + x.esperan + x.decidir
  return p
}
