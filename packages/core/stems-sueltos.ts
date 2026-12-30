// Stems sueltos de otro programa («VOCALS_130BPM_CMajor_DEM4_….mp3», de un separador como Demucs) entre la música: no son temas
// (Organizar los saltea por «le faltan tags» y «¿De quién es?» no pregunta por ellos), así que quedaban donde estaban sin que nada
// lo dijera. Ordenar propone llevarlos a «Stems (PAILA)», cada uno a la subcarpeta de su canción («Artista - Título», como los
// stems que arma PAILA en 4 partes), con su nombre de siempre. Se ven en «Para aplicar» y se destildan como cualquier otro
// movimiento (E50; el autor, 15/12: «OK»; «la carpeta en que están, ¿no indicará de qué canción es?»).
import path from 'node:path'
import { visible, type Db } from './db'
import { STEMS4_FOLDER } from './stems/separar'
import { dejadosDe } from './estado-dejar'
import { safeName } from './tagio'
import { isPlaceholder } from '@paila/shared/relleno'
import type { PlannedMove } from '@paila/shared/types'

/**
 * El nombre de un stem que armó un separador: la parte, el BPM, el tono y **la marca del modelo** («VOCALS_130BPM_CMajor_DEM4_…»). Sin
 * esa marca puede ser un archivo propio («Bass_120bpm_loop.mp3», «Piano_90bpm_balada.mp3»): no se propone.
 */
export const STEM_SUELTO = /^(?:no_)?(?:vocals|drums|bass|other|instrumental|acapella|piano|guitar)_\d{2,3}bpm_(?:[a-g](?:#|b|sharp|flat)?(?:major|minor|maj|min|m)?_)?(?:dem\d+|htdemucs(?:_ft|_6s)?|mdx(?:_extra)?(?:_q)?)_(.*)$/i

/** ¿El archivo es un stem suelto de otro programa? */
export const stemsDe = (rel: string) => STEM_SUELTO.test(path.posix.basename(rel))

/** Cómo escribe la canción ese programa: minúsculas, y todo lo que no es letra o número sin tilde pasa a «_». */
const comoElPrograma = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '_')
/** Lo que puede seguir al nombre de la canción sin que sea otra: nada, o «(official video)», «[lyrics]»… No «americana» ni «(remix)». */
const RELLENO = /^(?:_*|_{2,}(?:(?:official|oficial|music|lyrics?|letra|video|videoclip|clip|audio|visuali[sz]er|hd|hq|4k)(?:_+|$))+|_(?:official|oficial)_(?:(?:music|lyrics?|video|videoclip|audio|visuali[sz]er|hd|hq|4k)(?:_+|$))+)$/

/**
 * La canción de un stem: la de tu biblioteca cuyo «Artista - Título» es el de su nombre, o lo que dice el nombre, legible. Null si no
 * se sabe con seguridad (dos canciones que ese programa escribe igual, «Sé» y «Sí», o un nombre que quedó sin letras): no se propone.
 */
export function cancionDe(nombre: string, biblioteca: { artist: string; title: string }[]): string | null {
  const resto = (STEM_SUELTO.exec(path.posix.parse(nombre).name)?.[1] ?? '').replace(/^_+/, '')
  const clave = comoElPrograma(resto)
  if ((clave.match(/[a-z0-9]/g) ?? []).length < 4) return null
  let mejores: string[] = [], largo = 0
  for (const t of biblioteca) {
    const song = `${t.artist} - ${t.title}`, k = comoElPrograma(song)
    if (k.length < Math.max(8, largo) || !clave.startsWith(k) || !RELLENO.test(clave.slice(k.length))) continue
    if (k.length > largo) { mejores = []; largo = k.length }
    mejores.push(song)
  }
  if (new Set(mejores.map((m) => m.normalize('NFC').toLowerCase())).size > 1) return null
  const legible = resto.replace(/_{3}/g, ' - ').replace(/_+/g, ' ').replace(/(?:\s*-\s*)+$/, '').trim()
  return safeName(mejores[0] ?? legible).slice(0, 120) || null
}

/** Los stems de otro programa que están entre la música (no en producción o proyectos), con su lugar en «Stems (PAILA)/<canción>». */
export function stemsSueltos(db: Db): PlannedMove[] {
  const rs = db.prepare(`SELECT id, root_id AS rootId, rel_path AS rel FROM files WHERE ${visible()} AND kind = 'musica' ORDER BY rel_path`).all() as { id: number; rootId: number; rel: string }[]
  const dejados = dejadosDe(db, 'carpetas') // «dejar como está» vale también para un stem
  const sueltos = rs.filter((r) => !dejados.has(r.id) && STEM_SUELTO.test(path.posix.basename(r.rel)) && r.rel.split('/')[0] !== STEMS4_FOLDER)
  if (!sueltos.length) return []
  const biblioteca = (db.prepare(`SELECT artist, title FROM files WHERE ${visible()} AND kind = 'musica' AND artist IS NOT NULL AND title IS NOT NULL`).all() as { artist: string; title: string }[])
    .map((t) => ({ artist: t.artist.trim(), title: t.title.trim() })).filter((t) => t.artist && t.title && !isPlaceholder(t.artist) && !isPlaceholder(t.title))
  const ocupado = db.prepare(`SELECT 1 FROM files WHERE root_id = ? AND rel_path = ? COLLATE NOCASE AND ${visible()} LIMIT 1`)
  const out: PlannedMove[] = []
  const van = new Set<string>()
  for (const r of sueltos) {
    const nombre = path.posix.basename(r.rel)
    const cancion = cancionDe(nombre, biblioteca)
    if (!cancion) continue
    const to = `${STEMS4_FOLDER}/${cancion}/${nombre}`
    const k = `${r.rootId}|${to.toLowerCase()}`
    if (van.has(k) || ocupado.get(r.rootId, to)) continue // ya hay uno con ese nombre: no se pisa ni se le pone «(2)»
    van.add(k)
    out.push({ fileId: r.id, rootId: r.rootId, from: r.rel, to })
  }
  return out
}

/**
 * Al aplicar, suma los stems sueltos a lo que se mueve (`por`, lo que dice la regla) y devuelve cuáles son. Sin esto Aplicar decía «ya no
 * se mueve», sacaba la propuesta y Ordenar la volvía a armar, para siempre (VOCALS_…mp3: 17, 19 y 22/12). Van al lugar que se vio
 * (`movs`), aunque en este mismo Aplicar cambie el nombre de la canción que le da nombre a su carpeta.
 */
export function sumarStems(db: Db, por: Map<number, PlannedMove>, movs: { fileId: number; despues: string | null }[]): Set<number> {
  const stems = new Set<number>()
  for (const m of stemsSueltos(db)) if (!por.has(m.fileId)) {
    const visto = movs.find((p) => p.fileId === m.fileId)?.despues
    stems.add(m.fileId)
    por.set(m.fileId, visto?.startsWith(`${STEMS4_FOLDER}/`) ? { ...m, to: visto } : m)
  }
  return stems
}
