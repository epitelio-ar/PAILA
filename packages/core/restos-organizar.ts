// Los restos de las carpetas viejas después de Organizar (V55, 13/12): cuando un Aplicar mueve temas, en las carpetas de donde
// salieron puede quedar lo que no es música (Thumbs.db, las miniaturas del Reproductor de Windows, un video, un .url). Las que
// quedaron sin ningún tema no se sacaban porque no estaban vacías, y la limpieza quedaba aparte, en Espacio. Ahora esos archivos
// se suman a lo que vas a aplicar, a la papelera (core/propuestas-rutas.ts, 'limpieza'): se ven antes, se pueden sacar de la
// lista y se deshacen desde el Historial. Al aplicarlos, las carpetas que quedan vacías se sacan (core/restos.ts, vaciarOrigen).
// Revisión del 13/12 (M2), «PAILA no rompe nada»: ante la duda, sin tildar. Solo lo que es seguro que no sirve (Thumbs.db,
// desktop.ini, las miniaturas que arma Windows) va tildado; un video, un PDF, una lista (.m3u, .cue), una imagen o lo que no se sabe
// se propone SIN tildar y con la etiqueta de lo que es. Un comprimido (ZIP, RAR, 7z…) puede tener un disco adentro: cuenta como
// música y su carpeta no se toca.
import fs from 'node:fs'
import path from 'node:path'
import type { Db } from './db'
import { kindFor, type Rule } from './collections'
import { isAudio, isSystemDir, toAbs } from './files'
import { untouchable } from './emptydirs'
import { proponerLimpieza } from './propuestas-rutas'

/** Qué es un resto, para decirlo con su nombre. Solo 'sistema' va tildado. */
export type QueResto = 'sistema' | 'temporal' | 'video' | 'imagen' | 'documento' | 'lista' | 'otro'
export interface Resto { rootId: number; rel: string; size: number; que: QueResto }

/** Los que arma Windows (o la Mac) solos y se vuelven a armar: seguro que no son tuyos. */
const SISTEMA = /^(thumbs\.db|ehthumbs(_vista)?\.db|desktop\.ini|\.ds_store|albumartsmall\.jpg|albumart_\{[0-9a-f-]+\}_(small|large)\.jpg|\._.*)$/i
/** Un comprimido (o una parte de uno partido): puede tener música adentro. */
const COMPRIMIDO = /\.(zip|rar|7z|tar|gz|tgz|bz2|xz|r\d\d|\d{3})$/i
const EXT_QUE: Record<string, QueResto> = Object.fromEntries([
  ...['tmp', 'temp', 'crdownload', 'part', 'bak', '!ut'].map((e) => [e, 'temporal']),
  ...['mp4', 'mkv', 'avi', 'mov', 'wmv', 'flv', 'm4v', 'mpg', 'mpeg', 'vob', '3gp'].map((e) => [e, 'video']),
  ...['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'tif', 'tiff', 'heic'].map((e) => [e, 'imagen']),
  ...['pdf', 'txt', 'doc', 'docx', 'rtf', 'nfo', 'htm', 'html', 'url', 'log', 'sfv', 'md5', 'accurip', 'lrc'].map((e) => [e, 'documento']),
  ...['m3u', 'm3u8', 'pls', 'cue', 'xspf', 'wpl'].map((e) => [e, 'lista']),
])
/** Qué es un archivo que quedó (o null si es un comprimido: cuenta como música). */
export function queEs(nombre: string): QueResto | null {
  if (COMPRIMIDO.test(nombre)) return null
  if (SISTEMA.test(nombre)) return 'sistema'
  return EXT_QUE[path.extname(nombre).slice(1).toLowerCase()] ?? 'otro'
}
/** Va tildado solo lo que seguro no sirve. */
export const tildado = (que: QueResto) => que === 'sistema'

const PROTEGIDO = new Set(['excluir', 'produccion', 'proyectos', 'sets'])

/**
 * Los archivos de las carpetas de donde salieron los temas (`desde`), y de las de más arriba, que ya no tienen ningún tema adentro.
 * Una carpeta con un tema, una carpeta de sistema, un sample pack, un proyecto, los sets o lo excluido no se mira (ni las de arriba).
 * Nunca la carpeta de música misma.
 */
export function restosSinMusica(db: Db, rootPath: (rootId: number) => string | null, desde: { rootId: number; from: string }[]): Resto[] {
  const reglas = db.prepare('SELECT rel_prefix AS rel, kind FROM rules WHERE root_id = ?')
  const out = new Map<string, Resto>(), mirada = new Map<string, Resto[] | null>()
  /** Los archivos de una carpeta (con las de adentro), o null si hay algo que no se toca. */
  const archivos = (root: string, rules: Rule[], rootId: number, rel: string): Resto[] | null => {
    const k = `${rootId}|${rel}`
    if (mirada.has(k)) return mirada.get(k)!
    let res: Resto[] | null = []
    try {
      const entries = fs.readdirSync(toAbs(root, rel), { withFileTypes: true })
      if (untouchable(path.posix.basename(rel), entries.map((e) => e.name)) || PROTEGIDO.has(kindFor(rel, rules))) res = null
      for (const e of res ? entries : []) {
        const hijo = `${rel}/${e.name}`
        if (e.isDirectory()) {
          const dentro = isSystemDir(e.name) ? null : archivos(root, rules, rootId, hijo)
          if (!dentro) { res = null; break }
          res!.push(...dentro)
        } else if (e.isFile()) {
          const que = isAudio(e.name) ? null : queEs(e.name)
          if (!que) { res = null; break } // un tema o un comprimido (puede tener un disco adentro): la carpeta no se toca
          res!.push({ rootId, rel: hijo, size: fs.statSync(toAbs(root, hijo)).size, que })
        } else { res = null; break } // un enlace u otra cosa rara: no se toca
      }
    } catch { res = null }
    mirada.set(k, res)
    return res
  }
  for (const d of desde) {
    const root = rootPath(d.rootId)
    if (!root) continue
    const rules = reglas.all(d.rootId) as unknown as Rule[]
    for (let dir = path.posix.dirname(d.from); dir && dir !== '.'; dir = path.posix.dirname(dir)) {
      if (!fs.existsSync(toAbs(root, dir))) continue // ya se sacó (quedó vacía)
      const fs_ = archivos(root, rules, d.rootId, dir)
      if (!fs_) break // tiene música (o algo que no se toca): las de arriba también
      for (const f of fs_) out.set(`${f.rootId}|${f.rel}`, f)
    }
  }
  return [...out.values()].sort((a, b) => a.rootId - b.rootId || a.rel.localeCompare(b.rel))
}

/**
 * Los suma a lo que vas a aplicar (sin sacar lo que ya estaba de Espacio): lo del sistema tildado; lo demás sin tildar, con lo que es
 * (no va a la papelera hasta que lo tildes: core/propuestas-rutas.ts, tildarRutas). `controlar` es el de Espacio (core/space.ts): un
 * tema de la biblioteca o lo que no se toca no entra. Devuelve cuántos archivos tildados sumó, de cuántas carpetas, cuánto ocupan y
 * cuántos quedaron sin tildar.
 */
export function sumarRestos(db: Db, restos: Resto[], rootPath: (rootId: number) => string | null, controlar: (it: { rootId: number; rel: string }) => string | null) {
  if (!restos.length) return null
  const de = new Map(restos.map((x) => [`${x.rootId}|${x.rel}`, x.que]))
  const r = proponerLimpieza(db, restos, rootPath, controlar, {
    sumar: true,
    dato: (it) => { const que = de.get(`${it.rootId}|${it.rel}`) ?? 'otro'; return { origen: 'organizar', que, ...(tildado(que) ? {} : { sinTildar: true }) } },
  })
  const malos = new Set(r.failed.map((f) => f.rel)), van = restos.filter((x) => !malos.has(x.rel))
  const si = van.filter((x) => tildado(x.que))
  if (!van.length) return null
  return { archivos: si.length, carpetas: new Set(si.map((x) => `${x.rootId}|${path.posix.dirname(x.rel)}`)).size, bytes: si.reduce((a, x) => a + x.size, 0), sinTildar: van.length - si.length }
}
