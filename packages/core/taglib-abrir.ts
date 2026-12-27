// Abre un archivo con node-taglib-sharp para sus tags. En un MP3 la librería busca el primer cuadro de audio solo en los 1024
// bytes que siguen a la etiqueta ID3: si el archivo trae más relleno de ceros que eso, tira «MPEG audio header not found» y no
// deja ni leer ni escribir tags. Pasó con «Lucille.mp3» y «I Kissed A Girl» en cada Aplicar (17/12). En ese caso, y solo si entre
// el tag y el audio hay nada más que ceros, se abre sin leer las propiedades del audio (PAILA no las usa: las saca ffprobe).
// Cualquier otro archivo que la librería no abre (un tag roto, uno que no es audio) sigue fallando como siempre: lo arreglan
// readRepaired (mp3-raros) o queda afuera.
import fs from 'node:fs'
import path from 'node:path'
import { File, ReadStyle } from 'node-taglib-sharp'
import { DE_BLOQUES } from './bloques'
import { ArchivoBloques } from './bloques-tags'

const HASTA = 256 * 1024

/** ¿Después de los tags ID3 (o desde el principio) hay solo ceros y después un cuadro de MPEG? */
export function soloCerosHastaElAudio(file: string): boolean {
  const fd = fs.openSync(file, 'r')
  try {
    const b = Buffer.alloc(HASTA)
    const n = fs.readSync(fd, b, 0, HASTA, 0)
    let at = 0
    while (at + 10 <= n && b.toString('latin1', at, at + 3) === 'ID3') {
      if ((b[at + 6] | b[at + 7] | b[at + 8] | b[at + 9]) & 0x80) return false // tamaño roto
      at += 10 + ((b[at + 6] << 21) | (b[at + 7] << 14) | (b[at + 8] << 7) | b[at + 9]) + (b[at + 5] & 0x10 ? 10 : 0)
    }
    let i = at
    while (i < n && b[i] === 0) i++
    if (i === at || i + 4 > n) return false
    return b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0 && (b[i + 1] & 0x06) !== 0 && (b[i + 2] & 0xf0) !== 0xf0
  } finally { fs.closeSync(fd) }
}

/** Un WAV o un AIFF, con todos sus lugares (core/bloques-tags.ts); null si no lo es. */
export const deBloques = (file: string): ArchivoBloques | null => (DE_BLOQUES.has(path.extname(file).slice(1).toLowerCase()) ? ArchivoBloques.abrir(file) : null)

export function abrirTags(file: string): File {
  const b = deBloques(file)
  if (b) return b as unknown as File // de la librería, solo lo que PAILA usa: `tag`, `getTag`, `tagTypes`, `save` y `dispose`
  try {
    return File.createFromPath(file)
  } catch (e) {
    if (/MPEG audio header not found/.test(String((e as Error)?.message ?? e)) && soloCerosHastaElAudio(file)) return File.createFromPath(file, undefined, ReadStyle.None)
    throw e
  }
}
