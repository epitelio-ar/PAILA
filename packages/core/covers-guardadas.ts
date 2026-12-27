// Lo que encontró "Buscar tapas" (core/covers.ts) queda en la base (MASTERPLAN-5, 3.2): salís de la pestaña, volvés o cerrás PAILA, y
// las tapas encontradas siguen ahí, sin buscar de nuevo. Al leerlas se ponen al día con la música de hoy: lo que ya está para aplicar,
// lo que ya se puso, los discos que se movieron (Organizar) y los que dejaste como están ("Dejar como está", core/estado-dejar.ts).
// «Ya está para aplicar» es solo lo que la barra de arriba va a aplicar: la tapa que sumó Ordenar sola (con internet), la destildada
// ahí o la que falló están en la lista pero sin elegir (`sinElegir`), y la pantalla las deja elegir (revisión de E200).
// La pantalla nunca muestra una imagen y aplica otra (revisión de E202): si lo elegido para aplicar no es lo que se propone ahora, va
// en `enLista` tal como se va a poner. Lo que PAILA había sumado sola, en cambio, sale al buscar de nuevo (`soltarLasQueArmoSola`).
// Deezer e iTunes ya no dan tapas (13/12/2026, core/covers.ts): lo encontrado ahí antes no se propone, lo que estaba para aplicar
// se saca de la lista y sus imágenes guardadas se borran (`soltarTapasDeOtrosServicios`, al abrir PAILA).
import { transaction, type Db } from './db'
import { albumGroups, type AlbumGroup } from './albums'
import { dejadosDe } from './estado-dejar'
import { guardarResultado, leerResultado } from './propuestas'
import { dropRow } from './changes-meta'
import { aMano, apagados, armadoSola, claveCambio } from './revision-apagados'
import { imageInfo, type CoverStore } from './coverstore'
import { huellaCambio } from './lista-vista'
import type { CoverProposal } from '@paila/shared/types'
import { enEsteIdioma, textos } from '@paila/shared/idioma'

const T = textos({
  otroServicio: {
    es: (s: string) => `La tapa que se había encontrado era de ${s}, que no permite ponerla en tus temas: buscá de nuevo`,
    en: (s: string) => `The cover found earlier came from ${s}, which doesn't allow putting it in your tracks: search again`,
  },
})

/** Fuentes de tapas que ya no se usan: lo que se encontró ahí no se propone ni se pone en los temas. */
export const DE_OTROS = new Set(['Deezer', 'iTunes'])

/** Una propuesta con la tapa de una fuente que ya no se usa queda sin tapa, con el motivo. */
export function sinOtrosServicios(p: CoverProposal): CoverProposal {
  if (!p.proposed || !DE_OTROS.has(p.proposed.source)) return p
  return { ...p, proposed: null, embed: 0, folderFile: false, windowsFolder: false, why: T.otroServicio(p.proposed.source) }
}

/**
 * Suelta lo que se había encontrado en Deezer o iTunes: lo guardado de la búsqueda (para que se busque de nuevo), lo que estaba
 * para aplicar con esas tapas y las imágenes en la carpeta de tapas, salvo las que el Historial necesita para deshacer. Devuelve
 * cuántas imágenes borró. No toca archivos de música.
 */
export function soltarTapasDeOtrosServicios(db: Db, store: CoverStore): number {
  const filas = db.prepare("SELECT query, data FROM online_cache WHERE source = 'tapas' AND query LIKE 'tapa|%' AND status = 'ok' AND data IS NOT NULL").all() as { query: string; data: string }[]
  const shas = new Set<string>(), claves: string[] = []
  for (const r of filas) {
    let d: { sha?: string; source?: string } | null
    try { d = JSON.parse(r.data) as { sha?: string; source?: string } | null } catch { continue }
    if (d?.source && DE_OTROS.has(d.source)) { claves.push(r.query); if (d.sha) shas.add(d.sha) }
  }
  const guardadas = tapasGuardadas(db)?.props ?? []
  for (const p of guardadas) if (p.proposed && DE_OTROS.has(p.proposed.source)) shas.add(p.proposed.sha)
  if (!shas.size && !claves.length) return 0
  let borradas = 0
  transaction(db, () => {
    for (const q of claves) db.prepare("DELETE FROM online_cache WHERE source = 'tapas' AND query = ?").run(q)
    for (const sha of shas) {
      for (const c of db.prepare("SELECT file_id AS id, field FROM pending_changes WHERE field IN ('cover', 'folderCover') AND after LIKE ?").all(`%${sha}%`) as { id: number; field: string }[]) dropRow(db, c.id, c.field)
      // lo que ya se puso (o se sacó) queda en el Historial: esa imagen hace falta para deshacer
      if (db.prepare('SELECT 1 FROM journal WHERE before LIKE ?1 OR after LIKE ?1 LIMIT 1').get(`%${sha}%`)) continue
      if (store.soltar(sha)) borradas++
    }
  })
  return borradas
}

/** Qué imagen pone un cambio de tapa pendiente (su huella en "tapas"), o null si la saca. */
function imagenDe(after: string | null): string | null {
  try { return after ? (JSON.parse(after) as { ref?: string }).ref ?? null : null } catch { return null }
}

/**
 * Se acaba de decidir la tapa de un disco: lo que PAILA había sumado sola con otra imagen (Ordenar, en una versión anterior) sale de la
 * lista. Lo que eligió la persona queda, y se ve. Las que llevan nota son de otra herramienta (core/otra-cancion.ts): no se tocan.
 */
export function soltarLasQueArmoSola(db: Db, ids: number[], p: Pick<CoverProposal, 'proposed'>) {
  const st = db.prepare(`SELECT p.field, p.after FROM pending_changes p WHERE p.file_id = ? AND p.field IN ('cover', 'folderCover')
    AND NOT EXISTS (SELECT 1 FROM pending_nota n WHERE n.file_id = p.file_id AND n.field = p.field)`)
  const otras = ids.flatMap((id) => (st.all(id) as { field: string; after: string | null }[]).map((c) => ({ id, field: c.field, sha: imagenDe(c.after) })))
    .filter((c) => c.sha && c.sha !== p.proposed?.sha)
  if (!otras.length) return
  const mano = aMano(db)
  for (const c of otras) if (armadoSola(mano, claveCambio(c.id, c.field))) dropRow(db, c.id, c.field)
}

interface CambioDeTapa { id: number; fileId: number; rel: string; field: string; after: string | null; error: string | null }
/** Las imágenes que se van a poner en un disco, con en cuántos temas y en cuántas carpetas va cada una, y sus renglones para poder sacarlas. */
function resumir(cambios: CambioDeTapa[], store?: Pick<CoverStore, 'get'>): NonNullable<CoverProposal['enLista']> {
  const out = new Map<string | null, NonNullable<CoverProposal['enLista']>[number]>()
  for (const c of cambios) {
    const sha = imagenDe(c.after), bytes = sha && !out.has(sha) ? store?.get(sha) : null, info = bytes ? imageInfo(bytes) : null
    const x = out.get(sha) ?? { sha, width: info?.width ?? 0, height: info?.height ?? 0, temas: 0, carpetas: 0, vistos: [] }
    x.vistos.push({ id: c.id, huella: huellaCambio(c), fileId: c.fileId, rel: c.rel })
    if (c.field === 'cover') x.temas++
    else x.carpetas++
    out.set(sha, x)
  }
  return [...out.values()]
}

interface Guardadas { props: CoverProposal[]; sides: [number, number][] }

export function guardarTapas(db: Db, props: CoverProposal[], sides: Map<number, number>) {
  guardarResultado(db, 'tapas', { props, sides: [...sides] } satisfies Guardadas)
}

/** Lo último encontrado (con el lado de la tapa de cada tema, para saber dónde va), o null si nunca se buscó. */
export function tapasGuardadas(db: Db): { props: CoverProposal[]; sides: Map<number, number>; at: string } | null {
  const r = leerResultado<Guardadas>(db, 'tapas')
  return r ? { props: (r.datos.props ?? []).map(sinOtrosServicios), sides: new Map(r.datos.sides ?? []), at: r.at } : null
}

/** El disco de hoy de cada tapa encontrada: el de su clave y su carpeta o, si se movió, otro con esa clave. El que ya no existe, no está. */
export function delDiscoDeHoy(props: CoverProposal[], hoy: AlbumGroup[]): Map<CoverProposal, AlbumGroup> {
  const libres = new Map<string, AlbumGroup[]>(), out = new Map<CoverProposal, AlbumGroup>()
  for (const g of hoy) libres.set(g.key, [...(libres.get(g.key) ?? []), g])
  for (const mismaCarpeta of [true, false]) for (const p of props) {
    const suyos = libres.get(p.key), i = out.has(p) || !suyos ? -1 : suyos.findIndex((g) => !mismaCarpeta || g.dir === p.dir)
    if (i >= 0) out.set(p, suyos!.splice(i, 1)[0])
  }
  return out
}

/**
 * Las tapas encontradas, al día: cada disco con sus temas de hoy (aunque Organizar lo haya movido), si ya está para aplicar o ya se
 * puso después de buscar, y sin los discos que dejaste como están. `store`: para decir el tamaño de lo que hay para aplicar.
 * El porqué se guardó en el idioma de cuando se buscó: va en el de ahora (E159).
 */
export function tapasAlDia(db: Db, props: CoverProposal[], desde: string, store?: Pick<CoverStore, 'get'>): CoverProposal[] {
  const discos = delDiscoDeHoy(props, albumGroups(db))
  const dejados = dejadosDe(db, 'tapas')
  const pendientes = db.prepare(`SELECT p.id, p.file_id AS fileId, f.rel_path AS rel, p.field, p.after, m.error FROM pending_changes p JOIN files f ON f.id = p.file_id LEFT JOIN pending_meta m ON m.file_id = p.file_id AND m.field = p.field
    WHERE p.file_id = ? AND p.field IN ('cover', 'folderCover')`)
  // lo que la barra de arriba aplica (core/aplicar.ts, `paraAplicar`): elegido a mano, sin destildar en Ordenar y sin falla
  const mano = aMano(db), off = apagados(db)
  const laAplicaLaBarra = (c: CambioDeTapa) => !c.error && !armadoSola(mano, claveCambio(c.fileId, c.field)) && !off.has(claveCambio(c.fileId, c.field))
  const puesta = db.prepare("SELECT 1 FROM journal WHERE file_id = ? AND field IN ('cover', 'folderCover') AND undone_at IS NULL AND applied_at >= ? LIMIT 1")
  const out: CoverProposal[] = []
  for (const p of props) {
    const ids = discos.get(p)?.tracks.map((t) => t.id)
    if (!ids || ids.every((id) => dejados.has(id))) continue
    const cambios = ids.flatMap((id) => pendientes.all(id) as unknown as CambioDeTapa[])
    const laBarra = cambios.filter(laAplicaLaBarra)
    // lo que se va a aplicar es otra imagen (la elegiste antes de buscar de nuevo, o «la que ya tienen los demás»): se muestra esa
    const otra = laBarra.some((c) => imagenDe(c.after) !== p.proposed?.sha)
    const staged = otra || (!!p.proposed && cambios.length > 0)
    const sinElegir = staged && !otra && laBarra.length < cambios.length
    out.push({ ...p, why: p.why && enEsteIdioma(p.why), ids, staged, ...(sinElegir ? { sinElegir } : {}), ...(otra ? { enLista: resumir(laBarra, store) } : {}), puesta: !!p.proposed && !staged && ids.some((id) => puesta.get(id, desde)) })
  }
  return out
}
