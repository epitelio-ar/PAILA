// Ordenar e internet, una sola vez (MASTERPLAN-5, 2.2 y etapa 3): después de las carpetas, PAILA pregunta si busca en internet lo
// que falta (el nombre oficial, el disco y la tapa). Con el OK, que queda guardado en la base, corren solos los trabajos de siempre
// (nombres oficiales, MusicBrainz, tapas: ipc/ordenar-internet.ts) y lo seguro se suma a la lista tildado. Lo dudoso también se
// suma, pero sin tildar: queda a la vista en "De internet", no se aplica si no lo tildás y se acepta de una por tipo. Lo que casi
// siempre está mal (el disco y el año de una recopilación) no se propone (`criterioMb`). El género de MusicBrainz entra si llena
// uno vacío (el autor, 13/11). El año original de un tema que ya tiene uno más nuevo (una reedición) se ofrece como corrección, sin
// tildar y con la nota «Año original: 1982 (el tuyo dice 2008)» (D137, 14/12). Nada de esto toca archivos: escribe Aplicar.
import type { Db } from './db'
import type { Changes } from './changes'
import { enLetrasLatinas, type MbFill, type MbProposal } from './musicbrainz'
import { mismoArtista } from './mismo-artista'
import type { Proposal } from './tagactions'
import type { TidyReview } from '@paila/shared/types'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import { CLAVE_REGLAS_NOMBRES, reglasGuardadas } from './tidy-reglas'
import { apagar, claveCambio } from './revision-apagados'
import { anotarNota, type Nota } from './changes-nota'
import { guardarAjuste, leerAjuste } from './datos/ajustes'

const CLAVE = 'ordenar.internet'
const CUANDO = 'ordenar.internet.at'
/** Cada cuánto vuelve a buscar sola lo nuevo al entrar a Ordenar (lo ya buscado no se vuelve a pedir). */
export const CADA = 24 * 60 * 60 * 1000

const leer = (db: Db, k: string) => leerAjuste(db, k)
const guardar = (db: Db, k: string, v: string) =>
  guardarAjuste(db, k, v)

/** Qué contestó: 'si' (buscá), 'no' (ahora no) o null (todavía no se le preguntó). */
export function internetElegido(db: Db): 'si' | 'no' | null {
  const v = leer(db, CLAVE)
  return v === 'si' || v === 'no' ? v : null
}

/**
 * Guarda la respuesta. Con el OK, los nombres oficiales pasan a estar entre las reglas de nombres: el perfil de fábrica no la trae,
 * y sin ella lo que encuentra internet no se proponía nunca.
 */
export function elegirInternet(db: Db, si: boolean) {
  guardar(db, CLAVE, si ? 'si' : 'no')
  if (!si) return
  const reglas = reglasGuardadas((k) => leer(db, k))
  if (reglas.includes('oficial')) return
  guardar(db, CLAVE_REGLAS_NOMBRES, JSON.stringify([...reglas, 'oficial' satisfies TidyRule]))
  // las que reglasGuardadas suma sola a las guardadas viejas ya van en la lista: que no se vuelvan a sumar
  for (const k of ['tidy.reglas.dicc', 'tidy.reglas.aprendidas', 'tidy.reglas.vinilo']) guardar(db, k, '1')
}

/** ¿Toca buscar de nuevo? Con el OK y si pasó un día desde la última vez (o nunca terminó una vuelta). */
export function tocaBuscar(db: Db, ahora = Date.now()): boolean {
  if (internetElegido(db) !== 'si') return false
  const at = Number(leer(db, CUANDO) ?? 0)
  return !at || ahora - at >= CADA
}
export const anotarBusqueda = (db: Db, ahora = Date.now()) => guardar(db, CUANDO, String(ahora))

/**
 * El criterio de lo que trae MusicBrainz (docs/pruebas/mp5-internet-dudoso.md, 13/11). Revisado a mano con la base del autor:
 * de un disco "sospechoso" (recopilación, en vivo, remix, pirata) el disco salía bien 1 de cada 24 y el año 7 de cada 28 (es el de
 * la recopilación: "Thriller" 1992, "Comfortably Numb" 2008): no se propone, ni siquiera sin tildar (eran 456 de 472 dudosos). Lo
 * mismo con un disco que por el nombre es una recopilación aunque MusicBrainz no lo marque ("Tektones #3 (Selected By T78)").
 * Confianza alta y disco normal: tildado. Confianza media y disco normal (3 de 4 bien): sin tildar, para aceptar de una por tipo.
 * El género que llena uno vacío, como el resto (el autor, 13/11: varios géneros por tema, uno a la vista; shared/generos.ts). Solo
 * llena lo vacío: nunca pisa un dato (lo escrito a mano manda).
 */
export type QueHacer = 'tildar' | 'dudoso' | 'descartar'
const RECOPILACION = /\b(?:selected by|presents|mixed by|compiled by|vol\.?\s*\d+|volume\s*\d+|#\s?\d+|hits|best of|greatest|collection|essentials|sampler|anthems|clubland|bravo|now that|megamix)\b/i
export const pareceRecopilacion = (album: string | null) => !!album && RECOPILACION.test(album)
export function criterioMb(p: Pick<MbProposal, 'confidence' | 'suspicious' | 'album'>, campo: string, original = false): QueHacer {
  // el género sale de los tags del tema en MusicBrainz, no del disco: un vivo o una recopilación no lo cambian. Llena uno vacío
  // (MusicBrainz nunca pisa): con confianza alta, tildado (el autor, 13/11); media, sin tildar
  if (campo === 'genre') return p.confidence === 'alta' ? 'tildar' : 'dudoso'
  // el año en que salió el tema (no el de la recopilación): sin tildar hasta que una muestra diga que acierta (el autor, 13/11). Lo
  // mismo cuando corrige un año que el tema ya tiene (D137: nunca pisa nada sin que la persona lo tilde)
  if (campo === 'year' && original) return 'dudoso'
  if (p.suspicious || pareceRecopilacion(p.album)) return 'descartar'
  // si la única edición está en otro alfabeto (la japonesa), su disco y su año no entran tildados aunque la confianza sea alta
  if (!enLetrasLatinas(p.album)) return 'dudoso'
  return p.confidence === 'alta' ? 'tildar' : 'dudoso'
}

/**
 * El número de pista (D130b, 13/12): del disco que se propone, corre la suerte de ese disco (de una recopilación no se propone);
 * del disco que ya dice el tag, tildado si la confianza es alta. Lo que puede estar mal (mb-pista.ts: caja de varios discos, otra
 * edición lo tiene en otro lugar, choca con otro tema o con el nombre del archivo), sin tildar.
 */
export function criterioPista(p: Pick<MbProposal, 'confidence' | 'suspicious' | 'album'>, f: Pick<MbFill, 'desdeTag' | 'dudoso'>): QueHacer {
  const base = f.desdeTag ? (p.confidence === 'alta' ? 'tildar' : 'dudoso') : criterioMb(p, 'album')
  return base === 'tildar' && f.dudoso ? 'dudoso' : base
}

/** Un cambio de internet, con su nota si la lleva (la corrección del año: core/changes-nota.ts). */
export type PropuestaNet = Proposal & { nota?: Nota }

/**
 * La nota de un cambio: la de una corrección del año (D137), «Año original: 1982 (el tuyo dice 2008)»; o, si el dato salió del
 * código de grabación del archivo (`de`: la propuesta, mb-codigo.ts), «Por el código de grabación del archivo» (D227).
 */
export const notaDeFill = (f: Pick<MbFill, 'field' | 'value' | 'corrige'>, de?: Pick<MbProposal, 'codigo' | 'grabacion' | 'soloCodigo' | 'desacuerdo' | 'sonido'>): Nota | undefined =>
  f.field === 'year' && f.corrige ? { tipo: 'anioOriginal', original: f.value, tuyo: f.corrige }
    : de?.codigo ? { tipo: 'codigo', ...comoCodigo(de), ...(de.grabacion ? { grabacion: grabacionTexto(de.grabacion) } : {}) } : undefined
// lo que pasó: el código solo confirmó lo que eligió el sonido o el nombre; no coincidió; solo él la encontró; o vino por Deezer o parecida
const comoCodigo = (de: Pick<MbProposal, 'codigo' | 'soloCodigo' | 'desacuerdo' | 'sonido'>): Pick<Extract<Nota, { tipo: 'codigo' }>, 'como' | 'desacuerdo' | 'fuente'> =>
  de.desacuerdo ? { como: 'desacuerdo', desacuerdo: de.desacuerdo } : de.codigo !== true ? { como: de.codigo } : de.soloCodigo ? { como: 'solo' } : { como: 'confirma', fuente: de.sonido ? 'sonido' : 'nombre' }
/** «Artista - Título (aclaración)»: la grabación que se encontró por el código, como se muestra. */
export const grabacionTexto = (g: NonNullable<MbProposal['grabacion']>) => `${g.artist} - ${g.title}${g.aclaracion ? ` (${g.aclaracion})` : ''}`

/** Lo que trae MusicBrainz, repartido con el criterio: seguro (tildado), dudoso (sin tildar) y lo que no se propone. */
export function deMusicBrainz(props: MbProposal[]): { seguros: PropuestaNet[]; dudosos: PropuestaNet[]; descartados: PropuestaNet[] } {
  const out = { seguros: [] as PropuestaNet[], dudosos: [] as PropuestaNet[], descartados: [] as PropuestaNet[] }
  const lista = { tildar: out.seguros, dudoso: out.dudosos, descartar: out.descartados }
  for (const p of props) for (const f of p.fills) {
    const q = f.field === 'track' ? criterioPista(p, f) : criterioMb(p, f.field, !!f.original)
    const nota = notaDeFill(f, p)
    // una corrección (D137) nunca va tildada, diga lo que diga el criterio
    lista[q === 'tildar' && (f.dudoso || f.corrige) ? 'dudoso' : q].push({ id: p.fileId, field: f.field, value: f.value, source: 'internet', ...(nota ? { nota } : {}) })
  }
  return out
}

/** Anota la nota de cada cambio que la lleva y quedó armado igual a lo propuesto (después de armarlo: armarlo de nuevo la borra). */
export function anotarNotas(db: Db, items: PropuestaNet[]) {
  const ya = db.prepare('SELECT after FROM pending_changes WHERE file_id = ? AND field = ?')
  for (const i of items) if (i.nota && (ya.get(i.id, i.field) as { after: string | null } | undefined)?.after === i.value) anotarNota(db, i.id, i.field, i.nota)
}

/** Lo que hace falta de lo que MusicBrainz contestó por un tema para saber si un cambio pendiente salió de ahí. */
type Contestado = Pick<MbProposal, 'confidence' | 'suspicious' | 'album' | 'year'> & Partial<Pick<MbProposal, 'artist' | 'genre' | 'pistas'>> & { anioOriginal?: string | null }
/**
 * Lo que una versión anterior sumó sin tildar y con el criterio de hoy no se propone: sale de la lista. Son los discos y años de
 * recopilaciones y, desde el 22/12, todo lo que salió de una respuesta que es de otro artista (el disco, el año, el género y el
 * número de una canción de otro que se llama igual: medición del 21/12). Solo lo destildado que sigue igual a lo que dijo
 * MusicBrainz: si lo tildaste o lo cambiaste, es tuyo y no se toca. `cache(id)` es lo que MusicBrainz contestó por ese tema
 * (musicbrainz.ts, cached). Devuelve cuántos sacó; `deOtroArtista` recibe cuántos de esos eran de otro artista (para el registro).
 */
export function limpiarDescartados(db: Db, changes: Changes, cache: (id: number) => Contestado | null, deOtroArtista?: (cuantos: number) => void): number {
  const filas = db.prepare(`SELECT p.id, p.file_id AS fileId, p.field, p.after, f.artist FROM pending_changes p JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field
    JOIN files f ON f.id = p.file_id
    WHERE m.source = 'internet' AND p.field IN ('album', 'year', 'genre', 'track') AND EXISTS (SELECT 1 FROM revision_apagados ra WHERE ra.clave = 'c|' || p.file_id || '|' || p.field)`).all() as { id: number; fileId: number; field: 'album' | 'year' | 'genre' | 'track'; after: string | null; artist: string | null }[]
  // lo que dijo esa respuesta para ese dato: el número de pista está en el lugar de la grabación en cada disco (mb-pista.ts). Un
  // cambio que vacía el dato no lo dijo ninguna respuesta (así corrige core/otra-cancion.ts lo que quedó escrito): no se saca
  const loDijo = (r: Contestado, f: (typeof filas)[number]) => !!f.after && (f.field === 'track' ? Object.values(r.pistas ?? {}).some((p) => String(p.n) === f.after)
    : f.field === 'year' ? [r.year, r.anioOriginal].includes(f.after) : r[f.field] === f.after)
  const ajenos: number[] = [], viejos: number[] = []
  for (const f of filas) {
    const r = cache(f.fileId)
    if (!r) continue
    if (typeof r.artist === 'string' && !mismoArtista(f.artist, r.artist)) {
      if (loDijo(r, f)) ajenos.push(f.id)
      continue
    }
    // el año original (el de un disco sospechoso, o la corrección de D137) va con otro criterio: no se saca aunque coincida con el del disco
    if ((f.field === 'album' || f.field === 'year') && r[f.field] === f.after && !(f.field === 'year' && r.anioOriginal === f.after) && criterioMb(r, f.field) === 'descartar') viejos.push(f.id)
  }
  if (ajenos.length + viejos.length) changes.discard([...ajenos, ...viejos])
  if (ajenos.length) deOtroArtista?.(ajenos.length)
  return ajenos.length + viejos.length
}

/** Los nombres oficiales con confianza media o baja (lo que Arreglar nombres deja "para mirar a mano"). */
export const oficialesDudosos = (review: TidyReview[]): Proposal[] => repartirOficiales(review).dudosos

const letras = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
/** Mismas letras: cambian solo acentos, signos o mayúsculas ("Paso" → "Pasó", "Voyage voyage" → "Voyage, voyage"). */
export const soloAcentosYSignos = (antes: string | null, despues: string) => !!antes?.trim() && antes !== despues && letras(antes) === letras(despues)

/**
 * Los nombres oficiales de confianza media: con las mismas letras (solo acentos y signos) van tildados; si cambia una palabra,
 * sin tildar (el autor, 13/11). Lo escrito a mano igual manda: Changes no deja que lo de internet lo pise (core/confianza.ts).
 */
export function repartirOficiales(review: TidyReview[]): { seguros: Proposal[]; dudosos: Proposal[] } {
  const out = { seguros: [] as Proposal[], dudosos: [] as Proposal[] }
  for (const r of review) {
    if (r.origin !== 'oficial' || r.staged || r.blocked) continue
    out[soloAcentosYSignos(r.from, r.to) ? 'seguros' : 'dudosos'].push({ id: r.id, field: r.field, value: r.to, source: 'oficial' })
  }
  return out
}

/**
 * Suma lo dudoso sin tildar. Solo lo que todavía no está en la lista: si ya está (tildado o no), lo decidió la persona o vino por
 * otro lado, y no se toca. Devuelve cuántos sumó.
 */
export function sumarSinTildar(db: Db, changes: Changes, items: PropuestaNet[]): number {
  const ya = db.prepare('SELECT 1 FROM pending_changes WHERE file_id = ? AND field = ?')
  const nuevos = items.filter((i) => !ya.get(i.id, i.field))
  if (!nuevos.length) return 0
  changes.stageMany(nuevos, 'internet') // lo que no dice de dónde vino, cuenta como de internet (va a su grupo)
  const puestos = nuevos.filter((i) => ya.get(i.id, i.field))
  anotarNotas(db, puestos)
  apagar(db, puestos.map((i) => claveCambio(i.id, i.field)))
  return puestos.length
}
