// Lo que se puede seguir proponiendo de una respuesta de MusicBrainz guardada (`mb_lookup`) antes del arreglo del 22/12. Hasta
// ese día, por el sonido se usaban las 3 grabaciones de la huella que se llamaban como el tema, fueran de quien fueran (medición del
// 21/12, docs/pruebas/2026-12-21-identificar-temas/informe.md). Dos cosas quedaron guardadas mal y acá se filtran al proponer, sin
// tocar la base ni volver a preguntar (lo guardado hace falta entero para corregir lo que ya se escribió en los archivos):
// - la respuesta entera es de otro artista ("Ethereal" de Fur Coat → la de Exium): no propone nada (esEsteTema, mb-pista.ts);
// - la respuesta es del artista pero su año original pudo salir de otra de las 3 ("Cheap Thrills" de Sia → 2008, de Hervé): ese
//   año no se propone (`sinAnioAjeno`). Las respuestas nuevas llevan `porArtista` y no pasan por acá.
import type { Db } from './db'
import { OnlineCache } from './online/http'
import { huellaGuardada, usabaOtroArtista } from './sonido-mb'
import type { MbResult, MbStatus } from './musicbrainz'

/** Una respuesta guardada. `sinAnio`: se le sacó el año original porque pudo venir de otro artista. */
export type Guardada = { status: MbStatus; result: MbResult | null; sinAnio?: true }

/**
 * Le saca el año original a una respuesta por el sonido de antes del 22/12 si entre las grabaciones que se usaron había alguna de
 * otro artista (se mira la huella guardada de AcoustID; si no está, tampoco se propone: no se puede saber). El disco y su año no
 * cambian: salen de la grabación elegida, que es la del artista. Por eso, si el año original es el mismo que el del disco elegido,
 * se deja: lo confirma la grabación del artista (medido el 22/12: de 12 años así, 6 coincidían y estaban bien). La respuesta queda
 * marcada (`sinAnio`): sin el año original no se sabe si el año del disco elegido es el de una reedición (E135), y el año que
 * proponga va sin tildar (musicbrainz.ts, proposals). Solo lee.
 */
export function sinAnioAjeno(db: Db): (tema: { id: number; artist: string; title: string; duration: number | null }, k: Guardada | null) => Guardada | null {
  const huella = huellaGuardada(db, new OnlineCache(db))
  return (tema, k) => {
    const r = k?.result
    if (!k || !r?.sonido || r.porArtista || !r.anioOriginal || r.anioOriginal === r.year || !usabaOtroArtista(huella(tema.id), tema)) return k
    return { ...k, result: { ...r, anioOriginal: null }, sinAnio: true }
  }
}
