// Stems sueltos de otro programa («VOCALS_130BPM_CMajor_DEM4_….mp3», de un separador como Demucs) entre la música: no son temas
// (Organizar los saltea por «le faltan tags» y «¿De quién es?» no pregunta por ellos), así que quedaban donde estaban sin que nada
// lo dijera. Ordenar propone llevarlos a «Stems (PAILA)», cada uno a la subcarpeta de su canción («Artista - Título», como los
// stems que arma PAILA en 4 partes), con su nombre de siempre. Se ven en «Para aplicar» y se destildan como cualquier otro
// movimiento (E50; el autor, 15/12: «OK»; «la carpeta en que están, ¿no indicará de qué canción es?»).
import path from 'node:path'
import { visible, type Db } from './db'
import { STEMS4_FOLDER } from './stems/separar'
import { safeName } from './tagio'
import { isPlaceholder } from '@paila/shared/relleno'
import type { PlannedMove } from '@paila/shared/types'

/** El nombre de un stem que armó otro programa: la parte, el BPM y el tono adelante («VOCALS_130BPM_…», «no_vocals_150bpm_…»). */
export const STEM_SUELTO = /^(?:no_)?(?:vocals|drums|bass|other|instrumental|acapella|piano|guitar)_\d{2,3}bpm_/i
/** Lo que sigue a la parte, el BPM, el tono y el modelo («DEM4»): la canción, con cada signo o letra con tilde cambiado por «_». */
const CANCION = /^(?:no_)?[a-z]+_\d{2,3}bpm_(?:[a-g](?:#|b|sharp|flat)?(?:major|minor|maj|min|m)?_)?(?:dem\w*?_|htdemucs\w*?_|mdx\w*?_)?(.*)$/i

/** Cómo escribe la canción ese programa: minúsculas, y todo lo que no es letra o número sin tilde pasa a «_». */
const comoElPrograma = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '_')

/** La canción de un stem: la de tu biblioteca cuyo «Artista - Título» es el comienzo de su nombre, o lo que dice el nombre, legible. */
export function cancionDe(nombre: string, biblioteca: { artist: string; title: string }[]): string {
  const resto = (CANCION.exec(path.posix.parse(nombre).name)?.[1] ?? path.posix.parse(nombre).name).replace(/^_+/, '')
  const clave = comoElPrograma(resto)
  let mejor: string | null = null
  for (const t of biblioteca) {
    const k = comoElPrograma(`${t.artist} - ${t.title}`)
    if (k.length >= 8 && clave.startsWith(k) && (!mejor || k.length > comoElPrograma(mejor).length)) mejor = `${t.artist} - ${t.title}`
  }
  const legible = resto.replace(/_{3}/g, ' - ').replace(/_+/g, ' ').replace(/(?:\s*-\s*)+$/, '').trim()
  return safeName((mejor ?? legible) || resto).slice(0, 120)
}

/** Los stems de otro programa que están entre la música (no en producción o proyectos), con su lugar en «Stems (PAILA)/<canción>». */
export function stemsSueltos(db: Db): PlannedMove[] {
  const rs = db.prepare(`SELECT id, root_id AS rootId, rel_path AS rel FROM files WHERE ${visible()} AND kind = 'musica' ORDER BY rel_path`).all() as { id: number; rootId: number; rel: string }[]
  const sueltos = rs.filter((r) => STEM_SUELTO.test(path.posix.basename(r.rel)) && r.rel.split('/')[0] !== STEMS4_FOLDER)
  if (!sueltos.length) return []
  const biblioteca = (db.prepare(`SELECT artist, title FROM files WHERE ${visible()} AND kind = 'musica' AND artist IS NOT NULL AND title IS NOT NULL`).all() as { artist: string; title: string }[])
    .map((t) => ({ artist: t.artist.trim(), title: t.title.trim() })).filter((t) => t.artist && t.title && !isPlaceholder(t.artist) && !isPlaceholder(t.title))
  const ocupado = db.prepare(`SELECT 1 FROM files WHERE root_id = ? AND rel_path = ? COLLATE NOCASE AND ${visible()} LIMIT 1`)
  const out: PlannedMove[] = []
  const van = new Set<string>()
  for (const r of sueltos) {
    const nombre = path.posix.basename(r.rel)
    const to = `${STEMS4_FOLDER}/${cancionDe(nombre, biblioteca)}/${nombre}`
    const k = `${r.rootId}|${to.toLowerCase()}`
    if (van.has(k) || ocupado.get(r.rootId, to)) continue // ya hay uno con ese nombre: no se pisa ni se le pone «(2)»
    van.add(k)
    out.push({ fileId: r.id, rootId: r.rootId, from: r.rel, to })
  }
  return out
}
