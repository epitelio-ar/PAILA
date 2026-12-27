// La última pasada del escaneo (core/scan.ts): ¿alguna de las llegadas que esperan en la Bandeja es, en realidad, un tema tuyo
// que moviste o renombraste a mano ahí adentro? Corre después de resolver toda la biblioteca, para que el resultado no dependa de
// qué archivo se leyó primero, y es desconfiada a propósito: una llegada se parece mucho a un tema (la copia que bajó NAPIA se
// llama y pesa igual), y darle la fila de otro es regalarle su historia (playlists, análisis, reemplazos). Una llegada recibe la
// fila de un desaparecido solo si
//   · del lado de la biblioteca no hay candidato: en tu música no hay ningún tema a la vista que pese lo mismo que el
//     desaparecido. Ese puede ser el original (renombrado, y que entró como tema nuevo porque no se dejó leer o porque había
//     dos parecidos): la copia que espera no se queda con su historia, ni en este escaneo ni en los siguientes;
//   · hay evidencia de que es ese archivo, con el mismo criterio que usa el escaneo para tu música (core/mismo-tema.ts): el mismo
//     tamaño y la misma fecha exactos (mover o renombrar no cambia la fecha; bajar de nuevo, sí), o el mismo sonido (misma
//     duración y el mismo audio, bit a bit). Acá el nombre y el tamaño no alcanzan ni con la misma duración y los mismos tags: así
//     es también la copia del mismo tema que bajó NAPIA;
//   · es la única llegada para esa fila, y esa fila la única para ella. Ante la duda, sigue esperando en la Bandeja.
// Lo de los canastos (`usados`, `no-sirvió`, `descartados`) ni llega acá: no recibe nunca la fila de nadie.
// Tests: tests/llegada-filas.test.ts, tests/llegada-reemplazo.test.ts.
import { huellaVigente, listed, visible, type Db } from './db'
import { findFfmpeg, probe, type ProbeResult } from './probe'
import { pcmHash } from './audiohash'
import { SinAvance } from './sinavance'
import { anotarFalla } from './fallas'
import { errorLegible } from './analysis/errores.textos'
import { mismaVersion } from './fecha-archivo'
import { porSonido, porVersion, puedeSonarIgual, type Falta } from './mismo-tema'

export interface Llegada { rootId: number; rel: string; abs: string; size: number; mtime: number }
export interface PasadaDeLlegadas<T extends Llegada> {
  db: Db
  ffprobe: string
  /** Las que esperan en la Bandeja (sin las que volvieron con «Deshacer» de «Pasar a tu Música»: esas son llegadas y nada más). */
  llegadas: T[]
  /** Solo cambió de lugar (mismo tamaño y fecha): la fila pasa a esta ruta. */
  mover: (t: T, id: number) => void
  /** Cambió de lugar y de contenido (otra fecha o tamaño): la fila pasa a esta ruta con lo que se leyó. */
  anotar: (t: T, m: Partial<ProbeResult>, error: string | null, id: number) => void
  hilos: number
  cancel: () => boolean
}

/** La duración de cada llegada ya mirada (ruta|tamaño|fecha): espera sin fila, y no se la vuelve a leer en cada escaneo. */
const duraciones = new WeakMap<object, Map<string, number | null>>()

/** Devuelve los temas (ids) que se reconectaron con una llegada. Si no se pudo mirar todo (se canceló, algo no respondió), ninguno: en el próximo escaneo. */
export async function reconectarLlegadas<T extends Llegada>(o: PasadaDeLlegadas<T>): Promise<number[]> {
  const todos = o.db.prepare(`SELECT f.id, f.root_id AS rootId, f.rel_path AS rel, f.size, f.mtime, f.duration, CASE WHEN ${huellaVigente('a', 'f')} THEN a.audio_md5 END AS md5
    FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.missing_at IS NOT NULL AND ${listed('f')}`).all() as unknown as Falta[]
  if (!todos.length || !o.llegadas.length) return []
  // los que tienen candidato en tu música: un tema a la vista que pesa lo mismo (una sola pasada por la tabla)
  const tamanos = new Set(todos.map((r) => r.size)), conCandidato = new Set<number>()
  for (const r of o.db.prepare(`SELECT size FROM files WHERE ${visible()}`).iterate() as Iterable<{ size: number }>) if (tamanos.has(r.size)) conCandidato.add(r.size)
  const faltan = todos.filter((r) => !conCandidato.has(r.size))
  if (!faltan.length) return []
  let vistas = duraciones.get(o.db)
  if (!vistas || vistas.size > 20_000) duraciones.set(o.db, vistas = new Map())
  const llave = (t: T) => `${t.abs}|${t.size}|${t.mtime}`

  // 1) VERSIÓN: el mismo archivo, que solo cambió de lugar. No hace falta leerlo
  const { pares: mismas } = porVersion(faltan, o.llegadas)
  const yaEsta = new Set(mismas.values()), quedan = faltan.filter((r) => !yaEsta.has(r)), hechas: number[] = []

  // 2) SONIDO: se lee y se decodifica solo la llegada que dura lo mismo que un tema que falta y tiene huella
  const leidas = new Map<T, Partial<ProbeResult>>(), oidas: (T & { md5: string | null; duration: number | null })[] = []
  let ffmpeg: string | null | undefined, incompleto = false
  const mirar = async (t: T) => {
    let d = vistas!.get(llave(t))
    if (d === undefined) {
      try { const m = await probe(o.ffprobe, t.abs); leidas.set(t, m); d = m.duration ?? null } catch (e) { if (e instanceof SinAvance) { incompleto = true; return }; d = null }
      vistas!.set(llave(t), d)
    }
    if (!puedeSonarIgual(quedan, d)) return
    if (ffmpeg === undefined) ffmpeg = findFfmpeg()
    if (!ffmpeg) return
    try { oidas.push({ ...t, md5: await pcmHash(ffmpeg, t.abs), duration: d }) } catch (e) {
      if (e instanceof SinAvance) incompleto = true; else anotarFalla('comparar el sonido de una llegada con un tema que falta (escaneo)', e)
    }
  }
  const porOir = quedan.some((r) => r.md5 && r.duration != null) ? o.llegadas.filter((t) => !mismas.has(t)) : []
  let i = 0
  await Promise.all(Array.from({ length: Math.max(1, Math.min(o.hilos, porOir.length)) }, async () => { while (i < porOir.length && !o.cancel() && !incompleto) await mirar(porOir[i++]) }))
  if (o.cancel() || incompleto) return []

  for (const [t, r] of mismas) { o.mover(t, r.id); hechas.push(r.id) }
  const original = new Map(porOir.map((t) => [llave(t), t]))
  for (const [oida, r] of porSonido(quedan, oidas)) {
    const t = original.get(llave(oida))!
    if (mismaVersion(r, t)) { o.mover(t, r.id); hechas.push(r.id); continue }
    let m = leidas.get(t), error: string | null = null
    if (!m) try { m = await probe(o.ffprobe, t.abs) } catch (e) { if (e instanceof SinAvance) continue; m = {}; error = errorLegible((e as Error).message) }
    o.anotar(t, m, error, r.id); hechas.push(r.id)
  }
  return hechas
}
