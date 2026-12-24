// ¿Le falta de verdad ese tema al disco? (E206). La lista de internet dice qué temas no están en la carpeta del disco; acá se le sacan los
// que igual tenés, y nada más. Una sola regla para «Te faltan» (Sonido), Discos completos, Ordenar y lo que se le manda a NAPIA:
// - lo tenés: hay un archivo vigente (ni en la papelera ni desaparecido) con ese artista y ese título, y dura lo mismo. El de estudio no
//   tapa al que falta del disco en vivo (D233). Si no se sabe cuánto dura, tiene que ser de ese disco según sus tags. Y si algún tema de ese
//   disco dura distinto que el tuyo de otro disco, es otra grabación: que otro dure parecido puede ser casualidad (en un vivo de 25 temas
//   pasaba con 7), y tampoco alcanza.
// - «Llegó» cierra solo el tema de ESE disco, y mientras espera en la Bandeja: después de pasarlo a tu Música manda lo que hay en tu Música.
// - lo que marcaste «Ignorar» en ese disco no se vuelve a pedir.
// Ante la duda, sigue faltando. Solo lee la base. Tests: tests/falta-del-disco.test.ts.
import { visible, type Db } from './db'
import { normalize } from './dupnames'
import { closeLength, sameLength } from './soundmatch'
import { siguePorMejorar, type AlbumMissingTrack, type AlbumReport, type WantedStatus } from '@paila/shared/types'

type Disco = Pick<AlbumReport, 'artist' | 'album' | 'lista'> & { missing?: readonly Tema[] }
type Tema = Pick<AlbumMissingTrack, 'artist' | 'title' | 'length'>
export interface Anotado { id: number; artist: string; title: string; album: string | null; status: WantedStatus; arrived: string | null }

/** Los temas que faltan anotados en la lista (tabla `wanted`), los tuyos no. */
export const anotadosDe = (db: Db): Anotado[] => db.prepare('SELECT id, artist, title, album, status, arrived_path AS arrived FROM wanted WHERE file_id IS NULL ORDER BY id').all() as unknown as Anotado[]

/** De otro disco tuyo se pide más que ±3 s o 2 % (sameLength): con eso entraban otra mezcla y una toma de ensayo, por 2,9 y 3,1 s. */
const CASI_IGUAL_S = 2.5
const casiIgual = (a: number | null, b: number | null) => a != null && b != null && Math.abs(a - b) <= CASI_IGUAL_S

/**
 * El texto para comparar en esta cuenta: el de siempre (dupnames), salvo que ahí se pierdan letras. Esa limpieza borra las que no son latinas,
 * y todos los títulos en ruso o en japonés quedaban iguales (o «live» si todos decían «Live»): esos conservan sus letras.
 */
export function limpio(s: string): string {
  const otroAlfabeto = /(?!\p{Script=Latin}|\p{Script=Common})\p{L}/u.test(s)
  const x = otroAlfabeto ? s.normalize('NFKC').toLowerCase().replace(/\((original|radio|extended)( mix| edit| version)?\)/g, ' ').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() : normalize(s)
  return x || s.trim().toLowerCase() // «???» y «!!!» tampoco son lo mismo
}

/** El mismo artista, con o sin su artículo: «Beatles» y «The Beatles». */
export const mismoArtista = (a: string, b: string): boolean => {
  const sin = (s: string) => s.replace(/^(the|los|las|la|el) /, ''), x = limpio(a), y = limpio(b)
  return x === y || sin(x) === y || x === sin(y) || sin(x) === sin(y)
}

/** «Miranda!» y «Miranda! con Julieta Venegas»: uno adentro del otro, por palabras enteras. */
export function artistaParecido(a: string, b: string): boolean {
  const x = ` ${limpio(a)} `, y = ` ${limpio(b)} `
  return !!x.trim() && !!y.trim() && (x.includes(y) || y.includes(x))
}

/**
 * ¿Esa fila es de ese disco? El mismo nombre no alcanza («Greatest Hits» hay muchos): también el artista, o un invitado de su lista. Si el
 * artista solo se parece («Prince» y «Prince Royce»), el tema tiene que estar en la lista del disco.
 */
export const esDelDisco = (f: { artist: string; title: string; album: string | null }, d: Disco): boolean =>
  !!f.album && limpio(f.album) === limpio(d.album) && (mismoArtista(f.artist, d.artist)
    || (artistaParecido(f.artist, d.artist) && [...(d.lista ?? []), ...(d.missing ?? []).map((m) => m.title)].some((t) => limpio(t) === limpio(f.title)))
    || !!d.missing?.some((m) => limpio(m.title) === limpio(f.title) && limpio(m.artist || d.artist) === limpio(f.artist)))

/** De un tema que internet dice que falta: null si falta de verdad, o por qué no se pide. */
export function reglaDelDisco(db: Db): (d: Disco, m: Tema) => null | 'tenes' | 'ignorado' {
  const clave = (a: string, t: string) => `${limpio(a)}|${limpio(t)}`
  type Tuyo = { artist: string; title: string; album: string | null; duration: number | null }
  const tuyos = new Map<string, Tuyo[]>(), porDisco = new Map<string, Tuyo[]>()
  const sumar = (m: Map<string, Tuyo[]>, k: string, f: Tuyo) => { const l = m.get(k); if (l) l.push(f); else m.set(k, [f]) }
  for (const f of db.prepare(`SELECT artist, title, album, duration FROM files WHERE ${visible()} AND error IS NULL AND artist IS NOT NULL AND title IS NOT NULL`).all() as unknown as Tuyo[]) {
    sumar(tuyos, clave(f.artist, f.title), f)
    if (f.album) sumar(porDisco, limpio(f.album), f)
  }
  const cerrados = new Map<string, Anotado[]>()
  for (const f of anotadosDe(db)) if (f.album && !siguePorMejorar(f.status)) { const k = clave(f.album, f.title); cerrados.set(k, [...(cerrados.get(k) ?? []), f]) }
  const pasados = new Set((db.prepare('SELECT src FROM inbox_added WHERE undone_at IS NULL').all() as { src: string }[]).map((r) => r.src))
  const deOtro = (artist: string, title: string, album: string) => (tuyos.get(clave(artist, title)) ?? []).filter((f) => f.duration != null && limpio(f.album ?? '') !== album)
  const vistos = new WeakMap<Disco, boolean>()
  /** ¿Algún tema del disco (de los que faltan o de los tuyos) dura distinto que el mismo título en otro disco tuyo? */
  const otraGrabacion = (d: Disco): boolean => {
    let r = vistos.get(d)
    if (r === undefined) {
      const album = limpio(d.album)
      const temas = [...(d.missing ?? []).map((m) => ({ artist: m.artist || d.artist, title: m.title, length: m.length })),
        ...(porDisco.get(album) ?? []).filter((f) => artistaParecido(f.artist, d.artist)).map((f) => ({ artist: f.artist, title: f.title, length: f.duration }))]
      r = temas.some((t) => { const o = t.length == null ? [] : deOtro(t.artist, t.title, album); return o.length > 0 && !o.some((f) => closeLength(f.duration, t.length)) })
      vistos.set(d, r)
    }
    return r
  }
  const loTenes = (d: Disco, m: Tema, llegoParaEste: boolean) => (tuyos.get(clave(m.artist || d.artist, m.title)) ?? []).some((f) =>
    limpio(f.album ?? '') === limpio(d.album) ? m.length == null || closeLength(f.duration, m.length)
      : llegoParaEste ? sameLength(f.duration, m.length) : casiIgual(f.duration, m.length) && !otraGrabacion(d))
  return (d, m) => {
    const filas = (cerrados.get(clave(d.album, m.title)) ?? []).filter((f) => artistaParecido(f.artist, m.artist || d.artist))
    if (filas.some((f) => f.status === 'ignorar')) return 'ignorado'
    // marcado a mano (sin archivo), o esperando en la Bandeja
    if (filas.some((f) => !f.arrived || (f.status === 'llego' && !pasados.has(f.arrived)))) return 'tenes'
    return loTenes(d, m, filas.length > 0) ? 'tenes' : null
  }
}

type Informe = Pick<AlbumReport, 'artist' | 'album' | 'status' | 'missing' | 'enOtroLado' | 'enOtroDisco'> & Partial<Pick<AlbumReport, 'dir' | 'edition' | 'lista'>>

/**
 * Los discos con lo que les falta de verdad; `enOtroLado`: cuántos de los que internet da por faltantes ya tenés. Sin nada que pedir, está completo.
 * Dos discos con la misma edición de internet son el mismo (uno con el nombre mal escrito, o en dos carpetas): el tema que les falta a los dos
 * se cuenta en uno solo, y el otro lo dice (`enOtroDisco`). Hay que pasar los dos juntos.
 */
export function sinLoQueTenes<R extends Informe>(db: Db, discos: readonly R[], regla = reglaDelDisco(db)): R[] {
  const por = new Map(discos.filter((d) => d.status === 'faltan').map((d) => [d, d.missing.map((m): ReturnType<typeof regla> | R => regla(d, m))]))
  repartirIguales(db, por)
  return discos.map((d) => {
    const p = por.get(d)
    if (!p?.some(Boolean)) return d
    const missing = d.missing.filter((_, i) => !p[i]), enOtroLado = p.filter((x) => x === 'tenes').length, otros = p.filter((x): x is R => !!x && typeof x === 'object')
    return { ...d, missing, status: missing.length || otros.length ? d.status : 'completo', ...(enOtroLado ? { enOtroLado } : {}),
      ...(otros.length ? { enOtroDisco: { disco: otros[0].album === d.album ? otros[0].dir ?? d.album : otros[0].album, n: otros.length } } : {}) }
  })
}

/** De cada tema que les falta a dos discos con la misma edición: si uno lo tiene o lo ignoraste, vale para los dos; si no, queda en el que ya lo anotó, o en el que se llama como la edición. */
function repartirIguales<R extends Informe>(db: Db, por: Map<R, (null | 'tenes' | 'ignorado' | R)[]>) {
  const iguales = new Map<string, R[]>()
  for (const d of por.keys()) if (d.edition) iguales.set(d.edition.ref, [...(iguales.get(d.edition.ref) ?? []), d])
  let anotado: ReturnType<typeof yaAnotado> | undefined
  for (const ds of iguales.values()) {
    if (ds.length < 2) continue
    const bienEscrito = (d: R) => Number(limpio(d.album) === limpio(d.edition!.title)), temas = new Map<string, { d: R; i: number }[]>()
    for (const d of [...ds].sort((a, b) => bienEscrito(b) - bienEscrito(a))) d.missing.forEach((m, i) => { const k = `${m.disc}|${m.pos}|${m.title}`; temas.set(k, [...(temas.get(k) ?? []), { d, i }]) })
    for (const c of temas.values()) {
      if (c.length < 2) continue
      anotado ??= yaAnotado(db)
      const ya = c.map((x) => por.get(x.d)![x.i]).find(Boolean), queda = c.find((x) => anotado!(x.d, x.d.missing[x.i])) ?? c[0]
      for (const x of c) por.get(x.d)![x.i] = ya ?? (x === queda ? null : queda.d)
    }
  }
}

/** ¿Esa fila anotada pide ese tema de ese disco? Una de otro disco, no: con la del disco de estudio, el del vivo no se pedía nunca (D233). Una sin disco (de una lista, o suelta) vale para cualquiera. */
export const pideElTema = (f: { artist: string; title: string; album: string | null }, m: { artist: string; title: string; album: string | null }): boolean =>
  limpio(f.title) === limpio(m.title) && (f.album ? limpio(f.album) === limpio(m.album ?? '') && artistaParecido(f.artist, m.artist) : limpio(f.artist) === limpio(m.artist))

/** ¿Ya está anotado para conseguir ese tema del disco? Uno que ya llegó no cuenta: si falta, hay que poder pedirlo de nuevo. */
export function yaAnotado(db: Db): (d: Disco, m: Pick<Tema, 'artist' | 'title'>) => Anotado | null {
  const abiertos = anotadosDe(db).filter((f) => siguePorMejorar(f.status))
  const por = new Map<string, Anotado[]>()
  for (const f of abiertos) { const k = limpio(f.title); por.set(k, [...(por.get(k) ?? []), f]) }
  return (d, m) => {
    const c = por.get(limpio(m.title)) ?? [], tema = { artist: m.artist || d.artist, title: m.title, album: d.album }
    return c.find((f) => !!f.album && pideElTema(f, tema)) ?? c.find((f) => pideElTema(f, tema)) ?? null
  }
}

/**
 * La fila de ese tema para anotarlo como faltante del disco (`w<id>`), o null si hay que crearla. Uno que había llegado para ese disco y
 * hoy falta (terminó en la papelera, o era otra grabación) se vuelve a abrir; el que llegó para otro disco queda como está.
 */
export function filaParaAnotar(db: Db, artist: string, title: string, album: string): string | null {
  const abierta = yaAnotado(db)({ artist, album }, { artist, title })
  if (abierta) return `w${abierta.id}`
  const de = anotadosDe(db).filter((f) => !!f.album && limpio(f.album) === limpio(album) && limpio(f.title) === limpio(title) && artistaParecido(f.artist, artist))
  const f = de.find((x) => x.status === 'ignorar') ?? de[0]
  if (!f) return null
  if (f.status !== 'ignorar') db.prepare("UPDATE wanted SET status = 'pendiente', arrived_path = NULL, updated_at = ? WHERE id = ?").run(new Date().toISOString(), f.id)
  return `w${f.id}`
}
