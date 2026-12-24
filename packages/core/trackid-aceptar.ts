// Track ID: lo que la persona acepta en la pantalla («Sumar N nombres a lo que vas a aplicar», y el tracklist de un set al comentario
// de su tag) entra a la lista como ELEGIDO A MANO (core/revision-apagados.ts, `sumadoAMano`). Sin esa marca, el artista, el título,
// el disco y el comentario cuentan como «lo armó Ordenar sola»: la pantalla decía «revisalo en la barra de arriba» y la barra lo
// mostraba como «Ordenar propone…» sin aplicarlo (revisión de E200, N3). Nada de esto toca archivos: escribe Aplicar.
import type { Db } from './db'
import type { Changes } from './changes'
import { sumadoAMano } from './revision-apagados'

export interface NombreAceptado { fileId: number; artist: string | null; title: string; album?: string | null }

/** Suma el nombre aceptado de cada tema (artista, disco de la edición oficial y título). Devuelve cuántos títulos entraron. */
export function aceptarNombres(db: Db, changes: Changes, items: NombreAceptado[]): number {
  changes.stageMany(items.flatMap((it) => [
    ...(it.artist ? [{ id: it.fileId, field: 'artist' as const, value: it.artist }] : []),
    ...(it.album ? [{ id: it.fileId, field: 'album' as const, value: it.album }] : []), // el disco de la edición instrumental o acapella oficial
    { id: it.fileId, field: 'title' as const, value: it.title },
  ]))
  const armados = [...changes.armados]
  sumadoAMano(db, { cambios: armados }) // solo lo que entró a la lista: lo que ya decía eso no queda con una marca suelta
  return armados.filter((c) => c.field === 'title').length
}

/** El tracklist de un set, al comentario de su tag: también lo eligió la persona. */
export function aceptarComentario(db: Db, changes: Changes, fileId: number, comentario: string): number {
  const r = changes.stage([fileId], 'comment', comentario)
  sumadoAMano(db, { cambios: changes.armados })
  return r.staged
}
