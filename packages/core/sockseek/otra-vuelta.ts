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
// artista en la carpeta o el nombre. Lo que llega así va a la misma carpeta de la lista, como "Búsqueda a fondo".
import type { Busqueda, NapiaList, ProblemKind, TrackProgress } from '@paila/shared/napia'
import { ORIGEN_A_FONDO } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { loose } from '../names'
import { sugerida, variantes } from './reintento'
import { NO_SE_PUDO_BUSCAR } from './busqueda-valida'

/**
 * sockseek a fondo, solo para las búsquedas de otra vuelta (la lista normal sigue precisa y rápida). Probado con los temas que
 * NAPIA no consiguió en la PC del autor (docs/pruebas/napia-a-fondo-2026-12-08.md):
 * - `--desperate`: además de "artista título", busca solo el artista, solo el disco y solo el título, y filtra lo que vuelve.
 *   Saca a los artistas que Soulseek bloquea (Ariana Grande: "sweetener" aparece buscando el título) y a los temas que solo
 *   están dentro de la carpeta de su disco ("El Bordo - Así" no aparece; "En la vereda de enfrente" trae el disco entero).
 * - `--strict-title`: el título tiene que estar en el nombre del archivo. Buscando solo el disco o solo el título vuelven
 *   carpetas enteras, y sin esto elegía otro tema de la misma carpeta ("sweetener" → "borderline.flac").
 * - `--pref-strict-artist`: entre lo que sirve, primero lo que tiene el artista en la ruta.
 * - `--remove-brackets`: sin lo que va entre corchetes ("Galaxy (Original Mix) [IAMT RED]": el sello o el catálogo).
 * NO `--artist-maybe-wrong` (1.0.5): con eso sockseek no mira el artista y trae temas de otros con el mismo título
 * ("Ariana Grande - better off" → Foo Fighters, "La Mancha de Rolando - Antes" → Juana Molina, prueba real 08/12).
 * Hasta 1.0.5 decía también `--fallback-level 3`, que el sockseek de NAPIA (3.0.6) no tiene: salía al toque con "Unknown
 * argument" y la otra vuelta y "Buscar de otra forma" no buscaban nada. Cada opción que NAPIA le pasa a sockseek se compara con
 * su ayuda en tests/napia-opciones.test.ts (la de la 3.1.0 y la de la 3.0.6: tienen que andar en las dos).
 * Con el sockseek 3.1.0-napia.1, `--desperate` es `--fallback-level 3`, y el parche de NAPIA le suma dos cosas
 * (apps/napia/sockseek-freno/LEEME.md): la búsqueda por el título solo acepta el artista escrito sin espacios ("Alma Fuerte" →
 * "Almafuerte/…/08 - Buitres.flac"), y un título que aparece solo antes de un número de tema es el del disco, no el del archivo
 * ("Ariana Grande - Sweetener - 03 - the light is coming" ya no cuenta como "sweetener"). Medido el 08/12 con los mismos 30
 * temas: la otra vuelta encontró 5 de 24 con la 3.0.6 y 14 de 24 con la 3.1.0.
 * Las búsquedas por tiempo NO se tocan (34 cada 220 s: más, y el servidor te echa 30 minutos).
 */
export const A_FONDO = ['--desperate', '--strict-title', '--pref-strict-artist', '--remove-brackets']

/** Cómo se llama la lista de la otra vuelta: «Búsqueda a fondo» (es un dato; en pantalla va traducido, @paila/shared/napia). */
export const OTRA_VUELTA = ORIGEN_A_FONDO

/** Los motivos de sockseek que quieren decir "con ese nombre no aparece": vale la pena buscarlo de otra forma. */
const SIN_RESULTADOS = new Set(['NoSearchResults', 'InvalidSearchString'])
/** Tope por lista: cada búsqueda gasta del cupo de Soulseek (34 cada 220 s), así que 150 son unos 16 minutos. */
export const MAX_OTRA_VUELTA = 150

/** El artista sin lo que va entre paréntesis ("Las pastillas del abuelo (DJ NEK)" → "Las pastillas del abuelo") ni espacios dobles. */
export const artistaLimpio = (a: string) => a.replace(/\s*[([][^)\]]*[)\]]\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()

/**
 * La forma corta de un artista con banda: "Indio Solari y los Fundamentalistas del Aire Acondicionado" → "Indio Solari", "Bob Marley
 * & The Wailers" → "Bob Marley". En Soulseek muchas carpetas dicen solo la forma corta, y una ruta con el nombre largo también la
 * contiene: buscar con la corta encuentra las dos. Solo si quedan dos palabras o más ("Danny & The T-Birds" queda igual).
 */
const CON_BANDA = /^(.+?)\s+(?:y\s+(?:los|las|la|el|su|sus)|and\s+(?:the|his|her)|&\s+(?:the|his|her|los|las)|con\s+(?:los|las|la|el|su|sus))\s+\S.*$/i
export function artistaCorto(a: string): string {
  const m = a.trim().match(CON_BANDA)
  return m && m[1].trim().split(/\s+/).length >= 2 ? m[1].trim() : a.trim()
}

/** La búsqueda de la otra vuelta para un tema: la más limpia que no cambia de versión, con el artista sin agregados y en su forma corta. */
export function busquedaLimpia(t: Busqueda): Busqueda {
  const v = sugerida(variantes(t))
  const artist = artistaCorto(artistaLimpio(v?.artist ?? t.artist)), title = (v?.title ?? t.title).trim()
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
 * El motivo es el mismo que el de una búsqueda que no llegó entera (progress.ts, NO_SE_PUDO_BUSCAR; antes, 'SinConexion').
 */
export function sinConexion(tracks: TrackProgress[], problema: ProblemKind | null | undefined): number {
  if (!problema || !SIN_CONEXION.includes(problema)) return 0
  let n = 0
  for (const t of tracks) {
    if (t.state !== 'noEncontrado' || (t.motivo != null && t.motivo !== 'NoSearchResults')) continue
    Object.assign(t, { state: 'fallo', motivo: NO_SE_PUDO_BUSCAR, detail: T.sinConexion }); n++
  }
  return n
}
