// Lo que llegó a la Bandeja, al lado de tu biblioteca de HOY (`conNombreDelTuyo`): lo guardado con cada llegada es del día en que se revisó.
// Se mira al mostrar y no cambia lo que decide core/inboxflow.ts ni lo que se reemplaza solo. Tres cosas: cómo se llama y qué nota y
// formato tiene hoy el tema tuyo; si lo que «se parece un poco» se llama de otra manera, es otra canción y va con los nuevos (D250); y si lo
// va con los nuevos se llama hoy igual que un tema tuyo (llegó después, o dura distinto y es otra versión), cuál es: no viene tildado
// para pasar. El que contesta si dos títulos son otro tema es core/mb-pista.ts, el de siempre. Tests: tests/bandeja-partes.test.ts.
import path from 'node:path'
import { visible, type Db } from './db'
import { GENERIC_TITLES, normalize } from './dupnames'
import { T as TF } from './inboxflow.textos'
import { comoSeLlama } from './mb-pista'
import { sameLength } from './soundmatch'
import { artistaGenerico } from './no-se-manda'
import { parteDe } from '@paila/shared/llegadas'
import type { InboxResult } from '@paila/shared/types'

interface Nombre { artist: string | null; title: string | null }
/** «Track 05», «Pista 5», «05», «Unknown Title», «Sin título»: lo que pone un programa cuando no sabe. No dice qué tema es. */
const DE_RELLENO = /^(?:audio ?)?(?:track|pista|tema|title|titulo|song|cancion)?(?: de audio)? ?\d+(?: remaster(?:ed|izado|izada)?(?: \d{4})?)?$|^(?:unknown|desconocido|no|sin)(?: (?:title|titulo|track|name|nombre))?$|^(?:title|titulo|track|tema) (?:unknown|desconocido)$/
export const tituloGenerico = (t: string) => { const x = normalize(t); return DE_RELLENO.test(x) || GENERIC_TITLES.has(x) }
/** ¿Se sabe cómo se llama? Un título o un artista de relleno es como no tenerlo. */
const hay = (x: Nombre | undefined): x is { artist: string; title: string } => !!x?.artist?.trim() && !!x.title?.trim() && !tituloGenerico(x.title) && !artistaGenerico(x.artist)
const distinto = (a: string, b: string) => comoSeLlama(a, b) === 'otro'

/**
 * ¿Se sabe cómo se llaman los dos (artista y título) y son dos temas distintos? Con el título parecido, o sin algún dato, no se afirma
 * nada. Tampoco si el artista de uno es el título del otro: los tags pueden estar al revés.
 */
export const otroNombre = (llego: Nombre, tuyo: Nombre | undefined): boolean =>
  hay(llego) && hay(tuyo) && distinto(tuyo.title, llego.title) && distinto(tuyo.title, llego.artist) && distinto(tuyo.artist, llego.title)

interface TemaHoy extends Nombre { id: number; rel: string; ext: string; kbps: number | null; duration: number | null; grade: string | null }

/** Le pone a cada emparejado cómo es hoy el tema tuyo y, a los dudosos, si es otra canción; a los que no se parecían a nada, el que hoy se llama igual. */
export function conNombreDelTuyo(db: Db, rs: InboxResult[]): InboxResult[] {
  const ids = [...new Set(rs.flatMap((r) => (r.match ? [r.match.fileId] : [])))]
  const hoy = new Map(!ids.length ? [] : (db.prepare(`SELECT f.id, f.rel_path AS rel, f.ext, f.kbps, f.duration, f.artist, f.title, a.grade
    FROM json_each(?) j JOIN files f ON f.id = j.value LEFT JOIN analysis a ON a.file_id = f.id`).all(JSON.stringify(ids)) as unknown as TemaHoy[]).map((t) => [t.id, t] as const))
  for (const r of rs) {
    const m = r.match
    if (!m) continue
    const t = hoy.get(m.fileId)
    Object.assign(m, { artist: t?.artist ?? null, title: t?.title ?? null, otroNombre: m.kind === 'dudoso' && otroNombre(r, t) }, t && { rel: t.rel, ext: t.ext, kbps: t.kbps, grade: t.grade })
    // «el tuyo todavía no se analizó» era del día en que se revisó
    if (r.check?.notAnalyzed && t?.grade && r.decision === 'mirar') {
      const name = path.posix.basename(t.rel)
      r.check = { ...r.check, oldGrade: t.grade, problems: [], problemsEs: [], notAnalyzed: false }
      r.why = (m.kind === 'probable' ? TF.probable(m.by === 'tags', name, '') : TF.mismo(name, '')).trim()
    }
  }
  // todo lo que se muestra con los nuevos: también lo que te faltaba (pudo entrar después) y el que se parece un poco a otro
  const solos = rs.filter((r) => parteDe(r) === 'nuevos' && hay(r))
  if (solos.length) {
    const mios = temasPorNombre(db)
    for (const r of solos) {
      // con otra duración es otra versión (el «radio edit» y el «extended»): no se dice que sea el mismo, pero se avisa cuánto dura el tuyo
      const todos = mios.get(clave(r as { artist: string; title: string })) ?? [], iguales = todos.filter((x) => !x.duration || !r.duration || sameLength(x.duration, r.duration))
      const xs = iguales.length ? iguales : todos, lejos = (x: ConNombre) => Math.abs((x.duration ?? 0) - (r.duration ?? 0))
      if (xs.length) { const x = xs.reduce((a, b) => (lejos(b) < lejos(a) ? b : a)); r.yaTenes = { fileId: x.id, rel: x.rel, title: x.title, ...(iguales.length ? {} : { dura: x.duration! }) } }
    }
  }
  return rs
}

type ConNombre = Pick<TemaHoy, 'id' | 'rel' | 'duration'> & { artist: string; title: string }
/** `normalize` deja solo letras latinas y números: con cirílico, japonés o coreano daba vacío y todos «se llamaban igual». Ahí vale el texto tal cual. */
const llano = (s: string) => (/[^\p{Script=Latin}\P{L}]/u.test(s) ? s.toLowerCase().normalize('NFC').trim() : normalize(s))
const clave = (x: { artist: string; title: string }) => `${llano(x.artist)}|${llano(x.title)}`
const indices = new WeakMap<Db, { sello: string; mapa: Map<string, ConNombre[]> }>()
/** Tus temas por artista y título. Se arma una vez y se guarda hasta que cambie algún tema (la Bandeja se pide con cada archivo que llega). */
function temasPorNombre(db: Db): Map<string, ConNombre[]> {
  const de = `FROM files WHERE ${visible()} AND kind IN ('musica', 'revisar') AND artist IS NOT NULL AND title IS NOT NULL`
  const sello = JSON.stringify(db.prepare(`SELECT COUNT(*) AS n, MAX(id) AS id, SUM(CAST(mtime AS INTEGER) % 1000000007) AS cuando, SUM(LENGTH(artist) * 7 + LENGTH(title)) AS largo, SUM(LENGTH(rel_path)) AS donde ${de}`).get())
  const ya = indices.get(db)
  if (ya?.sello === sello) return ya.mapa
  const mapa = new Map<string, ConNombre[]>()
  for (const x of db.prepare(`SELECT id, rel_path AS rel, duration, artist, title ${de}`).all() as unknown as ConNombre[]) { const k = clave(x), xs = mapa.get(k); if (xs) xs.push(x); else mapa.set(k, [x]) }
  indices.set(db, { sello, mapa })
  return mapa
}
