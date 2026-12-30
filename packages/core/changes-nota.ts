// Por qué se propone un cambio pendiente (tabla `pending_nota`, v64), cuando lo arma algo que no es una herramienta de siempre y
// hace falta decirlo al lado del antes y el después. Se guarda como dato (un JSON) y se pasa a palabras al mostrarlo, en el idioma
// de la app. La primera: la corrección de lo que PAILA escribió desde otra canción (core/otra-cancion.ts, 13/12). La segunda: el año
// original de MusicBrainz para un tema que ya tiene uno más nuevo (D137, 14/12; core/musicbrainz.ts, correccionDeAnio), con su ⓘ.
// Cuando el cambio se vuelve a armar (otra herramienta lo propone de nuevo), se aplica, se descarta o el tema se va, la nota se va.
import type { Db } from './db'
import { textos } from '@paila/shared/idioma'
import { textoAnioOriginal, tipAnioOriginal } from '@paila/shared/anio-original'
import { desacuerdoTexto, type Desacuerdo } from '@paila/shared/version-grabacion'

/**
 * `otraCancion`: PAILA había escrito ese dato desde otra grabación (el sonido trajo otra canción del disco o del compilado). `de`: de
 * dónde sale lo que se propone ahora: lo que tenía antes, MusicBrainz por el nombre del tema, o nada (se vacía).
 */
export type NotaOtraCancion = { tipo: 'otraCancion'; campo: string; cancion: string; artista?: string | null; de: 'antes' | 'musicbrainz' | 'vacio' }
/** D137: `original`, el año en que salió el tema según MusicBrainz; `tuyo`, el que tenía. */
export type NotaAnioOriginal = { tipo: 'anioOriginal'; original: string; tuyo: string }
/**
 * D227: el código (ISRC) del archivo ayudó a encontrar el dato. `como`: sin nada, MusicBrainz tiene una grabación con ese código
 * que se llama como el tema y coincide con lo que dio el sonido o el nombre; 'solo', solo el código la encontró; 'deezer', Deezer dio
 * el nombre oficial; 'parecida', la del código solo se llama parecido; 'desacuerdo', el código y la otra fuente dicen versiones
 * distintas (`desacuerdo`). `grabacion`: cuál se encontró («Artista - Título (aclaración)»), para que se vea.
 */
export type NotaCodigo = { tipo: 'codigo'; como?: 'confirma' | 'solo' | 'deezer' | 'parecida' | 'desacuerdo'; /** con 'confirma': qué lo encontró */ fuente?: 'sonido' | 'nombre'; grabacion?: string; desacuerdo?: Desacuerdo }
/** El dato lo tenía la copia que va a la papelera y a la que queda le faltaba (core/heredar.ts). `de`: su archivo. */
export type NotaCopia = { tipo: 'copia'; de: string }
export type Nota = NotaOtraCancion | NotaAnioOriginal | NotaCodigo | NotaCopia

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
  copia: { es: (de: string) => `Lo tenía «${de}», la copia que va a la papelera`, en: (de: string) => `"${de}" had it, the copy that goes to the trash` },
  codigo: { es: 'Por el código de grabación del archivo', en: "From the file's recording code" },
  codigoDeezer: { es: 'Por el código de grabación del archivo, con Deezer', en: "From the file's recording code, via Deezer" },
  codigoParecida: { es: 'Por el código de grabación: se llama parecido, no igual', en: 'From the recording code: a similar name, not the same' },
  codigoTip: {
    es: 'El disco y el año se eligieron por el sonido o por el nombre, igual que sin código. El archivo además trae un código (ISRC) que dice qué grabación es, y MusicBrainz tiene con ese código la misma grabación que se encontró (o la misma toma en otra edición): por eso va tildado.',
    en: 'The album and the year were chosen by sound or by name, the same way as without a code. The file also carries a code (ISRC) that says which recording it is, and MusicBrainz has under that code the same recording that was found (or the same take in another edition): that is why it is ticked.',
  },
  confirmaSonido: { es: 'Por el sonido; el código de grabación lo confirma', en: 'By sound; the recording code confirms it' },
  confirmaNombre: { es: 'Por el nombre; el código de grabación lo confirma', en: 'By name; the recording code confirms it' },
  codigoSolo: { es: 'Solo por el código de grabación del archivo', en: "From the file's recording code only" },
  codigoSoloTip: {
    es: 'MusicBrainz tiene una grabación con el código (ISRC) del archivo y con el mismo título, artista y duración, pero ni el sonido ni el nombre la encontraron. El disco y el año son los de esa grabación sola, que puede ser una reedición o una recopilación: miralo antes de tildar.',
    en: "MusicBrainz has a recording with the file's code (ISRC) and the same title, artist and length, but neither the sound nor the name found it. The album and the year are those of that recording alone, which may be a reissue or a compilation: check it before ticking.",
  },
  desacuerdoTip: {
    es: 'El código (ISRC) del archivo apunta a otra grabación que la que se encontró por el otro camino, y no se puede decir que sean la misma toma. Lo que se propone sale del otro camino, no del código, y nada va tildado: fijate cuál es tu versión.',
    en: "The file's code (ISRC) points to a different recording than the one the other route found, and they cannot be said to be the same take. What is offered comes from the other route, not from the code, and nothing is ticked: check which version yours is.",
  },
  codigoDeezerTip: {
    es: 'MusicBrainz no tiene el código (ISRC) del archivo. Deezer sí, con otro nombre, y con ese nombre se encontró el tema en MusicBrainz.',
    en: "MusicBrainz does not have the file's code (ISRC). Deezer does, under another name, and that name was then found on MusicBrainz.",
  },
  codigoParecidaTip: {
    es: 'Con el código (ISRC) del archivo, MusicBrainz tiene una grabación que se llama parecido, no igual. Puede ser otra versión, o el código puede estar mal puesto: miralo antes de tildar.',
    en: "With the file's code (ISRC), MusicBrainz has a recording with a similar name, not the same one. It may be another version, or the code may be wrong: check it before ticking.",
  },
  encontrada: { es: (g: string) => `Grabación del código: ${g}.`, en: (g: string) => `Found by code: ${g}.` },
  tapaMusicbrainz: { es: 'esta es la del disco original del tema', en: "this is the original album's" },
})

const QUE: Record<string, () => string> = { album: () => T.album, year: () => T.year, genre: () => T.genre, track: () => T.track, cover: () => T.cover }

/** La nota en palabras: «PAILA había puesto el disco de otra canción (Vietnam, Jimmy Cliff); este es el de MusicBrainz para este tema». */
export function notaTexto(n: Nota): string {
  if (n.tipo === 'copia') return T.copia(n.de)
  if (n.tipo === 'anioOriginal') return textoAnioOriginal(n.original, n.tuyo)
  if (n.tipo === 'codigo') return n.como === 'confirma' ? (n.fuente === 'sonido' ? T.confirmaSonido : T.confirmaNombre) : n.como === 'desacuerdo' && n.desacuerdo ? desacuerdoTexto(n.desacuerdo) : n.como === 'deezer' ? T.codigoDeezer : n.como === 'parecida' ? T.codigoParecida : n.como === 'solo' ? T.codigoSolo : T.codigo
  const cancion = n.artista ? `${n.cancion}, ${n.artista}` : n.cancion
  const de = n.campo === 'cover' && n.de === 'musicbrainz' ? T.tapaMusicbrainz : T[n.de]
  return `${T.otraCancion((QUE[n.campo] ?? (() => T.dato))(), cancion)}; ${de}`
}

/** La nota guardada, en palabras, con su explicación si la lleva (undefined si no hay o no se entiende: una de una versión más nueva). */
export function leerNota(json: string | null | undefined): { texto: string; tip?: string } | undefined {
  if (!json) return undefined
  try {
    const n = JSON.parse(json) as Nota
    if (n?.tipo === 'otraCancion' && n.cancion) return { texto: notaTexto(n) }
    if (n?.tipo === 'anioOriginal' && n.original && n.tuyo) return { texto: notaTexto(n), tip: tipAnioOriginal() }
    if (n?.tipo === 'copia' && n.de) return { texto: notaTexto(n) }
    if (n?.tipo === 'codigo') return { texto: notaTexto(n), tip: `${n.grabacion ? `${T.encontrada(n.grabacion)} ` : ''}${n.como === 'desacuerdo' ? T.desacuerdoTip : n.como === 'deezer' ? T.codigoDeezerTip : n.como === 'parecida' ? T.codigoParecidaTip : n.como === 'solo' ? T.codigoSoloTip : T.codigoTip}` }
    return undefined
  } catch { return undefined }
}

/** Anota por qué se propone ese cambio (después de armarlo: armarlo de nuevo la borra). */
export function anotarNota(db: Db, fileId: number, field: string, n: Nota) {
  db.prepare(`INSERT INTO pending_nota (file_id, field, nota) VALUES (?, ?, ?)
    ON CONFLICT (file_id, field) DO UPDATE SET nota = excluded.nota`).run(fileId, field, JSON.stringify(n))
}
