// Emparejar un archivo nuevo con la biblioteca por su huella acústica (nivel 1 de la Bandeja, antes que tags y nombre).
// Devuelve los temas candidatos ordenados y clasificados: el mismo audio (sirve para reemplazar), una versión o dudoso.
import { decodeFingerprint } from './analysis/chromaprint'
import type { Db } from './db'
import { libraryPrints } from './soundindex-base'
import { DIFFERENT_SIM, FRAMES_PER_SECOND, bestAlignment, sameAudioLonger, soundRelation, type Alignment } from './soundmatch'

/**
 * - `mismo`: el mismo audio (otra calidad, otro formato, otro nombre): suenan igual en todo lo que se superpone y duran lo
 *   mismo (±3 s o 2 %) o casi (±10 s o 4 %: silencio, aplausos, un fundido; soundmatch.ts, sameAudioLonger, la vara de
 *   Duplicados). Es el único que sirve para reemplazar; con unos segundos de diferencia, la verificación lo avisa (inboxflow.ts).
 * - `version`: comparten un pedazo largo (≥ 15 s) pero no son el mismo audio: radio edit / extended, remix, otro master,
 *   en vivo. Nunca reemplazar solo.
 * - `dudoso`: algo se parece (la huella lo encontró, o es un tema pedido) pero no alcanza para decir que es el mismo ni una
 *   versión: mirarlo a oído.
 */
export type PrintKind = 'mismo' | 'version' | 'dudoso'

export interface PrintCandidate {
  fileId: number
  kind: PrintKind
  /** Bits iguales en la parte que se superpone (0–1). Dos temas cualquiera: ~0,5–0,65; el mismo audio: más de 0,8. */
  similarity: number
  /** Cuánto más se parecen en su corrimiento que "de fondo" (0–1). Temas distintos: ≤ 0,05; el mismo: ≥ 0,11. */
  contrast: number
  /** Segundos que suenan realmente igual (de los primeros 120 s). */
  sharedSeconds: number
  /** Cuánto más adelante empieza el audio en el tema de la biblioteca (segundos; negativo = antes). */
  offsetSeconds: number
  /** Duración del tema de la biblioteca menos la del archivo nuevo (segundos), si se saben las dos. */
  durationDiff: number | null
  /** Está entre los `prefer` (por ejemplo, un tema "pedido" de la lista «Faltan o suenan mal»). */
  preferred: boolean
}

export interface MatchOptions {
  /** Duración del archivo nuevo (para distinguir "mismo" de "versión"). */
  duration?: number | null
  /** Temas que se prefieren (pedidos): se comparan siempre, aunque el índice no los haya encontrado, y van primero. */
  prefer?: number[]
  /** Temas que no se comparan nunca, ni pedidos: la fila del mismo archivo que se está mirando (core/mismo-archivo.ts). */
  sin?: number[]
  /** Cuántos candidatos devolver como mucho (los mejores). */
  limit?: number
}

const ORDER: Record<PrintKind, number> = { mismo: 0, version: 1, dudoso: 2 }
/** Para ser "dudoso" tiene que haber algo: un poco de contraste o algunos segundos iguales. */
const DOUBT_CONTRAST = 0.04
const DOUBT_SECONDS = 5

/** Menos de 10 s de huella no alcanzan para afirmar nada (ni de un lado ni del otro). */
const MIN_PRINT = 10 * FRAMES_PER_SECOND

/**
 * Qué relación tiene un archivo con un tema de la biblioteca según su huella alineada (null: ninguna que mostrar). Un audio de
 * WhatsApp de 10 s no puede ser «dudoso» de un tema de 3 min (el autor, 14/12: la Bandeja le ofrecía «La Máquina de Picar Carne»
 * de Almafuerte contra un audio de WhatsApp pedido, con 0 s en común): sin segundos que suenen igual, «dudoso» pide al menos que
 * los dos duren algo parecido (la mitad o más) y que la huella de cada uno tenga 10 s.
 */
export function tipoPorHuella(al: Alignment, durA: number | null, durB: number | null, lenA: number, lenB: number): PrintKind | null {
  if (lenA < MIN_PRINT || lenB < MIN_PRINT) return null
  const rel = soundRelation(al, durA, durB, lenA, lenB)
  if (rel === 'same' || sameAudioLonger(al, durA, durB, lenA, lenB)) return 'mismo'
  if (rel === 'version') return 'version'
  if (al.sim < DIFFERENT_SIM) return null
  const shared = al.matched / FRAMES_PER_SECOND
  if (shared >= DOUBT_SECONDS) return 'dudoso'
  const parecidas = durA == null || durB == null || Math.min(durA, durB) >= 0.5 * Math.max(durA, durB)
  return al.contrast >= DOUBT_CONTRAST && parecidas ? 'dudoso' : null
}

/**
 * Los temas de la biblioteca que suenan como `print` (la huella comprimida de AcoustID, o ya decodificada). Usa el índice de
 * toda la biblioteca (se arma una vez y queda guardado mientras la biblioteca no cambie: anda con 100.000 temas) y compara
 * bit a bit solo los candidatos. Orden: mismo → versión → dudoso; dentro de cada uno, los preferidos primero y después
 * los más parecidos.
 */
export async function matchByPrint(db: Db, print: string | Uint32Array, opts: MatchOptions = {}): Promise<PrintCandidate[]> {
  const fp = typeof print === 'string' ? decodeFingerprint(print) : print
  if (fp.length < MIN_PRINT) return [] // menos de 10 s de huella: no se puede afirmar nada
  const lib = await libraryPrints(db)
  const prefer = new Set(opts.prefer ?? [])
  const tried = new Map<number, number | null>() // tema → corrimiento que sugirió el índice (null = probar varios)
  // lo que no va se saca antes de contar los 50: un archivo siempre es el que más se parece a sí mismo, y le sacaría el lugar a otro
  const sin = new Set(opts.sin ?? [])
  for (const hit of lib.index.query(fp).filter((h) => !sin.has(lib.index.ids[h.b])).slice(0, 50)) tried.set(lib.index.ids[hit.b], hit.offset)
  for (const id of prefer) if (!tried.has(id) && !sin.has(id)) tried.set(id, null)
  const out: PrintCandidate[] = []
  for (const [id, offset] of tried) {
    const other = lib.fingerprint(id)
    if (!other) continue
    let al: Alignment
    if (offset != null) al = bestAlignment(fp, other, offset)
    else { // un pedido que el índice no encontró: se buscan corrimientos de ±10 s
      al = bestAlignment(fp, other, 0)
      for (let o = -80; o <= 80; o += 4) { const x = bestAlignment(fp, other, o); if (x.matched > al.matched || (x.matched === al.matched && x.sim > al.sim)) al = x }
    }
    const dur = lib.duration(id)
    const kind = tipoPorHuella(al, opts.duration ?? null, dur, fp.length, other.length)
    if (!kind) continue
    const shared = al.matched / FRAMES_PER_SECOND
    out.push({
      fileId: id, kind, similarity: al.sim, contrast: al.contrast, sharedSeconds: Math.round(shared), offsetSeconds: Math.round((al.offset / FRAMES_PER_SECOND) * 10) / 10,
      durationDiff: dur != null && opts.duration != null ? Math.round((dur - opts.duration) * 10) / 10 : null, preferred: prefer.has(id),
    })
  }
  out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || Number(b.preferred) - Number(a.preferred) || b.similarity - a.similarity)
  return out.slice(0, opts.limit ?? 20)
}
