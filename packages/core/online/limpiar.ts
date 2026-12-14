// Al abrir PAILA, con la biblioteca ya a la vista: lo guardado de internet que venció se borra (online/vence.ts) y lo que se
// había encontrado en Deezer o iTunes para las tapas se suelta (core/covers-guardadas.ts). Condiciones de uso, 13/12/2026.
// Last.fm salió de PAILA el 14/12/2026 (D213: sus condiciones piden cuenta Pro): lo que había guardado de él (sus etiquetas
// y la clave de la persona) se borra (`soltarLastfm`), así ningún género sale de ahí. Los ya aplicados a los archivos no se tocan.
// Si algo falla queda anotado y PAILA sigue igual.
import { transaction, type Db } from '../db'
import type { CoverStore } from '../coverstore'
import { limpiarVencidas } from './vence'
import { soltarTapasDeOtrosServicios } from '../covers-guardadas'
import { anotarFalla } from '../fallas'
import { ajustesQueEmpiezan, borrarAjuste, borrarAjustesQueEmpiezan, leerAjuste } from '../datos/ajustes'

/** Borra lo guardado de Last.fm: sus respuestas, sus fechas de vencimiento y la clave (y su prueba). Devuelve cuántas filas. */
export function soltarLastfm(db: Db): number {
  return transaction(db, () => {
    let n = Number(db.prepare("DELETE FROM online_cache WHERE source = 'lastfm'").run().changes)
    db.prepare("DELETE FROM online_cache_vence WHERE source = 'lastfm'").run()
    for (const k of ['claves.lastfm', 'claves.prueba.lastfm']) if (leerAjuste(db, k) != null) { borrarAjuste(db, k); n++ }
    const otros = ajustesQueEmpiezan(db, 'lastfm.')
    if (otros.length) { borrarAjustesQueEmpiezan(db, 'lastfm.'); n += otros.length }
    return n
  })
}

export function limpiarLoDeInternet(db: Db, tapas: CoverStore): void {
  try { soltarLastfm(db) } catch (e) { anotarFalla('borrar lo guardado de Last.fm', e) }
  try { limpiarVencidas(db) } catch (e) { anotarFalla('borrar lo vencido de internet', e) }
  try { soltarTapasDeOtrosServicios(db, tapas) } catch (e) { anotarFalla('soltar las tapas de Deezer e iTunes', e) }
}
