// Adónde va el archivo nuevo de un reemplazo, y qué hay en ese lugar. `destinoDe` es la única cuenta del nombre: la usan el reemplazo
// (core/replace.ts), la simulación de la Bandeja (core/inboxflow.ts) y la ventana Reemplazar, que así sabe antes de ofrecer el botón
// si el lugar está ocupado (27/12: con el MP3 y el FLAC del mismo nombre, reemplazar el MP3 por otro FLAC nunca podía andar y se decía
// recién al apretar). También, qué otra copia tuya suena igual y no es peor que lo que llegó. Solo mira. Tests: tests/reemplazar-ocupado.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { visible, type Db } from './db'
import { beatsOnQuality, flagList, gapsOverClean, type Copy } from './better'
import { compararSonido } from './identidad/mismo'
import { temaDeEsteArchivo, type Raiz } from './mismo-archivo'
import { mismaEntrada } from './safefs'
import { fingerprintOf } from './soundindex-base'
import type { InboxResult, LugarOcupado, LugaresDelNuevo, OtraCopia } from '@paila/shared/types'

/** Dónde queda el archivo nuevo, dentro de la carpeta de música: la carpeta del tema de hoy, con su nombre (`mismoNombre`) o con el del nuevo. */
export function destinoDe(oldRel: string, candidate: string, mismoNombre: boolean): string {
  const newExt = path.extname(candidate).slice(1).toLowerCase()
  const dirRel = path.posix.dirname(oldRel) === '.' ? '' : path.posix.dirname(oldRel)
  const baseName = mismoNombre ? path.posix.basename(oldRel, path.posix.extname(oldRel)) : path.basename(candidate, path.extname(candidate))
  // con el mismo nombre y la misma extensión salvo mayúsculas ("Tema.Mp3"), queda la del original: con ".mp3" Windows lo
  // veía como otro archivo que "ya existe" (recortar silencios, muestra del 23/10)
  const oldExt = path.posix.extname(oldRel).slice(1)
  return (dirRel ? dirRel + '/' : '') + `${baseName}.${mismoNombre && oldExt.toLowerCase() === newExt ? oldExt : newExt}`
}

type Fila = { id: number; ext: string; kbps: number | null; duration: number | null; grade: string | null }

/** Qué hay en el lugar adonde iría el archivo nuevo (null: está libre, o es el lugar del tema mismo). La misma pregunta que hace el reemplazo. */
function ocupa(db: Db, raiz: Raiz, root: string, tema: { id: number; rel: string; duration: number | null }, newRel: string): LugarOcupado | null {
  const abs = (rel: string) => path.join(root, ...rel.split('/')), aca = abs(newRel)
  if (newRel === tema.rel || !fs.existsSync(aca)) return null
  const hay: LugarOcupado = { name: path.posix.basename(newRel), ext: path.posix.extname(newRel).slice(1), propio: mismaEntrada(aca, abs(tema.rel)), tema: null }
  if (hay.propio) return hay // el tema de hoy, escrito con otras mayúsculas
  const es = temaDeEsteArchivo(db, aca, { raiz })
  const f = es?.seguro ? db.prepare(`SELECT f.id, f.ext, f.kbps, f.duration, a.grade FROM files f LEFT JOIN analysis a ON a.file_id = f.id
    WHERE f.id = ? AND ${visible('f')} AND f.kind IN ('musica', 'revisar')`).get(es.id) as Fila | undefined : undefined
  if (!f) return hay
  const s = compararSonido(fingerprintOf(db, tema.id), fingerprintOf(db, f.id), tema.duration, f.duration)
  return { ...hay, tema: { id: f.id, kbps: f.kbps, grade: f.grade, suenaIgual: !!s && (s.igual || s.masLargo) } }
}

/** Los dos lugares posibles del archivo nuevo, según la casilla «Mismo nombre y carpeta»: qué hay hoy en cada uno. */
export function lugaresDelNuevo(db: Db, raiz: Raiz, fileId: number, candidate: string): LugaresDelNuevo {
  const t = db.prepare('SELECT id, root_id AS rootId, rel_path AS rel, duration FROM files WHERE id = ?').get(fileId) as { id: number; rootId: number; rel: string; duration: number | null } | undefined
  const root = t && raiz(t.rootId)
  if (!t || !root) return { mismoNombre: null, nombreNuevo: null }
  const en = (mismo: boolean) => ocupa(db, raiz, root, t, destinoDe(t.rel, candidate, mismo))
  return { mismoNombre: en(true), nombreNuevo: en(false) }
}

/** Lo revisado como «mejor» antes de que se anotaran las otras copias que suenan igual (27/12) no sabe si hay una: se revisa de nuevo. */
export const sinMirarOtras = (r: InboxResult) => r.decision === 'reemplazar' && r.match?.kind === 'mismo' && r.match.by === 'sonido' && !r.iguales

/**
 * De tus otras copias que suenan igual que lo que llegó, la mejor de las que no son peores que él (la vara de core/better.ts), o null. Se
 * mira cada vez, con las notas de ahora: esa copia pudo irse a la papelera o cambiar. Una sin nota todavía no cuenta: no se sabe.
 */
export function otraCopia(db: Db, r: InboxResult): OtraCopia | null {
  if (r.decision !== 'reemplazar' || !r.iguales?.length || !r.nueva) return null
  const nueva = r.nueva
  const filas = db.prepare(`SELECT f.id AS fileId, f.rel_path AS rel, f.ext, f.kbps, a.grade, a.eff_kbps AS effKbps, a.flags FROM files f JOIN analysis a ON a.file_id = f.id
    WHERE f.id IN (${r.iguales.map(() => '?').join(', ')}) AND a.grade IS NOT NULL AND ${visible('f')}`).all(...r.iguales) as unknown as (OtraCopia & { effKbps: number | null; flags: string | null })[]
  const calidad = (f: typeof filas[number]): Copy => ({ grade: f.grade, effKbps: f.effKbps, flags: flagList(f.flags) })
  const va = filas.filter((f) => !beatsOnQuality(nueva, calidad(f)) && !gapsOverClean(calidad(f), nueva)).sort((a, b) => (beatsOnQuality(calidad(a), calidad(b)) ? -1 : beatsOnQuality(calidad(b), calidad(a)) ? 1 : a.fileId - b.fileId))[0]
  return va ? { fileId: va.fileId, rel: va.rel, ext: va.ext, kbps: va.kbps, grade: va.grade } : null
}
