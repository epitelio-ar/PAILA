// Todos los temas de un disco de Deezer. `/album/{id}` trae adentro solo los primeros 25 (el autor, 15/12: «¿los discos tienen
// límite de 25? Quise bajar uno que tiene 30»): el resto se pide de a 100 en `/album/{id}/tracks`, hasta llegar a `nb_tracks`. Lo
// usan Buscar (core/buscar.ts, un disco de un resultado o de un link) y «Un disco» (core/sockseek/disco.ts, la lista oficial).

/** Lo que hace falta del disco: los temas que vinieron adentro y cuántos tiene. */
export interface DiscoDeezerCrudo<T> { nb_tracks?: number; tracks?: { data?: T[] } }

/** Hasta cuántos temas se piden (una caja de 10 CD tiene ~200). */
const TOPE = 500

/** Los temas del disco, completos. `traer(ruta)`: la ruta de la API de Deezer ("/album/123/tracks?index=25&limit=100"). */
export async function temasDiscoDeezer<T>(id: string, disco: DiscoDeezerCrudo<T>, traer: (ruta: string) => Promise<{ data?: T[] } | null | undefined>): Promise<T[]> {
  let temas = disco.tracks?.data ?? []
  const total = Math.min(disco.nb_tracks ?? 0, TOPE)
  while (temas.length < total) {
    const r = await traer(`/album/${encodeURIComponent(id)}/tracks?index=${temas.length}&limit=100`)
    const mas = r?.data ?? []
    if (!mas.length) break
    temas = temas.concat(mas)
  }
  return temas
}
