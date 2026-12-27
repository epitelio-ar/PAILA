// El cover.jpg de la carpeta de un disco (lo que leen muchos reproductores y servidores caseros), y el Folder.jpg chico de
// Windows si lo hay, como un cambio pendiente más: se anota en el tema que representa al disco, se escribe sin cortes a
// medias y se deshace. Nada se pierde: lo que había (y lo que se pone) queda guardado en "tapas" (core/coverstore.ts), y el
// cover.jpg que se saca o se cambia va a la papelera de PAILA, como todo lo que se saca. Del Folder.jpg, que se cambia en su
// lugar (para que siga oculto), va una copia de lo que tenía.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { imageInfo, side, type CoverStore } from './coverstore'
import { num, textos } from '@paila/shared/idioma'
import { reemplazarEsperando, versionArchivo } from './reemplazar'
import { moveNoClobber, sacarTemporal } from './safefs'

// lo que se ve en Cambios pendientes y el Historial, y por qué no se pudo (el nombre "cover.jpg" no cambia)
const T = textos({
  noQuedo: { es: (f: string) => `${f} no quedó guardado`, en: (f: string) => `${f} was not saved` },
  coverNoQuedo: { es: 'El cover.jpg no quedó guardado', en: 'The cover.jpg was not saved' },
  sinDisco: { es: 'El disco no está conectado', en: "The drive isn't connected" },
  sinCarpeta: { es: 'La carpeta ya no está', en: 'The folder is no longer there' },
  sinDato: { es: 'sin dato', en: 'no data' },
  disco: { es: (g: string) => `disco ${g}`, en: (g: string) => `album ${g}` },
})

/** El nombre del archivo de tapa que escribe PAILA. Solo JPG: es el que leen todos. */
export const FOLDER_COVER = 'cover.jpg'
/** Los nombres de tapa de carpeta que se reconocen (para no pisar una buena con una peor). */
export const FOLDER_NAMES = ['cover.jpg', 'folder.jpg', 'front.jpg', 'cover.jpeg', 'folder.jpeg', 'cover.png', 'folder.png', 'albumart.jpg']

/** El Folder.jpg (casi siempre oculto y de sistema) que armaba el Reproductor de Windows Media: la tapa, pero de 200×200. */
const WINDOWS_FOLDER = 'folder.jpg'

/**
 * Cómo están hoy las tapas de la carpeta del tema: `{ cover, folder }` (cover.jpg y Folder.jpg, cada uno como valor de
 * tapa { mime, ref } o null). null si no hay ninguna. Leerlas las guarda en "tapas" (para poder volver a ponerlas).
 */
export function readFolderCover(trackPath: string, store: CoverStore): string | null {
  const dir = path.dirname(trackPath)
  const one = (f: string | null) => (f ? store.refValue(fs.readFileSync(f)) : null)
  const cover = one(findFile(dir, FOLDER_COVER)), folder = one(findFile(dir, WINDOWS_FOLDER))
  return cover || folder ? JSON.stringify({ cover: cover && JSON.parse(cover), folder: folder && JSON.parse(folder) }) : null
}

/** Reemplaza el contenido sin borrar ni crear el archivo: así un Folder.jpg oculto y de sistema sigue siéndolo. */
function replaceInPlace(file: string, bytes: Buffer) {
  const fd = fs.openSync(file, 'r+')
  try { fs.writeSync(fd, bytes, 0, bytes.length, 0); fs.ftruncateSync(fd, bytes.length); fs.fsyncSync(fd) } finally { fs.closeSync(fd) }
  if (!fs.readFileSync(file).equals(bytes)) throw new Error(T.noQuedo(path.basename(file)))
}

/** El archivo con ese nombre, sin importar mayúsculas ("Cover.JPG"). */
export function findFile(dir: string, name: string): string | null {
  try { const hit = fs.readdirSync(dir).find((n) => n.toLowerCase() === name); return hit ? path.join(dir, hit) : null } catch { return null }
}

/**
 * ¿Poner esa imagen mejora la carpeta? No, si su cover.jpg es otra igual de grande o más (se cambiaría por una peor), ni si ya hay
 * alguna tapa así de grande. Un Folder.jpg de Windows más chico sí se mejora, aunque la buena ya esté al lado.
 */
export function mejoraCarpeta(dir: string, bytes: Uint8Array): boolean {
  const nueva = side(imageInfo(bytes))
  const hay = new Map(FOLDER_NAMES.flatMap((n) => { const f = findFile(dir, n); return f ? [[n, fs.readFileSync(f)] as const] : [] }))
  const lado = (n: string) => { const b = hay.get(n); return b ? side(imageInfo(b)) : 0 }
  const cover = hay.get(FOLDER_COVER)
  if (cover && lado(FOLDER_COVER) >= nueva && !cover.equals(bytes)) return false
  if (hay.has(WINDOWS_FOLDER) && lado(WINDOWS_FOLDER) < nueva) return true
  return ![...hay.keys()].some((n) => lado(n) >= nueva)
}

/**
 * Pone una tapa en la carpeta (`value` = la imagen { mime, ref }): el cover.jpg, y también el Folder.jpg de Windows si hay
 * uno más chico. O vuelve a como estaba (`value` = lo que devolvió esta función o `readFolderCover`; null = sin tapas).
 * Devuelve cómo estaba (para el diario). El cover.jpg se escribe a un temporal y se cambia de nombre: nunca queda a medias.
 * El cover.jpg que se saca o se cambia por otro no se borra ni se pisa: `aPapelera` lo manda a la papelera de PAILA y dice dónde
 * quedó (core/restos.ts, tapaAPapelera). Además sigue guardado en "tapas" de PAILA, que es de donde lo vuelve a poner Deshacer.
 * El Folder.jpg se cambia en su lugar (sigue oculto y de sistema), y lo que tenía va a la papelera como copia (C3d, 13/12).
 * De a uno por carpeta: Aplicar escribe varios temas a la vez, y dos de la misma carpeta mezclarían su «cómo estaba». `anotar` (el
 * diario) va dentro del turno, para que los renglones queden en el orden en que se escribió: Deshacer los recorre al revés.
 */
export async function writeFolderCover(trackPath: string | null, value: string | null, store: CoverStore, aPapelera: (file: string, copia?: boolean) => string, anotar?: (antes: string | null) => void): Promise<string | null> {
  if (!trackPath) throw new Error(T.sinDisco)
  const clave = path.dirname(trackPath).toLowerCase()
  const mio = (turnos.get(clave) ?? Promise.resolve()).then(async () => { const antes = await escribirTapa(trackPath, value, store, aPapelera); anotar?.(antes); return antes })
  const fin = mio.then(() => {}, () => {})
  turnos.set(clave, fin)
  try { return await mio } finally { if (turnos.get(clave) === fin) turnos.delete(clave) }
}
const turnos = new Map<string, Promise<void>>()

async function escribirTapa(trackPath: string, value: string | null, store: CoverStore, aPapelera: (file: string, copia?: boolean) => string): Promise<string | null> {
  const dir = path.dirname(trackPath)
  if (!fs.existsSync(dir)) throw new Error(T.sinCarpeta)
  // un corte justo al escribir deja su temporal, oculto: acá no hay otro escribiendo en esta carpeta (va de a uno), así que sobra
  for (const n of fs.readdirSync(dir)) if (/^\.cover\.jpg\.paila-[0-9a-f]{6}$/.test(n)) sacarTemporal(path.join(dir, n), 'poner la tapa de una carpeta')
  const before = readFolderCover(trackPath, store)
  const coverFile = findFile(dir, FOLDER_COVER), folderFile = findFile(dir, WINDOWS_FOLDER)
  // el Folder.jpg: primero una copia de lo que tiene a la papelera, después se cambia en su lugar
  const setFolder = (bytes: Buffer) => {
    if (!folderFile || fs.readFileSync(folderFile).equals(bytes)) return
    aPapelera(folderFile, true)
    replaceInPlace(folderFile, bytes)
  }
  const setCover = async (bytes: Buffer | null) => {
    if (!bytes) { if (coverFile) aPapelera(coverFile); return }
    const file = coverFile ?? path.join(dir, FOLDER_COVER)
    if (coverFile && fs.readFileSync(coverFile).equals(bytes)) return // ya es esa: no hay nada que sacar ni que escribir
    const tmp = path.join(dir, `.${FOLDER_COVER}.paila-${crypto.randomBytes(3).toString('hex')}`)
    fs.writeFileSync(tmp, bytes)
    let sacada: string | null = null
    try {
      if (coverFile) sacada = aPapelera(coverFile) // la que había, a la papelera; si la nueva no entra, vuelve a su lugar
      await reemplazarEsperando(tmp, file, versionArchivo(file))
    } catch (e) {
      sacarTemporal(tmp, 'poner la tapa de una carpeta')
      try { if (sacada && !fs.existsSync(file)) moveNoClobber(sacada, file) } catch { /* queda en la papelera */ }
      throw e
    }
    if (!fs.readFileSync(file).equals(bytes)) throw new Error(T.coverNoQuedo)
  }
  const v = value ? JSON.parse(value) as { ref?: string; data?: string; cover?: object | null; folder?: object | null } : null
  if (v && ('cover' in v || 'folder' in v)) {
    // volver a como estaba
    await setCover(v.cover ? store.bytesOf(JSON.stringify(v.cover)) : null)
    if (v.folder) setFolder(store.bytesOf(JSON.stringify(v.folder)))
    return before
  }
  if (!v) { await setCover(null); return before }
  const bytes = store.bytesOf(value!)
  await setCover(bytes)
  if (folderFile && side(imageInfo(fs.readFileSync(folderFile))) < side(imageInfo(bytes))) setFolder(bytes)
  return before
}

/** El volumen parejo en palabras, para Cambios pendientes y el Historial ("-6,5 dB · disco -7,1 dB"). */
export function gainText(v: string | null): string | null {
  if (!v) return T.sinDato
  try {
    const g = JSON.parse(v) as { tg: number | null; ag: number | null }
    const db = (x: number) => `${x > 0 ? '+' : ''}${num(x, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} dB`
    return [g.tg != null ? db(g.tg) : null, g.ag != null ? T.disco(db(g.ag)) : null].filter(Boolean).join(' · ') || T.sinDato
  } catch { return v }
}
