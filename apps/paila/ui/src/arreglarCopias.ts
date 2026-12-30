// Los temas repetidos en palabras simples (ArreglarRepetidos.tsx): por qué PAILA los juntó, en un renglón, y qué distingue a cada copia de
// las otras. El motivo entero y los datos técnicos quedan en la «i». Puro. Tests: tests/arreglar-copias.test.ts.
import type { ClaseCanales } from '@paila/shared/canales'
import type { ItemPar, Track } from '@paila/shared/types'
import { display, format, GRADES } from '@paila/shared/trackinfo'
import { estaEnRecibidos } from '@paila/shared/arreglar-partes'

export type Razon = 'dura' | 'volumen' | 'estereo' | 'parecido' | 'nombres' | 'discos' | 'remaster' | 'noIgual' | 'sinComparar' | 'cortos' | 'version' | 'dejado' | 'enDisco' | 'igual'
/**
 * El motivo del grupo viene escrito (core/identidad/identidad.textos.ts y core/duplicates.textos.ts), en el idioma de la app, y puede traer
 * varios juntos: manda el primero de esta lista. El test recorre todos los motivos en los dos idiomas: uno nuevo sin su razón lo hace fallar.
 */
const RAZONES: [Razon, RegExp][] = [
  ['dejado', /ya dijiste|ya lo devolviste|you already/i],
  ['version', /lugares distintos del mismo disco|different places on the same album|otra versión|another version|comparten|they share/i],
  ['noIgual', /no suenan (?:igual|idénticas)|suenan distinto|don't sound (?:the same|identical)|sound different/i],
  ['sinComparar', /no hay con qué comparar|no alcanza para confirmarlo|nothing to compare|isn't enough to confirm/i],
  ['cortos', /muy cortos|too short/i],
  ['dura', /dura más|dura .+ más que|is longer|longer than/i],
  ['nombres', /nombres dicen cosas distintas|títulos dicen temas distintos|names say different|titles say they're different/i],
  ['remaster', /remaster/i],
  ['volumen', /otro volumen|different loudness/i],
  ['parecido', /suenan parecido|sound alike/i],
  ['estereo', /mono|estéreo|stereo/i],
  ['discos', /discos distintos|different albums/i],
  ['igual', /suenan igual|mismo sonido|mismo audio|copias idénticas|sound the same|same sound|same audio|identical copies/i],
  ['enDisco', /parte de un disco|part of an album/i],
]
/** Null: un motivo que no se reconoce (se muestra el que vino). */
export const razonDe = (porQue: string): Razon | null => RAZONES.find(([, r]) => r.test(porQue))?.[0] ?? null

const hoja = (rel: string) => rel.slice(rel.lastIndexOf('/') + 1)
const carpetaDe = (rel: string) => rel.split('/').at(-2) ?? ''
const puesto = (g: string | null) => (g ? GRADES.indexOf(g as never) : -1)
const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Lo que distingue a `rel` de `otras`: la carpeta, el nombre del archivo o, si todo eso es igual, las carpetas que hagan falta. */
function lugarDe(rel: string, otras: string[]): { carpeta: string } | { archivo: string } {
  const dir = carpetaDe(rel), partes = rel.split('/').slice(0, -1)
  if (dir && otras.every((o) => !igual(carpetaDe(o), dir))) return { carpeta: dir }
  if (otras.every((o) => !igual(hoja(o), hoja(rel)))) return { archivo: hoja(rel) }
  const cola = (r: string, k: number) => r.split('/').slice(0, -1).slice(-k).join(' / ')
  for (let k = 2; k < partes.length; k++) if (otras.every((o) => !igual(cola(o, k), cola(rel, k)))) return { carpeta: cola(rel, k) }
  return { archivo: rel }
}

export interface Copia {
  id: number; rel: string; formato: string
  /** Mono, casi mono o estéreo, como se midió, y solo si no son todas iguales: es lo que las distingue. Sin medir, no se dice. */
  canales: ClaseCanales | null
  /** Por su nota, contra las otras: la única mejor, o las que quedan atrás cuando hay más de dos. */
  suena: 'mejor' | 'peor' | null
  disco: string; enRecibidos: boolean
  /** Segundos que dura más que la más corta (dos o más). */
  masLarga: number
  /** Se llama distinto que el título de la carta. */
  otroNombre: string
  /** Solo si con lo de arriba no alcanza para saber cuál es: su carpeta o, si es la misma, el nombre del archivo. */
  ademas: { carpeta: string } | { archivo: string } | null
  kbps: number | null; duration: number | null; grade: string | null
}
export interface Carta { titulo: string; artista: string; /** La copia de la que sale la tapa. */ tapa: number; copias: Copia[] }

const nombreDe = (i: ItemPar, t?: Track) => display(t ?? ({ rel: i.rel, artist: null, albumArtist: null, title: null } as Track))

export function cartaDe(items: ItemPar[], temas: ReadonlyMap<number, Track>, queda: number | null = null): Carta {
  const notas = items.map((i) => puesto(i.grade)), todas = notas.every((n) => n >= 0)
  const mejor = Math.min(...notas), peor = Math.max(...notas), solaMejor = todas && mejor < peor && notas.filter((n) => n === mejor).length === 1
  const corta = Math.min(...items.map((i) => i.duration ?? Infinity))
  // el nombre de la carta: el de la copia que se quedaría, si lo dicen sus tags; si no, el de la primera que lo diga
  const orden = [...items].sort((a, b) => Number(b.id === queda) - Number(a.id === queda)), guia = orden.find((i) => !nombreDe(i, temas.get(i.id)).fromName) ?? orden[0]
  const { title, artist } = nombreDe(guia, temas.get(guia.id))
  const cambian = new Set(items.map((i) => i.canales ?? null)).size > 1
  const copias = items.map((i, x): Copia => {
    const t = temas.get(i.id), suyo = nombreDe(i, t).title
    return {
      id: i.id, rel: i.rel, formato: t ? format(t) : (hoja(i.rel).split('.').pop() ?? '').toUpperCase(), canales: cambian ? i.canales ?? null : null,
      suena: solaMejor && notas[x] === mejor ? 'mejor' : todas && mejor < peor && !solaMejor && notas[x] === peor ? 'peor' : null,
      disco: t?.album?.trim() ?? '', enRecibidos: estaEnRecibidos(i.rel), masLarga: i.duration != null && i.duration - corta >= 2 ? Math.round(i.duration - corta) : 0,
      otroNombre: igual(suyo, title) ? '' : suyo, ademas: null, kbps: i.kbps, duration: i.duration, grade: i.grade,
    }
  })
  // sin contar la nota: «suena mejor» no dice cuál de las dos es. Dos renglones nunca dicen lo mismo.
  const dice = (c: Copia) => [c.formato, c.canales, c.disco.toLowerCase(), c.enRecibidos, c.masLarga, c.otroNombre].join('|')
  for (const c of copias) {
    const iguales = copias.filter((o) => o !== c && dice(o) === dice(c))
    if (iguales.length) c.ademas = lugarDe(c.rel, iguales.map((o) => o.rel))
    else if (!c.disco && !c.enRecibidos && carpetaDe(c.rel)) c.ademas = { carpeta: carpetaDe(c.rel) }
  }
  return { titulo: title, artista: artist, tapa: guia.id, copias }
}
