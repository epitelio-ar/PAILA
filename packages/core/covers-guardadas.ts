// Lo que encontró "Buscar tapas" (core/covers.ts) queda en la base (MASTERPLAN-5, 3.2): salís de la pestaña, volvés o cerrás PAILA, y
// las tapas encontradas siguen ahí, sin buscar de nuevo. Al leerlas se ponen al día con la música de hoy: lo que ya está para aplicar,
// lo que ya se puso, los discos que se movieron (Organizar) y los que dejaste como están ("Dejar como está", core/estado-dejar.ts).
// Deezer e iTunes ya no dan tapas (13/12/2026, core/covers.ts): lo encontrado ahí antes no se propone, lo que estaba para aplicar
// se saca de la lista y sus imágenes guardadas se borran (`soltarTapasDeOtrosServicios`, al abrir PAILA).
import { transaction, type Db } from './db'
import { albumGroups } from './albums'
import { dejadosDe } from './estado-dejar'
import { guardarResultado, leerResultado } from './propuestas'
import { dropRow } from './changes-meta'
import type { CoverStore } from './coverstore'
import type { CoverProposal } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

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

interface Guardadas { props: CoverProposal[]; sides: [number, number][] }

export function guardarTapas(db: Db, props: CoverProposal[], sides: Map<number, number>) {
  guardarResultado(db, 'tapas', { props, sides: [...sides] } satisfies Guardadas)
}

/** Lo último encontrado (con el lado de la tapa de cada tema, para saber dónde va), o null si nunca se buscó. */
export function tapasGuardadas(db: Db): { props: CoverProposal[]; sides: Map<number, number>; at: string } | null {
  const r = leerResultado<Guardadas>(db, 'tapas')
  return r ? { props: (r.datos.props ?? []).map(sinOtrosServicios), sides: new Map(r.datos.sides ?? []), at: r.at } : null
}

/**
 * Las tapas encontradas, al día: cada disco con sus temas de hoy (aunque Organizar lo haya movido), si ya está para aplicar o ya se
 * puso después de buscar, y sin los discos que dejaste como están.
 */
export function tapasAlDia(db: Db, props: CoverProposal[], desde: string): CoverProposal[] {
  const temas = new Map<string, number[]>()
  for (const g of albumGroups(db, 2)) temas.set(g.key, [...(temas.get(g.key) ?? []), ...g.tracks.map((t) => t.id)])
  const dejados = dejadosDe(db, 'tapas')
  const pendiente = db.prepare("SELECT 1 FROM pending_changes WHERE file_id = ? AND field IN ('cover', 'folderCover') LIMIT 1")
  const puesta = db.prepare("SELECT 1 FROM journal WHERE file_id = ? AND field IN ('cover', 'folderCover') AND undone_at IS NULL AND applied_at >= ? LIMIT 1")
  const out: CoverProposal[] = []
  for (const p of props) {
    const ids = temas.get(p.key) ?? []
    if (ids.length && ids.every((id) => dejados.has(id))) continue
    const staged = !!p.proposed && ids.some((id) => pendiente.get(id))
    out.push({ ...p, ids, staged, puesta: !!p.proposed && !staged && ids.some((id) => puesta.get(id, desde)) })
  }
  return out
}
