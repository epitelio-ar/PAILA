// NAPIA: la otra vuelta sola (el autor, 08/12: "proactivo e inteligente, no solo mis ejemplos"). Mirando los 263 temas que
// NAPIA no consiguió en su historial real (docs/pruebas/datos-nombres-2026-12-08/), los motivos se repiten:
// - Soulseek bloquea las búsquedas de algunos artistas (una lista que manda el servidor y otros que no anuncia: Rihanna,
//   Ariana Grande). "Ariana Grande - sweetener" da cero resultados aunque lo tengan miles; buscando solo el título, aparece.
// - el artista escrito distinto que en Soulseek: "Alma Fuerte" (Almafuerte), "LED ZEPELLIN", "Las pastillas del abuelo (DJ NEK)",
//   "Earth, Wind & Fire, The Emotions", "Rodrigo - Rodrigo Por lo que yo te quiero", un seudónimo, un disco en vivo con otro nombre.
// - agregados en el título que nadie escribe: "(Single Version; 2019 Remaster)", "(Prod. by Halpe)", "[IAMT RED]", "(Remasterizado)".
// Antes, "Buscar de otra forma" era a mano y tema por tema. Ahora, al terminar una lista, lo que dio "nadie lo tiene" se vuelve a
// buscar solo, una sola vez: con la búsqueda más limpia (core/sockseek/reintento.ts, sin cambiar de versión) y con sockseek a
// fondo (A_FONDO): si no hay resultados, prueba con cada artista y solo con el título, y prefiere los archivos que tienen el
// artista en la carpeta o el nombre. Lo que llega así va a la misma carpeta de la lista, como "Otra vuelta sola".
import type { Busqueda, NapiaList, ProblemKind, TrackProgress } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { loose } from '../names'
import { sugerida, variantes } from './reintento'

/**
 * sockseek a fondo, solo para las búsquedas de otra vuelta (la lista normal sigue precisa y rápida):
 * - `--fallback-level 3`: sin resultados, prueba con el primer artista, con cada uno y después solo con el título o el disco;
 * - `--artist-maybe-wrong`: además busca sin el artista (los bloqueados y los mal escritos);
 * - `--pref-strict-artist`: entre lo que sirve, primero lo que tiene el artista en la ruta (que no traiga otro tema con el
 *   mismo nombre de otra banda);
 * - `--remove-brackets`: sin lo que va entre corchetes ("Galaxy (Original Mix) [IAMT RED]": el sello o el catálogo).
 * Las búsquedas por tiempo NO se tocan (34 cada 220 s: más, y el servidor te echa 30 minutos).
 */
export const A_FONDO = ['--fallback-level', '3', '--artist-maybe-wrong', '--pref-strict-artist', '--remove-brackets']

/** Cómo se llama la lista de la otra vuelta (es un dato, como "Otra búsqueda": el nombre de la lista no cambia). */
export const OTRA_VUELTA = 'Otra vuelta sola' // idioma-ok (dato del origen de la lista, no un texto de pantalla)

/** Los motivos de sockseek que quieren decir "con ese nombre no aparece": vale la pena buscarlo de otra forma. */
const SIN_RESULTADOS = new Set(['NoSearchResults', 'InvalidSearchString'])
/** Tope por lista: cada búsqueda gasta del cupo de Soulseek (34 cada 220 s), así que 150 son unos 16 minutos. */
export const MAX_OTRA_VUELTA = 150

/** El artista sin lo que va entre paréntesis ("Las pastillas del abuelo (DJ NEK)" → "Las pastillas del abuelo") ni espacios dobles. */
export const artistaLimpio = (a: string) => a.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()

/** La búsqueda de la otra vuelta para un tema: la más limpia que no cambia de versión, con el artista sin agregados. */
export function busquedaLimpia(t: Busqueda): Busqueda {
  const v = sugerida(variantes(t))
  const artist = artistaLimpio(v?.artist ?? t.artist), title = (v?.title ?? t.title).trim()
  return { artist, title }
}

/**
 * Lo que vale la pena buscar de nuevo al terminar una lista: lo que dio "nadie lo tiene" (no lo que se encontró en mala calidad,
 * otra versión o sin conexión con quien lo tenía: eso no se arregla cambiando la búsqueda). Conserva el disco y la duración del
 * pedido (sockseek los usa para elegir), sin repetidos y con tope.
 */
export function otraVuelta(tracks: TrackProgress[], pedidos: NapiaList['tracks'], max = MAX_OTRA_VUELTA): NapiaList['tracks'] {
  const dePedido = new Map(pedidos.map((p) => [loose(`${p.artist}|${p.title}`), p]))
  const out: NapiaList['tracks'] = [], vistas = new Set<string>()
  for (const t of tracks) {
    if (t.state !== 'noEncontrado' || !SIN_RESULTADOS.has(t.motivo ?? '')) continue
    const b = busquedaLimpia(t), k = loose(`${b.artist}|${b.title}`)
    if (!b.title || vistas.has(k)) continue
    vistas.add(k)
    const p = dePedido.get(loose(`${t.artist}|${t.title}`))
    out.push({ artist: b.artist, title: b.title, album: p?.album ?? null, duration: p?.duration ?? null, ...(p?.reemplaza ? { reemplaza: p.reemplaza } : {}) })
    if (out.length >= max) break
  }
  return out
}

const T = textos({
  sinConexion: { es: 'No se pudo buscar: se cortó la conexión con Soulseek. Se vuelve a buscar la próxima vez.', en: "Couldn't search: the connection to Soulseek dropped. It will be searched again next time." },
})

/** Los problemas que cortan la conexión con Soulseek (o con internet): mientras duran, toda búsqueda vuelve vacía. */
const SIN_CONEXION: ProblemKind[] = ['caido', 'login', 'echado', 'noConecta', 'routerTrabado']

/**
 * Si la lista terminó con la conexión cortada, lo que dio "nadie lo tiene" no es cierto: se buscó sin conexión. En el historial
 * real (05/12) toda la discografía de El Bordo (38), La Mancha de Rolando (30) e Indio Solari (17) quedó como "nadie lo tiene"
 * en listas que terminaron con "No se pudo entrar a Soulseek", y PAILA los marcó «No está en Soulseek». Ahora quedan como
 * "no se pudo buscar" (no van a esa marca ni a la otra vuelta) y la próxima vez se vuelven a buscar. Devuelve cuántos cambió.
 */
export function sinConexion(tracks: TrackProgress[], problema: ProblemKind | null | undefined): number {
  if (!problema || !SIN_CONEXION.includes(problema)) return 0
  let n = 0
  for (const t of tracks) {
    if (t.state !== 'noEncontrado' || (t.motivo != null && t.motivo !== 'NoSearchResults')) continue
    Object.assign(t, { state: 'fallo', motivo: 'SinConexion', detail: T.sinConexion }); n++
  }
  return n
}
