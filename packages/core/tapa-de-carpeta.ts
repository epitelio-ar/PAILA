// La imagen que PAILA muestra para un tema que no trae tapa adentro (muchos WAV y AIFF): el cover.jpg, folder.jpg… de su carpeta, y solo
// si la carpeta es de su disco. Solo para mirar: no se escribe nada. La usa apps/paila/electron/media.ts (`miniatura`).
// Corre en el proceso principal: el disco (puede ser uno de afuera, dormido) se lee sin trabar, y lo de cada carpeta se recuerda.
import fs from 'node:fs'
import path from 'node:path'
import { fechaDeStat } from './fecha-archivo'
import { visible, type Db } from './db'
import { FOLDER_NAMES } from './foldercover'
import { fold } from './names'
import { albumDisc, realAlbum } from '@paila/shared/claves-disco'
import { carpetaDeSueltos } from '@paila/shared/no-es-disco'
import { discParent } from '@paila/shared/orden-discos'

interface Fila { rel: string; album: string | null; artist: string | null }
const carpetaDe = (rel: string) => rel.slice(0, Math.max(0, rel.lastIndexOf('/')))
/** De qué disco dice ser. Sin álbum, el artista: así un disco sin ese dato también cuenta como uno. */
const de = (r: Fila) => (realAlbum(r.album) ? `d:${fold(albumDisc(r.album!).base)}` : `a:${fold(r.artist ?? '')}`)

/** Cuántos temas de cada disco tiene una carpeta. Vale mientras la base no cambie (lo de esta conexión y lo de las otras). */
const cuentas = new WeakMap<Db, { sello: string; de: Map<string, { total: number; por: Map<string, number> }> }>()
function discosDe(db: Db, root: number, c: string, propia: boolean) {
  const sello = `${(db.prepare('SELECT total_changes() AS n').get() as { n: number }).n}|${(db.prepare('PRAGMA data_version').get() as { data_version: number }).data_version}`
  let guardado = cuentas.get(db)
  if (guardado?.sello !== sello) cuentas.set(db, (guardado = { sello, de: new Map() }))
  const clave = `${root}|${propia}|${c}`
  let x = guardado.de.get(clave)
  if (!x) {
    // lo de esa carpeta: la del CD, sus temas; la del disco doble, lo de todos sus CD
    const temas = (db.prepare(`SELECT rel_path AS rel, album, artist FROM files WHERE root_id = ? AND rel_path >= ? AND rel_path < ? AND ${visible()} AND kind IN ('musica', 'revisar')`)
      .all(root, `${c}/`, `${c}0`) as unknown as Fila[]).filter((r) => (propia ? carpetaDe(r.rel) : discParent(carpetaDe(r.rel))) === c)
    const por = new Map<string, number>()
    for (const r of temas) por.set(de(r), (por.get(de(r)) ?? 0) + 1)
    guardado.de.set(clave, (x = { total: temas.length, por }))
  }
  return x
}

/**
 * La imagen de cada carpeta leída. Se vuelve a leer si cambió la fecha de la carpeta (apareció o se fue un archivo) y, como los discos
 * FAT no la cambian, también al minuto. Un cover.jpg pisado con otro se nota aparte: la tapa chica va por su tamaño y su fecha.
 */
const leidas = new Map<string, { fecha: number; vence: number; imagen: Promise<string | null> }>()
const VENCE_MS = 60_000
/** Tira si la carpeta no se pudo leer. */
async function imagenDe(dir: string): Promise<string | null> {
  const fecha = fechaDeStat(await fs.promises.stat(dir))
  let x = leidas.get(dir)
  if (!x || x.fecha !== fecha || Date.now() >= x.vence) {
    const imagen = fs.promises.readdir(dir).then((hay) => {
      for (const n of FOLDER_NAMES) { const h = hay.find((y) => y.toLowerCase() === n); if (h) return path.join(dir, h) }
      return null
    })
    const nueva = { fecha, vence: Date.now() + VENCE_MS, imagen }
    leidas.set(dir, (x = nueva))
    imagen.catch(() => { if (leidas.get(dir) === nueva) leidas.delete(dir) })
  }
  return x.imagen
}

/**
 * La ruta de esa imagen; null si no hay; undefined si esta vez no se pudo leer la carpeta (disco dormido, ocupado, desconectado).
 * La carpeta es del disco si 8 de cada 10 de sus temas son del mismo que este (la regla de core/albums.ts). Nunca la de la raíz ni la
 * de un cajón («Descargas», «Varios»): ahí una imagen no es de nadie. En un disco doble, la del CD o la de arriba.
 */
export async function tapaDeSuCarpeta(db: Db, id: number, file: string): Promise<string | null | undefined> {
  const yo = db.prepare('SELECT root_id AS root, rel_path AS rel, album, artist FROM files WHERE id = ?').get(id) as (Fila & { root: number }) | undefined
  const suya = yo ? carpetaDe(yo.rel) : ''
  if (!yo || !suya) return null
  const disco = discParent(suya), carpetas = disco && disco !== suya ? [suya, disco] : [suya]
  let dir = path.dirname(file)
  for (const c of carpetas) {
    if (carpetaDeSueltos(c.split('/').pop()!)) return null
    const x = discosDe(db, yo.root, c, c === suya)
    if (!x.total || (x.por.get(de(yo)) ?? 0) < x.total * 0.8) return null
    let img: string | null
    try { img = await imagenDe(dir) } catch { return undefined }
    if (img) return img
    dir = path.dirname(dir)
  }
  return null
}
