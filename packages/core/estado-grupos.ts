// Las cuentas del estado de la colección (core/estado.ts), una por parte: cada una sale de la base tal como está ahora (temas,
// análisis, diario de cambios, movimientos, papelera y caché de internet), sin marcas. Si deshacés algo, la cuenta vuelve sola.
import { allRows, visible, type Db } from './db'
import { setReason } from './sets'
import { isPlaceholder, isSite } from './names'
import { fixMojibake } from './tagactions'
import { albumGroups } from './albums'
import { cleanedRows, OfficialSearch, SIN_CLAVES, type FuentesActivas } from './official-run'
import type { Organizer } from './organizer'
import { temasPorMejorar } from './por-mejorar'
import { quietosPorPares } from './revision-armar'
import { listaDejados } from './estado-dejar'
import type { DupGroup, FilaEstado, GrupoCuenta, OrganizeOptions } from '@paila/shared/types'

/** Hasta cuántos renglones se mandan para "Ver cuáles" (el número de arriba es el total). */
export const MAX_FILAS = 300
// un relleno («[unknown]») no es un nombre: sale el del archivo (prueba en su PC del 15/12: «[unknown] - night-rider»)
const sirve = (v: string | null) => (v?.trim() && !isPlaceholder(v) ? v.trim() : '')
const nombre = (r: { artist: string | null; title: string | null; rel: string }) =>
  sirve(r.artist) && sirve(r.title) ? `${sirve(r.artist)} - ${sirve(r.title)}` : r.rel.split('/').pop() ?? r.rel
/** `dejadas`: lo que contaría y dejaste como está, con el mismo renglón que tendría (E49): el número y la lista dicen lo mismo. */
const cuenta = (filas: FilaEstado[], dejadas: FilaEstado[], aparte?: number): GrupoCuenta =>
  ({ n: filas.length, filas: filas.slice(0, MAX_FILAS), dejados: dejadas.length, dejadas: dejadas.slice(0, MAX_FILAS), ...(aparte != null ? { aparte } : {}) })
/** Separa los renglones en los que cuentan y los dejados (un renglón es dejado si todos sus temas lo están). */
const partir = (todas: FilaEstado[], dejar: ReadonlySet<number>) => {
  const filas: FilaEstado[] = [], dejadas: FilaEstado[] = []
  for (const f of todas) (f.ids.length && f.ids.every((id) => dejar.has(id)) ? dejadas : filas).push(f)
  return { filas, dejadas }
}

interface Tema { id: number; rel: string; artist: string | null; title: string | null; duration: number | null }
const temas = (db: Db) => allRows<Tema>(db,
  `SELECT id, rel_path AS rel, artist, title, duration FROM files WHERE ${visible()} AND error IS NULL AND kind = 'musica' ORDER BY rel_path`)

/** Un nombre que hay que arreglar: falta el artista o el título, es de relleno ("Unknown Artist", una página) o tiene letras rotas. */
const roto = (v: string | null) => !v?.trim() || isPlaceholder(v) || isSite(v) || v.includes('�') || fixMojibake(v) !== v

/** Nombres rotos o sin artista: los sets largos no cuentan (no tienen "Artista - Título"). */
export function nombres(db: Db, dejar: ReadonlySet<number>): GrupoCuenta {
  const malos = temas(db).filter((r) => !setReason(r.rel, r.duration, r) && (roto(r.artist) || roto(r.title)))
  const { filas, dejadas } = partir(malos.map((r) => ({ ids: [r.id], texto: nombre(r), detalle: r.rel })), dejar)
  return cuenta(filas, dejadas)
}

/**
 * Sin buscar en internet: los temas a los que Completar desde internet todavía les buscaría algo, con el nombre que tienen hoy (la
 * clave es "artista + título" ya limpios; si cambiás el nombre, el tema vuelve a contar). Es la misma cuenta que hace esa pantalla
 * («faltan N búsquedas»), por tema: en cada fuente activa (`fuentes`), no «en alguna» (el autor, 09/12: un solo criterio, el de la pantalla).
 */
export function internet(db: Db, dejar: ReadonlySet<number>, fuentes: FuentesActivas = SIN_CLAVES): GrupoCuenta {
  const rows = cleanedRows(db)
  const sinClaves = () => ({ discogs: null, acoustid: null, audd: null })
  const ids = new OfficialSearch(db, { ua: '', keys: sinClaves, activas: fuentes }).porBuscar(rows)
  const rels = new Map(temas(db).map((t) => [t.id, t]))
  const falta = rows.filter((r) => ids.has(r.id))
  const { filas, dejadas } = partir(falta.map((r) => ({ ids: [r.id], texto: r.artist?.trim() && r.title?.trim() ? `${r.artist} - ${r.title}` : r.file ?? '', detalle: rels.get(r.id)?.rel })), dejar)
  return cuenta(filas, dejadas)
}

/**
 * Discos con tapa para poner: los que la revisión de Tapas (core/covers.ts) dejó con una tapa mejor para poner y que todavía no se
 * aplicó (o se deshizo), y los discos que nunca se revisaron (`aparte`). Un disco cuenta como dejado si todos sus temas lo están.
 */
export function tapas(db: Db, dejar: ReadonlySet<number>): GrupoCuenta {
  const veredictos = new Map(allRows<{ query: string; data: string | null; at: string }>(db,
    "SELECT query, data, looked_at AS at FROM online_cache WHERE source = 'tapas' AND query LIKE 'veredicto|%' AND status = 'ok'")
    .map((r) => [r.query.slice('veredicto|'.length), { poner: !!(JSON.parse(r.data ?? 'null') as { poner?: boolean } | null)?.poner, at: r.at }]))
  const puesta = db.prepare(`SELECT 1 FROM journal WHERE file_id = ? AND field IN ('cover', 'folderCover') AND undone_at IS NULL AND applied_at >= ? LIMIT 1`)
  const filas: FilaEstado[] = []
  const dejadas: FilaEstado[] = []
  let sinRevisar = 0
  for (const g of albumGroups(db, 2)) {
    const v = veredictos.get(g.key)
    const falta = !v || (v.poner && !g.tracks.some((t) => puesta.get(t.id, v.at)))
    if (!falta) continue
    const fila = { ids: g.tracks.map((t) => t.id), texto: `${g.artist} - ${g.album}`, detalle: g.dir }
    if (g.tracks.every((t) => dejar.has(t.id))) { dejadas.push(fila); continue }
    if (!v) sinRevisar++
    filas.push(fila)
  }
  return cuenta(filas, dejadas, sinRevisar)
}

/**
 * Fuera de su carpeta: lo que haría Organizar hoy con la regla elegida (`aparte`: los que solo cambiarían de nombre). Los que dejaste
 * como están ya no los mueve Organizar (core/organizer.ts), así que acá tampoco cuentan. Es el mismo plan que arman Ordenar y la
 * pantalla Organizar: la regla guardada, con los nombres y tags que ya están para aplicar y sin los temas de un «¿son el mismo?» sin
 * contestar. Antes el Inicio contaba con los tags de hoy y daba otro número (17, contra 479 en Ordenar; auditoría del 09/12).
 */
export function carpetas(db: Db, organizer: Organizer, regla: OrganizeOptions): GrupoCuenta {
  const plan = organizer.plan(regla, true, quietosPorPares(db))
  const carpeta = (rel: string) => rel.replace(/\/[^/]*$/, '').toLowerCase()
  const rels = new Map(temas(db).map((t) => [t.id, t]))
  const filas = plan.moves.filter((m) => m.fileId != null).map((m) => { const t = rels.get(m.fileId!); return { ids: [m.fileId!], texto: t ? nombre(t) : m.from, detalle: `${m.from} → ${m.to}` } })
  const soloNombre = plan.moves.filter((m) => carpeta(m.from) === carpeta(m.to)).length
  // Organizar ya saltea los dejados (no tienen destino que mostrar): van con su lugar de hoy
  const dejadas = listaDejados(db, 'carpetas').map((f) => ({ ...f, texto: rels.has(f.ids[0]) ? nombre(rels.get(f.ids[0])!) : f.texto }))
  return cuenta(filas, dejadas, soloNombre)
}

/**
 * Lo que suena mal: lo mismo que muestra «Mejorar calidad» (core/por-mejorar.ts): la nota mala desde la que elegiste (de fábrica,
 * D y F), los falsos sin pérdida y los inflados, sin lo que marcaste "Ignorar". Sin veredicto hasta tener datos suficientes.
 */
export function sonido(db: Db, dejar: ReadonlySet<number>): GrupoCuenta {
  const malos = temasPorMejorar(db)
  const { filas, dejadas } = partir(malos.map((r) => ({ ids: [r.id], texto: nombre(r), detalle: r.grade ?? undefined })), dejar)
  return cuenta(filas, dejadas)
}

/**
 * Repetidos sin resolver, de los grupos de Duplicados: las copias de más de los seguros (el mismo archivo, el mismo audio o el mismo
 * sonido en otra calidad). Los que se parecen solo por el nombre van `aparte` (los decidís vos) y las versiones no cuentan.
 */
export function repetidos(grupos: DupGroup[], dejar: ReadonlySet<number>): GrupoCuenta {
  const filas: FilaEstado[] = []
  const dejadas: FilaEstado[] = []
  let aparte = 0
  for (const g of grupos) {
    if (g.level === 'version') continue
    if (g.decidir || g.keep == null || g.level === 'probable') { if (!g.items.every((i) => dejar.has(i.id))) aparte++; continue }
    const keep = g.items.find((i) => i.id === g.keep)
    for (const i of g.items) {
      if (i.id === g.keep) continue
      const fila = { ids: [i.id], texto: i.rel.split('/').pop() ?? i.rel, detalle: keep ? `${i.rel} = ${keep.rel}` : i.rel }
      ;(dejar.has(i.id) ? dejadas : filas).push(fila)
    }
  }
  return cuenta(filas, dejadas, aparte)
}
