// Varios géneros por tema en los tags (decisión del 13/11, `shared/generos.ts`): cómo se escriben en un MP3 para que el
// escaneo (ffprobe) los lea todos, y cómo se lee el género de un ID3v2.3 tal como está escrito. Lo usa core/tagio.ts.
import fs from 'node:fs'
import { TagTypes, type File, type Id3v2Tag } from 'node-taglib-sharp'
import { resolver } from './id3-desincronizado'

/** Las versiones de ID3v2 del MP3 (si tiene). */
export const id3v2 = (f: File) => ((f.tagTypes & TagTypes.Id3v2) !== 0 ? (f.getTag(TagTypes.Id3v2, false) as Id3v2Tag | undefined) : undefined)

/**
 * Varios géneros por tema (decisión del 13/11, `shared/generos.ts`). En un MP3 van en UN solo texto, "Deep House; Tech House", en
 * ID3v2.3 y en ID3v2.4: así lo lee igual todo el mundo. ffprobe (el escaneo) lee de un ID3v2.4 con varios valores solo el
 * primero, y de un ID3v2.3 "Deep House/Tech House" entero, como si fuera un género solo (y "Pop/Rock" sí es uno): con valores
 * separados, el segundo género se perdía o se pegaba al principal (11/12). En FLAC, M4A y demás, cada uno por separado.
 */
export function genresToWrite(f: File, s: string | null): string[] {
  const parts = s ? s.split('; ').filter((x) => x !== '') : []
  return id3v2(f) && parts.length > 1 ? [parts.join('; ')] : parts
}

/**
 * El género de un ID3v2.3 tal como está escrito en el archivo. La librería parte ese cuadro por "/" y por ";" (lee "Rap/Hip Hop"
 * como dos géneros y "Deep House; Tech House" como "Deep House" y " Tech House"), así que se lee el texto directo: es lo que lee
 * el escaneo, deshacer lo deja igual y "Rap/Hip Hop" sigue siendo un género (`shared/generos.ts`). null si no se puede leer
 * así (otra versión, número de género viejo "(17)"): ahí vale lo de la librería.
 */
export function rawGenreId3v23(file: string): string | null {
  let fd: number | null = null
  try {
    fd = fs.openSync(file, 'r')
    const head = Buffer.alloc(10)
    if (fs.readSync(fd, head, 0, 10, 0) < 10 || head.toString('latin1', 0, 3) !== 'ID3' || head[3] !== 3) return null
    const size = ((head[6] & 0x7f) << 21) | ((head[7] & 0x7f) << 14) | ((head[8] & 0x7f) << 7) | (head[9] & 0x7f)
    let tag: Buffer = Buffer.alloc(Math.min(size, 4 * 1024 * 1024))
    fs.readSync(fd, tag, 0, tag.length, 10)
    if (head[5] & 0x80) { const r = resolver(tag, 3, !!(head[5] & 0x40)); if (!r) return null; tag = r.datos }
    let i = head[5] & 0x40 ? 4 + tag.readUInt32BE(0) : 0 // encabezado extendido
    while (i + 10 <= tag.length) {
      const id = tag.toString('latin1', i, i + 4), len = Math.min(tag.readUInt32BE(i + 4), tag.length - i - 10) // el último puede decir de más
      if (!/^[A-Z0-9]{4}$/.test(id)) return null
      if (id === 'TCON' && len) {
        if (tag[i + 9] & 0xc0) return null // comprimido o cifrado
        const body = tag.subarray(i + 11, i + 10 + len), enc = tag[i + 10]
        let text: string
        if (enc === 0) text = body.toString('latin1')
        else if (enc === 1) text = body[0] === 0xfe && body[1] === 0xff ? Buffer.from(body.subarray(2)).swap16().toString('utf16le') : body.subarray(body[0] === 0xff && body[1] === 0xfe ? 2 : 0).toString('utf16le')
        else return null
        text = text.replace(/\u0000+$/, '')
        return /^\(\d+\)|\u0000/.test(text) ? null : text
      }
      i += 10 + len
    }
    return null
  } catch { return null } finally { if (fd != null) fs.closeSync(fd) }
}

/** El género como está escrito: el de un ID3v2.3, directo del archivo; si no, el de la librería (varios valores unidos con "; "). */
export function genresRead(f: File, file: string): string {
  const v2 = id3v2(f)
  if (v2?.version === 3) { const raw = rawGenreId3v23(file); if (raw != null) return raw; return v2.genres.map((g) => g.trim()).filter(Boolean).join('; ') }
  return f.tag.joinedGenres
}
