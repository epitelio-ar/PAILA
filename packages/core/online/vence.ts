// Cuánto se guarda lo que contesta cada servicio de internet (la caché `online_cache`, core/online/http.ts). Antes se guardaba
// para siempre; las condiciones de uso de algunos servicios no lo permiten (revisión del 13/12/2026,
// docs/pruebas/2026-12-13-condiciones-de-uso.md, y la decisión del autor sobre Deezer en docs/DECISIONES.md):
// - Deezer: solo para encontrar el tema; sus condiciones prohíben las copias locales. Se guarda lo mínimo para no repetir la
//   misma búsqueda en una sesión de trabajo: 24 horas.
// - Discogs: no mostrar datos de más de 6 horas (lo que citan otros proyectos de sus condiciones; la página oficial no se dejó
//   leer: si no fuera así, 6 horas es lo conservador).
// MusicBrainz (datos abiertos), AcoustID y AudD no vencen. Lo vencido no se usa (es como si no se hubiera buscado: la próxima
// búsqueda lo pide de nuevo) y se borra al abrir PAILA (`limpiarVencidas`). La tabla `online_cache_vence` (una fecha dicha por el
// servicio) era de Last.fm, que salió de PAILA el 14/12/2026 (D213): se sigue leyendo para borrar lo que quedó.
import { transaction, type Db } from '../db'

const HORA = 3_600_000
export const VENCE_DEEZER_MS = 24 * HORA
export const VENCE_DISCOGS_MS = 6 * HORA

/** Qué vence y cuándo: un área de la caché (y, en «discos», qué servicio por el comienzo de la clave). */
const REGLAS: { area: string; prefijo?: string; ms: number }[] = [
  { area: 'deezer', ms: VENCE_DEEZER_MS },
  { area: 'discos', prefijo: 'dz|', ms: VENCE_DEEZER_MS },
  { area: 'discogs', ms: VENCE_DISCOGS_MS },
  { area: 'discos', prefijo: 'dg|', ms: VENCE_DISCOGS_MS },
]
/** Las áreas donde algo vence (para no preguntar por las demás). */
export const AREAS_QUE_VENCEN = new Set(REGLAS.map((r) => r.area))

/** Cuánto vale lo guardado en esa área con esa clave (ms); null: no vence. */
export function venceDe(area: string, query: string): number | null {
  return REGLAS.find((r) => r.area === area && (!r.prefijo || query.startsWith(r.prefijo)))?.ms ?? null
}

/** ¿Ya venció? `vence`: la fecha que dejó la respuesta (la usaba Last.fm); si no hay, la regla del área desde `lookedAt`. */
export function vencida(area: string, query: string, lookedAt: string, vence: string | null, ahora: number): boolean {
  if (vence) return Date.parse(vence) <= ahora
  const ms = venceDe(area, query)
  if (ms == null) return false
  const t = Date.parse(lookedAt)
  return !Number.isFinite(t) || t + ms <= ahora
}

/** Borra de la caché lo vencido. Devuelve cuántas respuestas borró. */
export function limpiarVencidas(db: Db, ahora = Date.now()): number {
  return transaction(db, () => {
    let n = 0
    n += Number(db.prepare('DELETE FROM online_cache WHERE EXISTS (SELECT 1 FROM online_cache_vence v WHERE v.source = online_cache.source AND v.query = online_cache.query AND v.vence <= ?)').run(new Date(ahora).toISOString()).changes)
    for (const r of REGLAS) {
      const antes = new Date(ahora - r.ms).toISOString()
      n += Number(db.prepare(`DELETE FROM online_cache WHERE source = ? ${r.prefijo ? 'AND substr(query, 1, ?) = ?' : ''} AND looked_at <= ?
        AND NOT EXISTS (SELECT 1 FROM online_cache_vence v WHERE v.source = online_cache.source AND v.query = online_cache.query)`)
        .run(...(r.prefijo ? [r.area, r.prefijo.length, r.prefijo, antes] : [r.area, antes])).changes)
    }
    db.prepare('DELETE FROM online_cache_vence WHERE NOT EXISTS (SELECT 1 FROM online_cache c WHERE c.source = online_cache_vence.source AND c.query = online_cache_vence.query)').run()
    return n
  })
}
