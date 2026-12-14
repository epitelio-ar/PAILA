// Por qué se propone un cambio pendiente (tabla `pending_nota`, v64), cuando lo arma algo que no es una herramienta de siempre y
// hace falta decirlo al lado del antes y el después. Se guarda como dato (un JSON) y se pasa a palabras al mostrarlo, en el idioma
// de la app. La primera: la corrección de lo que PAILA escribió desde otra canción (core/otra-cancion.ts, 13/12).
// Cuando el cambio se vuelve a armar (otra herramienta lo propone de nuevo), se aplica, se descarta o el tema se va, la nota se va.
import type { Db } from './db'
import { textos } from '@paila/shared/idioma'

/**
 * `otraCancion`: PAILA había escrito ese dato desde otra grabación (el sonido trajo otra canción del disco o del compilado). `de`: de
 * dónde sale lo que se propone ahora: lo que tenía antes, MusicBrainz por el nombre del tema, o nada (se vacía).
 */
export type Nota = { tipo: 'otraCancion'; campo: string; cancion: string; artista?: string | null; de: 'antes' | 'musicbrainz' | 'vacio' }

const T = textos({
  album: { es: 'el disco', en: 'the album' },
  year: { es: 'el año', en: 'the year' },
  genre: { es: 'el género', en: 'the genre' },
  track: { es: 'el número de pista', en: 'the track number' },
  cover: { es: 'la tapa del disco', en: 'the album cover' },
  dato: { es: 'un dato', en: 'a detail' },
  otraCancion: {
    es: (que: string, cancion: string) => `PAILA había puesto ${que} de otra canción (${cancion})`,
    en: (que: string, cancion: string) => `PAILA had set ${que} of another song (${cancion})`,
  },
  antes: { es: 'vuelve a lo que tenía', en: 'back to what it had' },
  musicbrainz: { es: 'este es el de MusicBrainz para este tema', en: "this is MusicBrainz's for this track" },
  vacio: { es: 'no se encontró el bueno: queda vacío', en: "the right one wasn't found: it's left empty" },
  tapaMusicbrainz: { es: 'esta es la del disco original del tema', en: "this is the original album's" },
})

const QUE: Record<string, () => string> = { album: () => T.album, year: () => T.year, genre: () => T.genre, track: () => T.track, cover: () => T.cover }

/** La nota en palabras: «PAILA había puesto el disco de otra canción (Vietnam, Jimmy Cliff); este es el de MusicBrainz para este tema». */
export function notaTexto(n: Nota): string {
  const cancion = n.artista ? `${n.cancion}, ${n.artista}` : n.cancion
  const de = n.campo === 'cover' && n.de === 'musicbrainz' ? T.tapaMusicbrainz : T[n.de]
  return `${T.otraCancion((QUE[n.campo] ?? (() => T.dato))(), cancion)}; ${de}`
}

/** La nota guardada, en palabras (undefined si no hay o no se entiende: una de una versión más nueva). */
export function leerNota(json: string | null | undefined): string | undefined {
  if (!json) return undefined
  try {
    const n = JSON.parse(json) as Nota
    return n?.tipo === 'otraCancion' && n.cancion ? notaTexto(n) : undefined
  } catch { return undefined }
}

/** Anota por qué se propone ese cambio (después de armarlo: armarlo de nuevo la borra). */
export function anotarNota(db: Db, fileId: number, field: string, n: Nota) {
  db.prepare(`INSERT INTO pending_nota (file_id, field, nota) VALUES (?, ?, ?)
    ON CONFLICT (file_id, field) DO UPDATE SET nota = excluded.nota`).run(fileId, field, JSON.stringify(n))
}
