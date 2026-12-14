// Corregir lo que PAILA escribió desde otra canción (13/12; docs/pruebas/2026-12-13-correccion-30.md). Hasta el 11/12, si el sonido
// (AcoustID) reconocía un tema como OTRA grabación ("Billie Jean" → "Vietnam"), Completar desde internet proponía el disco y el año de
// esa otra canción, y quedaron escritos. La regla ya se arregló (comoSeLlama, mb-pista.ts; y sonido-mb.ts usa las grabaciones de la
// huella que se llaman como el tema); esto arregla lo que quedó en los archivos. Primero decide qué es cada archivo de verdad (queEs:
// el tema de sus tags o la otra canción mal nombrada, que no se toca); después, de cada dato que puso PAILA desde la otra canción,
// propone lo que tenía antes, lo deja si coincide con algún lanzamiento de este tema, o pone el disco original del tema y su año
// (discoOriginal), o lo vacía. Arma Cambios pendientes con su nota; no escribe archivos.
import { visible, type Db } from './db'
import { versionRe } from './versionwords'
import { normalize } from './duplicates'
import { comoSeLlama } from './mb-pista'
import type { Changes } from './changes'
import type { MbResult } from './musicbrainz'
import { anotarNota, type Nota, type NotaOtraCancion } from './changes-nota'
import { sumadoAMano } from './revision-apagados'

/** Los datos que pone Completar desde internet desde MusicBrainz. */
const CAMPOS = ['album', 'year', 'genre', 'track'] as const
export type CampoOtra = (typeof CAMPOS)[number]

/** Un dato que PAILA escribió desde la otra canción y que el tema sigue teniendo. */
export interface Escrito { field: CampoOtra; ahora: string | null; antes: string | null; at: string }
export interface Afectado {
  fileId: number; rel: string; artist: string; title: string; duration: number | null
  /** la grabación que trajo el sonido (otra canción) */ otra: { titulo: string; artista: string | null }
  campos: Escrito[]
}

/**
 * Los temas afectados: lo que MusicBrainz contestó por el sonido es otra canción (comoSeLlama: 'otro') y el diario dice que
 * Completar desde internet le escribió el disco, el año, el género o el número, sin deshacer, y el tema sigue teniendo eso
 * (si lo cambiaste después, ya es tuyo y no se toca). `antes`: lo que tenía antes de la primera vez que PAILA lo cambió.
 */
export function afectados(db: Db): Afectado[] {
  const filas = db.prepare(`SELECT f.id, f.rel_path AS rel, f.artist, f.title, f.duration, f.album, f.year, f.genre, f.track, m.result FROM files f
    JOIN mb_lookup m ON m.file_id = f.id WHERE m.status = 'ok' AND ${visible('f')} ORDER BY f.rel_path`).all() as ({
      id: number; rel: string; artist: string | null; title: string | null; duration: number | null; result: string
    } & Record<CampoOtra, string | null>)[]
  const diario = db.prepare(`SELECT j.field, j.before, j.after, j.applied_at AS at FROM journal j JOIN journal_source s ON s.journal_id = j.id
    WHERE j.file_id = ? AND s.source = 'internet' AND j.undone_at IS NULL AND j.field IN ('album', 'year', 'genre', 'track') ORDER BY j.id`)
  const out: Afectado[] = []
  for (const f of filas) {
    let r: Partial<MbResult>
    try { r = JSON.parse(f.result) as Partial<MbResult> } catch { continue }
    if (!f.artist || !f.title || comoSeLlama(f.title, r.title) !== 'otro' || escritoDistinto(f, r)) continue
    const campos: Escrito[] = []
    const todo = diario.all(f.id) as { field: string; before: string | null; after: string | null; at: string }[]
    for (const field of CAMPOS) {
      const js = todo.filter((j) => j.field === field)
      const ultimo = js.at(-1)
      if (!ultimo || (ultimo.after ?? '') !== (f[field] ?? '')) continue
      campos.push({ field, ahora: f[field], antes: js[0].before, at: ultimo.at })
    }
    if (campos.length) out.push({ fileId: f.id, rel: f.rel, artist: f.artist, title: f.title, duration: f.duration, otra: { titulo: r.title!, artista: primerArtista(r.artist) }, campos })
  }
  return out
}

/**
 * El artista de la otra canción, para la nota: MusicBrainz lo guarda con los artistas pegados ("Sugar RaySuper Cat"); queda el
 * primero ("Sugar Ray"). Un apellido como "McCartney" o un nombre corto ("DeBarge") no se corta.
 */
export function primerArtista(s: string | null | undefined): string | null {
  if (!s) return null
  for (let i = 4; i < s.length; i++) {
    if (/\p{Ll}/u.test(s[i - 1]) && /\p{Lu}/u.test(s[i]) && !/\bMa?c$/.test(s.slice(0, i))) return s.slice(0, i)
  }
  return s
}

/** Cuántas letras cambian de una palabra a la otra (agregar, sacar o cambiar una). */
function distancia(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const fila = [i]
    for (let j = 1; j <= b.length; j++) fila[j] = Math.min(prev[j] + 1, fila[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = fila
  }
  return prev[b.length]
}

/**
 * ¿Es el mismo tema escrito distinto? Mismo artista y el título cambia en una sola letra ("Finjeme" / "Fingeme", Marejada): no es
 * otra canción y lo que se le puso es de este tema (revisión del 13/12). Con títulos cortos no: "Rose" / "Roar" son otra cosa.
 */
export function escritoDistinto(t: { artist: string | null; title: string | null }, r: { artist?: string | null; title?: string | null }): boolean {
  if (!t.artist || !t.title || !r.artist || !r.title) return false
  const a = normalize(t.artist), b = normalize(r.artist)
  if (!a || !b || (a !== b && !a.includes(b) && !b.includes(a))) return false
  const x = normalize(t.title).replace(/ /g, ''), y = normalize(r.title).replace(/ /g, '')
  return x !== y && Math.min(x.length, y.length) >= 6 && distancia(x, y) <= 1
}

/** Con qué nombre se pregunta (el mismo `q` que guarda musicbrainz.ts en `mb_lookup`). */
export const consultaDe = (t: { artist: string; title: string }) => `${normalize(t.artist)}|${normalize(t.title)}`

// ---------- qué es el archivo de verdad, y el disco original del tema (segunda vuelta, 13/12) ----------

/** Lo que dice AcoustID por la huella del archivo, con cuántas veces se mandó cada grabación (`sources`, meta=sources). */
export interface HuellaRes { score: number; recordings?: { id?: string; title?: string; duration?: number | null; sources?: number; artists?: { name: string }[] }[] }
type Credito = { name?: string; artist?: { name?: string } }[]
/** Una edición de MusicBrainz, como viene en una grabación (inc=releases+release-groups+artist-credits, o en la búsqueda). */
export interface MbEdicion {
  id: string; title: string; date?: string; status?: string; 'artist-credit'?: Credito
  'release-group'?: { id?: string; title?: string; 'primary-type'?: string | null; 'secondary-types'?: string[]; 'first-release-date'?: string }
}
/** Una grabación de MusicBrainz con sus ediciones. `deHuella`: es una de las que AcoustID da para el archivo. */
export interface MbGrabacion { id: string; title: string; length?: number | null; 'artist-credit'?: Credito; releases?: MbEdicion[]; deHuella?: boolean }
/** Todo lo que se sabe del tema en internet: la huella y las grabaciones del tema (de la huella y por el nombre). */
export interface DatosTema { huella: HuellaRes[]; grabaciones: MbGrabacion[] }

const nombres = (c: Credito | undefined) => (c ?? []).map((x) => normalize(x.name ?? x.artist?.name ?? '')).filter(Boolean)
/** ¿Alguno de esos artistas es el del tema? ("Jowell & Randy" está en "Jowell & Randy, Guelo Star, J King & Maximan") */
const deEsteArtista = (artista: string, ns: string[]) => { const a = normalize(artista); return ns.some((n) => n.length > 1 && (a.includes(n) || n.includes(a))) }
/** ¿Se llama como el tema? Igual, o una letra distinta en un título largo ("Bron-Y-Aur" / "Bron-Yr-Aur"). De la huella alcanza con parecido. */
function seLlamaComo(tema: string, titulo: string | undefined, deHuella = false): boolean {
  const c = comoSeLlama(tema, titulo)
  if (c === 'igual' || (deHuella && c === 'parecido')) return true
  const x = normalize(tema).replace(/ /g, ''), y = normalize(titulo ?? '').replace(/ /g, '')
  return Math.min(x.length, y.length) >= 6 && distancia(x, y) <= 1
}

/** Dónde se ve que un archivo parece de verdad la otra canción (mal nombrado). */
export type Identidad = { es: 'este' } | { es: 'otra'; porque: 'soloOtra' | 'duracion' | 'masVeces' }

/**
 * ¿El archivo es el tema que dicen sus tags, o la otra canción mal nombrada? La huella de AcoustID agrupa grabaciones que suenan
 * igual, y a veces alguien le asoció una que no es (a "Billie Jean" la asociaron una vez con "Vietnam"). Se miran las grabaciones
 * de la huella que se llaman como el tema (de su artista) y las que se llaman como la otra: cuántas veces se mandó cada una y cuánto
 * duran contra el archivo.
 * - Si la huella solo conoce la otra canción, es la otra; salvo que esa otra se haya mandado una sola vez y MusicBrainz conozca
 *   este tema por su nombre ("Esa malvada" de Volcan: la otra es un "Rock Man" de "Backing Track", mandado una vez).
 * - Si una dura como el archivo (2 s) y la otra no (3 s más lejos), es esa ("Last Step" dura 453 s, el archivo 457 y la otra 458).
 * - Si no, la que se mandó más veces.
 */
export function queEs(a: Pick<Afectado, 'artist' | 'title' | 'duration' | 'otra'>, d: DatosTema): Identidad {
  const recs = d.huella.filter((h) => h.score >= 0.85).flatMap((h) => h.recordings ?? [])
  const este = recs.filter((r) => seLlamaComo(a.title, r.title, true) && deEsteArtista(a.artist, (r.artists ?? []).map((x) => normalize(x.name))))
  const otra = recs.filter((r) => comoSeLlama(a.otra.titulo, r.title) !== 'otro' && !este.includes(r))
  const veces = (xs: typeof recs) => xs.reduce((n, r) => n + (r.sources ?? 1), 0)
  if (!este.length) {
    const porNombre = d.grabaciones.some((r) => !r.deHuella && seLlamaComo(a.title, r.title) && deEsteArtista(a.artist, nombres(r['artist-credit'])))
    return veces(otra) <= 1 && porNombre ? { es: 'este' } : { es: 'otra', porque: 'soloOtra' }
  }
  const lejos = (xs: typeof recs) => Math.min(...xs.filter((r) => r.duration && a.duration).map((r) => Math.abs(r.duration! - a.duration!)))
  const dEste = lejos(este), dOtra = lejos(otra)
  if (Number.isFinite(dEste) && Number.isFinite(dOtra)) {
    if (dEste <= 2 && dOtra - dEste >= 3) return { es: 'este' }
    if (dOtra <= 2 && dEste - dOtra >= 3) return { es: 'otra', porque: 'duracion' }
  }
  return veces(este) >= veces(otra) ? { es: 'este' } : { es: 'otra', porque: 'masVeces' }
}

/** Una edición de este tema, lista para elegir. */
export interface Edicion { grupo: string; disco: string; tipo: string | null; secundarios: string[]; fecha: string; anio: string | null; oficial: boolean; delArtista: boolean }
/** Vivos, recopilaciones con otro tipo y homenajes que no dicen serlo en su tipo. */
const RARO = /\b(live|en vivo|unplugged|ac[uú]stico|greatest hits|grandes [eé]xitos|best of|lo mejor de|karaoke|tribute|tributo)\b/i
/** El tema es otra mezcla (remix, edit, dub… entre paréntesis o corchetes, con las palabras de versionwords.ts): su disco puede ser uno de remixes. */
const MEZCLA = versionRe(['mezcla'])
const esMezcla = (titulo: string) => { const i = titulo.search(/[([]/); return i >= 0 && MEZCLA.test(titulo.slice(i)) }

/** Las ediciones de este tema: de las grabaciones que se llaman como el tema y son de su artista, una por grupo de lanzamiento. */
export function edicionesDe(a: Pick<Afectado, 'artist' | 'title'>, recs: MbGrabacion[]): Edicion[] {
  const out = new Map<string, Edicion>()
  for (const r of recs) {
    const deRec = nombres(r['artist-credit'])
    if (!seLlamaComo(a.title, r.title, r.deHuella) || !deEsteArtista(a.artist, deRec)) continue
    for (const e of r.releases ?? []) {
      const g = e['release-group'] ?? {}
      const grupo = g.id ?? `${e.title}|${e.id}`
      // la del grupo (cuándo salió el disco por primera vez); si no la tiene, la de esta edición
      const fecha = [g['first-release-date'], e.date].find((x): x is string => !!x && /^\d{4}/.test(x)) ?? ''
      const credito = nombres(e['artist-credit'])
      const delArtista = !credito.length || (!credito.includes('various artists') && (deEsteArtista(a.artist, credito) || credito.some((n) => deRec.includes(n))))
      const nueva: Edicion = { grupo, disco: g.title ?? e.title, tipo: g['primary-type'] ?? null, secundarios: g['secondary-types'] ?? [], fecha, anio: fecha.slice(0, 4) || null, oficial: e.status === 'Official', delArtista }
      const antes = out.get(grupo)
      if (!antes) { out.set(grupo, nueva); continue }
      // del mismo grupo: la fecha más vieja, y oficial / del artista si alguna edición lo es
      if (fecha && (!antes.fecha || cuando(nueva) < cuando(antes))) { antes.fecha = fecha; antes.anio = nueva.anio }
      antes.oficial ||= nueva.oficial
      antes.delArtista ||= nueva.delArtista
    }
  }
  return [...out.values()]
}

/**
 * ¿Es un disco del tema que se puede proponer? Oficial, del artista, álbum, simple o EP, sin vivos ni recopilaciones. Una banda de
 * sonido del artista sí (el simple de "Boss Bitch", Doja Cat; "Purple Rain" es una); de remixes, solo si el tema es un remix.
 */
export function edicionBuena(a: Pick<Afectado, 'title'>, e: Edicion): boolean {
  const remixOk = esMezcla(a.title)
  return e.oficial && e.delArtista && !!e.anio && ['Album', 'Single', 'EP'].includes(e.tipo ?? '')
    && e.secundarios.every((s) => s === 'Soundtrack' || (remixOk && s === 'Remix')) && !RARO.test(e.disco) && !/\s[+/]\s/.test(e.disco)
}
/** Para ordenar por fecha: una fecha con solo el año ("2019") va después de las de ese año con mes y día (no se sabe cuándo fue). */
const cuando = (e: Edicion) => e.fecha.padEnd(10, '~')

/**
 * El disco donde salió el tema por primera vez y su año (el autor, 13/12: «Billie Jean» → Thriller, 1982, no Thriller 25): de sus
 * discos buenos (edicionBuena), el álbum más viejo si salió hasta un año después del primero (el simple de adelanto sale antes: "Roar"
 * va en PRISM, "Chantaje" en El Dorado); si no, el más viejo (un simple que nunca entró en un álbum: "Que tire pa lante"). Las
 * reediciones aniversario son otro grupo de lanzamiento, más nuevo: no ganan. null si no hay ninguno bueno.
 */
export function discoOriginal(a: Pick<Afectado, 'title'>, eds: Edicion[]): { disco: string; anio: string; grupo: string } | null {
  const buenas = eds.filter((e) => edicionBuena(a, e)).sort((x, y) => cuando(x).localeCompare(cuando(y)) || orden(x) - orden(y))
  if (!buenas.length) return null
  const primero = Number(buenas[0].anio)
  const e = buenas.find((x) => x.tipo === 'Album' && Number(x.anio) <= primero + 1) ?? buenas[0]
  return { disco: e.disco, anio: e.anio!, grupo: e.grupo }
}
const orden = (e: Edicion) => ['Album', 'EP', 'Single'].indexOf(e.tipo ?? '')

/** Lo que se propone para un dato: `valor` null = vaciarlo. */
export interface Correccion { fileId: number; field: CampoOtra | 'cover'; ahora: string | null; valor: string | null; de: NotaOtraCancion['de']; nota: Nota }

const igual = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && normalize(a) === normalize(b)

/**
 * Qué proponer para cada dato de un tema afectado que es lo que dicen sus tags (queEs: 'este'). `eds`: las ediciones de ESTE tema
 * (edicionesDe); `grupoEscrito`: el grupo de lanzamiento del disco que PAILA escribió desde la otra canción, si se sabe.
 * - Lo que tenía antes de PAILA, si tenía algo.
 * - Un dato que coincide con algún lanzamiento de este tema queda (el autor, 13/12: no vaciar lo que puede estar bien): el disco, si
 *   es uno de sus discos (por el nombre o por el grupo); el año, si es el de alguno de sus discos y el disco no cambia.
 * - Si no, el disco original del tema y su año (discoOriginal); si no hay uno bueno, se vacía.
 */
export function corregir(a: Afectado, eds: Edicion[], grupoEscrito: string | null = null): Correccion[] {
  const orig = discoOriginal(a, eds)
  const hoy = (f: CampoOtra) => a.campos.find((c) => c.field === f)
  const esDisco = (s: string | null) => !!s && (eds.some((e) => igual(e.disco, s)) || (!!grupoEscrito && eds.some((e) => e.grupo === grupoEscrito)))
  const esAnio = (s: string | null) => !!s && eds.some((e) => e.anio === s)
  const out: Correccion[] = []
  const nota = (field: CampoOtra, de: NotaOtraCancion['de']): Nota => ({ tipo: 'otraCancion', campo: field, cancion: a.otra.titulo, artista: a.otra.artista, de })
  const poner = (e: Escrito, valor: string | null, de: NotaOtraCancion['de']) => {
    if ((e.ahora ?? '') === (valor ?? '')) return
    out.push({ fileId: a.fileId, field: e.field, ahora: e.ahora, valor, de, nota: nota(e.field, de) })
  }
  // el disco: ¿queda el de hoy o cambia?
  const album = hoy('album')
  const albumQueda = !album || !!album.antes?.trim() || esDisco(album.ahora)
  for (const e of a.campos) {
    if (e.antes?.trim()) { poner(e, e.antes, 'antes'); continue }
    if (e.field === 'album') {
      if (albumQueda) continue
      // un simple que se llama como el tema va escrito como el título del tema ("Que tire pa lante" → "Que Tire Pa Lante")
      const disco = orig && igual(orig.disco, a.title) ? a.title : orig?.disco ?? null
      poner(e, disco, orig ? 'musicbrainz' : 'vacio')
    } else if (e.field === 'year') {
      if (albumQueda) {
        if (esAnio(e.ahora)) continue
        // el año del disco que queda (si es de este tema) o el del disco original
        const delDisco = album?.ahora ? eds.filter((x) => igual(x.disco, album.ahora) && x.anio).map((x) => x.anio!).sort()[0] : undefined
        const v = delDisco ?? orig?.anio ?? null
        poner(e, v, v ? 'musicbrainz' : 'vacio')
      } else {
        // el disco cambia: va el año del disco nuevo; sin disco nuevo, queda si es el de algún lanzamiento de este tema
        if (!orig && esAnio(e.ahora)) continue
        poner(e, orig?.anio ?? null, orig ? 'musicbrainz' : 'vacio')
      }
    } else {
      // el género y el número de pista de la otra canción: sin el dato de este tema, se vacían
      poner(e, null, 'vacio')
    }
  }
  return out
}

/** La tapa que PAILA le puso al tema después de escribirle el disco de la otra canción (la de ese disco), si sigue siendo la última. */
export interface TapaEscrita { ahora: string; antes: string | null }
export function tapaDeOtra(db: Db, a: Afectado): TapaEscrita | null {
  const album = a.campos.find((c) => c.field === 'album')
  if (!album) return null
  const js = db.prepare("SELECT before, after, applied_at AS at FROM journal WHERE file_id = ? AND field = 'cover' AND undone_at IS NULL ORDER BY id").all(a.fileId) as { before: string | null; after: string | null; at: string }[]
  const desde = js.filter((j) => j.at >= album.at)
  const ultimo = js.at(-1)
  return ultimo?.after && desde.length ? { ahora: ultimo.after, antes: desde[0].before } : null
}

/**
 * La tapa, si el disco cambia: era la del disco de la otra canción ("Roar" tenía la de One of the Boys, "Bron-Y-Aur Stomp" la de
 * Led Zeppelin II). Vuelve a la que tenía antes; si no tenía, va `nueva` (la del disco original, de Cover Art Archive). Sin ninguna
 * de las dos queda la de hoy: sacarla deja el tema sin tapa y puede ser la de una edición del tema ("Los hippies" salió en "Jessico
 * Carolo", con la tapa de Jessico).
 */
export function corregirTapa(a: Afectado, tapa: TapaEscrita | null, cs: Correccion[], nueva: string | null): Correccion | null {
  if (!tapa || !cs.some((c) => c.fileId === a.fileId && c.field === 'album')) return null
  if (!tapa.antes && !nueva) return null
  const [valor, de]: [string | null, NotaOtraCancion['de']] = tapa.antes ? [tapa.antes, 'antes'] : [nueva, 'musicbrainz']
  return { fileId: a.fileId, field: 'cover', ahora: tapa.ahora, valor, de, nota: { tipo: 'otraCancion', campo: 'cover', cancion: a.otra.titulo, artista: a.otra.artista, de } }
}

/**
 * Arma las correcciones como Cambios pendientes (de internet: es lo que corrige), las deja tildadas como elegidas (no como algo que
 * Ordenar armó sola) y les anota la nota. No escribe archivos. Devuelve cuántas quedaron armadas.
 */
export function armar(db: Db, changes: Changes, cs: Correccion[]): number {
  // solo lo que armó esta corrida lleva la nota: un cambio de ese tema y dato que ya estaba de antes (y que stageMany no tocó porque
  // el tema cambió o lo retuvo) no es de la otra canción (revisión del 13/12, m9)
  const fila = (c: Correccion) => db.prepare('SELECT after, created_at AS at FROM pending_changes WHERE file_id = ? AND field = ?').get(c.fileId, c.field) as { after: string | null; at: string } | undefined
  const antes = new Map(cs.map((c) => [c, fila(c)]))
  const r = changes.stageMany(cs.map((c) => ({ id: c.fileId, field: c.field, value: c.valor, expect: c.ahora, source: 'internet' as const })))
  const armadas = cs.filter((c) => {
    const ahora = fila(c), era = antes.get(c)
    return !!ahora && (!era || era.at !== ahora.at || era.after !== ahora.after)
  })
  for (const c of armadas) anotarNota(db, c.fileId, c.field, c.nota)
  sumadoAMano(db, { cambios: armadas.map((c) => ({ id: c.fileId, field: c.field })) })
  return r.staged
}
