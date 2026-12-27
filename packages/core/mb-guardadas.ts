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
import type { Candidato, MbResult, MbStatus } from './musicbrainz'
import { carpetasDesparejas } from './mb-resultado'
import { soloPorElCodigo } from './mb-codigo'
import { carpetaDe, comoSeLlama, sinNumero } from './mb-pista'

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

/**
 * Las respuestas guardadas con una versión anterior a las que les falta algo que hoy se usa: se vuelven a preguntar una vez.
 * `todos`: los temas por completar con lo que tienen guardado (para mirar la carpeta entera).
 */
export function repreguntar(todos: { c: Candidato; k: Guardada | null }[]): (c: Candidato, k: Guardada) => boolean {
  // un tema sin año cuya respuesta guardada es de un disco sospechoso y no trae el año original (se guardaba desde el 13/11): para
  // tener el año en que salió el tema y no el de la recopilación
  const sinOriginal = (c: Candidato, k: Guardada) => !c.year && !!k.result?.suspicious && k.result.anioOriginal === undefined
  // una respuesta de un disco sospechoso guardada antes del 05/12 (el disco salía solo de la grabación mejor puntuada: el vivo
  // de La Renga en vez de Esquivando charcos)
  const sospechosaVieja = (k: Guardada) => !!k.result?.suspicious && !k.result.todas
  // una guardada sin la lista de discos (antes del 05/12), en una carpeta de 3 temas o más donde no todos dicen el mismo disco:
  // para poder elegir el disco de toda la carpeta (mb-carpeta.ts). Lo que encontró solo el código cuenta como sin respuesta: no
  // decide por los vecinos (mb-codigo.ts, soloPorElCodigo)
  const desparejas = carpetasDesparejas(todos.map((x) => (soloPorElCodigo(x.k?.result) ? { ...x, k: null } : x)))
  const sinDiscos = (c: Candidato, k: Guardada) => k.status === 'ok' && !k.result?.discos && desparejas.has(carpetaDe(c.rel))
  // un tema sin número de pista con una respuesta guardada antes del 13/12 (sin el lugar en cada disco)
  const sinPistas = (c: Candidato, k: Guardada) => sinNumero(c.track) && k.status === 'ok' && !!k.result && !k.result.pistas
  // una respuesta por el sonido que trajo otra canción, guardada antes del 13/12 (la huella también tenía grabaciones de este tema,
  // pero se usaban las primeras: "Billie Jean" → "Vietnam"): ahora se pregunta con las que se llaman como el tema
  const otraVieja = (c: Candidato, k: Guardada) => k.status === 'ok' && !!k.result?.sonido && !k.result.porTema && comoSeLlama(c.title, k.result.title) === 'otro'
  return (c, k) => sinOriginal(c, k) || sospechosaVieja(k) || sinDiscos(c, k) || sinPistas(c, k) || otraVieja(c, k)
}
