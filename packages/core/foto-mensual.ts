// La foto mensual de la colección (D214, decidida el 20/12/2026): solo números y fechas, para el «resumen del año» de fin de 2027
// (docs/pruebas/2026-12-13-resumen-del-anio.md, versión 2). Cuántos temas, horas y espacio; por formato, por nota y por género; lo que
// falta en los tags; lo encontrado en internet; los repetidos; y lo hecho y deshecho en el mes y desde siempre (core/foto-mensual-cambios.ts).
// Nada que identifique la música ni a la persona: ni temas, ni artistas, ni carpetas, ni rutas, ni nombres de equipos o usuarios.
// Los géneros van con su nombre (los 20 más grandes), porque el informe los pide así («el género que más creció»).
// Solo lee: anda con la base abierta en solo lectura (una copia: scripts/foto-mensual.ts) y con una base de una PAILA más vieja (lo que
// le falta a esa base sale en null). Tests: tests/foto-mensual.test.ts.
import { visible, type Db } from './db'
import { isPlaceholder } from './names'
import { printKey } from './official-findings'
import { repetidosAlDia } from './repetidos-guardados'
import { cuentaRepetidos } from './repetidos-cuenta'
import { dejadosRepetidos } from './identidad/base'
import { joinVistos, llegadaSql } from './vistos'
import { fechaLocal } from './notasdeuso'
import { generoPrincipal } from '@paila/shared/generos'
import { cambiosEntre, hayTabla, type Cambios } from './foto-mensual-cambios'

/** La versión del formato de la foto: sube si cambia lo que significa un número (la pantalla del año sabe leer cada una). */
export const FORMATO_FOTO = 1
/** Cuántos géneros van con su cuenta (el informe pide los primeros 20). */
export const GENEROS_FOTO = 20
const NOTAS = ['A+', 'A', 'B', 'C', 'D', 'F'] as const

export interface Cuenta { temas: number; bytes: number }
export interface FotoMensual {
  formato: number
  /** El mes de la foto (AAAA-MM, en la hora de la compu). */
  mes: string
  /** Cuándo se sacó (ISO). Lo de «la colección» es de ese momento; lo «del mes», desde `desde` hasta acá. */
  sacadaEl: string
  desde: string
  /** La versión de la base (PRAGMA user_version) y desde cuándo sabe PAILA (la carpeta de música agregada primero). */
  base: { version: number; sabeDesde: string | null }
  /** La Música: los temas visibles de tipo música (sin papelera, sin desaparecidos ni excluidos). */
  coleccion: {
    temas: number; bytes: number; segundos: number
    /** Por extensión del archivo (mp3, flac…). */
    porFormato: Record<string, Cuenta>
    /** Por nota de calidad real (A+ … F) y `sinNota` (sin analizar o sin veredicto). */
    porNota: Record<string, Cuenta>
    sinArtista: number; sinTitulo: number; sinAnio: number; sinGenero: number
    generos: { distintos: number; mayores: { genero: string; temas: number }[] }
    /** Lo demás que PAILA ve, por tipo (produccion = sample packs, sets, proyectos…), solo la cuenta. */
    otrosTipos: Record<string, number>
  }
  /** Lo buscado en internet, sobre los temas de la Música. `porSonido`: AcoustID reconoce su huella; `conHuella`: tiene huella sacada. */
  internet: { conNombreOficial: number; sospechosos: number; sinResultado: number; conHuella: number; porSonido: number }
  /** La última búsqueda de repetidos, al día (null si nunca se buscó). `copias`: las de más en los grupos seguros; `aDecidir`: grupos solo por el nombre. */
  repetidos: { buscadosEl: string; copias: number; bytes: number; aDecidir: number; cambiaron: number } | null
  /** Para DJ, sobre los temas de la Música. */
  dj: { conBpm: number; bpmPreciso: number; conTono: number; conGrilla: number; conCues: number }
  /** Playlists hoy (sin las carpetas) y temas puestos en alguna. */
  playlists: { total: number; temasEnAlguna: number }
  /** Temas que llegaron a la Música en el mes (core/vistos.ts: los que estaban desde el principio y PAILA retocó no cuentan: no se sabe). */
  llegaronEnElMes: number | null
  /** Lo hecho en el mes (de `desde` a `sacadaEl`) y desde siempre. */
  cambios: { mes: Cambios; total: Cambios }
}

/** El primer instante del mes de `d`, en la hora de la compu. */
export const inicioDelMes = (d: Date) => new Date(d.getFullYear(), d.getMonth(), 1)
/** AAAA-MM de `d` en la hora de la compu. */
export const mesDe = (d: Date) => fechaLocal(d).slice(0, 7)

const sirve = (v: string | null) => !!v?.trim() && !isPlaceholder(v)
const sumar = (m: Record<string, Cuenta>, k: string, bytes: number) => { const c = (m[k] ??= { temas: 0, bytes: 0 }); c.temas++; c.bytes += bytes }
const n = (db: Db, sql: string, ...p: (string | number)[]) => Number((db.prepare(sql).get(...p) as { n: number | null } | undefined)?.n ?? 0)

interface Fila { id: number; ext: string; size: number; duration: number | null; artist: string | null; title: string | null; year: string | number | null; genre: string | null; grade: string | null; cp: string | null }

/** Saca la foto del mes de `ahora` (por defecto, hoy). No escribe nada en la base. */
export function fotoMensual(db: Db, ahora = new Date()): FotoMensual {
  const desde = inicioDelMes(ahora).toISOString(), hasta = ahora.toISOString()
  const filas = db.prepare(`SELECT f.id, f.ext, f.size, f.duration, f.artist, f.title, f.year, f.genre, a.grade, a.chromaprint AS cp
    FROM files f LEFT JOIN analysis a ON a.file_id = f.id WHERE f.kind = 'musica' AND ${visible('f')}`).all() as unknown as Fila[]

  const c: FotoMensual['coleccion'] = { temas: filas.length, bytes: 0, segundos: 0, porFormato: {}, porNota: {}, sinArtista: 0, sinTitulo: 0, sinAnio: 0,
    sinGenero: 0, generos: { distintos: 0, mayores: [] }, otrosTipos: {} }
  for (const k of [...NOTAS, 'sinNota']) c.porNota[k] = { temas: 0, bytes: 0 }
  const generos = new Map<string, { genero: string; temas: number }>()
  const reconoce = reconocidos(db)
  let conHuella = 0, porSonido = 0
  for (const f of filas) {
    const bytes = f.size || 0
    c.bytes += bytes
    c.segundos += f.duration && f.duration > 0 ? f.duration : 0
    sumar(c.porFormato, (f.ext || '').toLowerCase() || 'otro', bytes)
    sumar(c.porNota, f.grade && (NOTAS as readonly string[]).includes(f.grade) ? f.grade : 'sinNota', bytes)
    if (!sirve(f.artist)) c.sinArtista++
    if (!sirve(f.title)) c.sinTitulo++
    const y = parseInt(String(f.year ?? ''), 10)
    if (!(y >= 1900 && y <= 2099)) c.sinAnio++
    const g = generoPrincipal(f.genre)
    if (!g) c.sinGenero++
    else { const k = g.toLowerCase(); const x = generos.get(k) ?? { genero: g, temas: 0 }; x.temas++; generos.set(k, x) }
    if (f.cp) { conHuella++; if (reconoce(f.cp)) porSonido++ }
  }
  c.segundos = Math.round(c.segundos)
  c.generos = { distintos: generos.size, mayores: [...generos.values()].sort((a, b) => b.temas - a.temas || a.genero.localeCompare(b.genero, 'es')).slice(0, GENEROS_FOTO) }
  for (const r of db.prepare(`SELECT kind, COUNT(*) AS n FROM files WHERE kind <> 'musica' AND ${visible()} GROUP BY kind ORDER BY kind`).all() as { kind: string; n: number }[]) c.otrosTipos[r.kind] = r.n

  const deMusica = `f.kind = 'musica' AND ${visible('f')}`
  const mb = (cond: string) => hayTabla(db, 'mb_lookup') ? n(db, `SELECT COUNT(*) AS n FROM mb_lookup m JOIN files f ON f.id = m.file_id WHERE ${deMusica} AND ${cond}`) : 0
  const sospechoso = "COALESCE(json_extract(m.result, '$.suspicious'), 0) IN (1, 'true')"
  const conDj = (tabla: string) => hayTabla(db, tabla) ? n(db, `SELECT COUNT(DISTINCT x.file_id) AS n FROM ${tabla} x JOIN files f ON f.id = x.file_id WHERE ${deMusica}`) : 0
  const analisis = (cond: string) => n(db, `SELECT COUNT(*) AS n FROM analysis a JOIN files f ON f.id = a.file_id WHERE ${deMusica} AND ${cond}`)

  return {
    formato: FORMATO_FOTO, mes: mesDe(ahora), sacadaEl: hasta, desde,
    base: { version: n(db, 'SELECT user_version AS n FROM pragma_user_version'), sabeDesde: (db.prepare('SELECT MIN(added_at) AS d FROM roots').get() as { d: string | null }).d },
    coleccion: c,
    internet: { conNombreOficial: mb("m.status = 'ok'"), sospechosos: mb(`m.status = 'ok' AND ${sospechoso}`), sinResultado: mb("m.status = 'sin_resultado'"), conHuella, porSonido },
    repetidos: repetidos(db),
    dj: { conBpm: analisis('a.bpm IS NOT NULL'), bpmPreciso: analisis("a.bpm_source = 'preciso'"), conTono: analisis('a.camelot IS NOT NULL'), conGrilla: conDj('dj_grid'), conCues: conDj('dj_cues') },
    playlists: {
      total: n(db, "SELECT COUNT(*) AS n FROM playlists WHERE kind <> 'folder'"),
      temasEnAlguna: n(db, `SELECT COUNT(DISTINCT p.file_id) AS n FROM playlist_items p JOIN files f ON f.id = p.file_id WHERE ${deMusica}`),
    },
    llegaronEnElMes: hayTabla(db, 'vistos') ? llegaron(db, Date.parse(desde), Date.parse(hasta)) : null,
    cambios: { mes: cambiosEntre(db, desde, hasta), total: cambiosEntre(db, null, hasta) },
  }
}

/** ¿AcoustID reconoce esta huella? Según lo ya preguntado (la caché de internet), sin preguntar nada. */
function reconocidos(db: Db): (huella: string) => boolean {
  const ok = new Set<string>()
  if (!hayTabla(db, 'online_cache')) return () => false
  for (const r of db.prepare("SELECT query, data FROM online_cache WHERE source = 'acoustid' AND status = 'ok' AND query LIKE 'f:%'").all() as { query: string; data: string | null }[]) {
    try {
      const hits = JSON.parse(r.data ?? 'null') as { recordings?: unknown[] }[] | null
      if (Array.isArray(hits) && hits.some((h) => Array.isArray(h?.recordings) && h.recordings.length > 0)) ok.add(r.query)
    } catch { /* una respuesta rota no reconoce nada */ }
  }
  return (huella) => ok.has(printKey(huella))
}

function repetidos(db: Db): FotoMensual['repetidos'] {
  if (!hayTabla(db, 'resultados')) return null
  const r = repetidosAlDia(db)
  if (!r) return null
  const tam = db.prepare('SELECT size FROM files WHERE id = ?')
  // la misma cuenta que el Inicio y Espacio (core/repetidos-cuenta.ts)
  const { copias, aDecidir } = cuentaRepetidos(r.grupos, dejadosRepetidos(db))
  const bytes = copias.reduce((a, { item: i }) => a + Number((tam.get(i.id) as { size: number } | undefined)?.size ?? i.size ?? 0), 0)
  return { buscadosEl: r.at, copias: copias.length, bytes, aDecidir, cambiaron: r.cambiaron }
}

/** Temas de la Música que llegaron entre `desde` y `hasta` (ms), con la fecha de llegada de core/vistos.ts. */
function llegaron(db: Db, desde: number, hasta: number): number {
  return n(db, `SELECT COUNT(*) AS n FROM (SELECT ${llegadaSql()} AS llego FROM files f ${joinVistos()} WHERE f.kind = 'musica' AND ${visible('f')})
    WHERE llego >= ? AND llego < ?`, desde, hasta)
}
