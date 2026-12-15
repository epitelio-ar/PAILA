// Las formas concretas de buscar un tema que no se consiguió (el autor, 14/12: «"buscar de otra forma" no ofrece formas de
// buscarlo»). Para cada tema, sin red: la búsqueda ya armada para editar (la más simple de las rondas de otra-vuelta.ts, «Indio
// Solari tio Alberto Bici»), 2 o 3 sugerencias de un clic (sin paréntesis ni feat., solo el primer artista, sin tildes, palabras
// clave), «Ver lo que apareció» si quedó algo en «descartados» (trucho, no mejor que el tuyo, otra versión) y «Buscar el disco
// entero» si se sabe el disco. Lo usa la ventana «Buscar de otra forma» de NAPIA (Reintentar.tsx, por ipc).
import type { Busqueda, Falta, FormasDeBuscar, Sugerencia } from '@paila/shared/napia'
export type { Falta, FormasDeBuscar, Sugerencia }
import { textos } from '@paila/shared/idioma'
import { consultasPorRonda } from './otra-vuelta'

const T = textos({
  limpia: { es: 'Sin paréntesis ni feat.', en: 'Without brackets or feat.' },
  primero: { es: 'Solo el primer artista', en: 'Only the first artist' },
  sinTildes: { es: 'Sin tildes ni signos', en: 'Without accents or symbols' },
  clave: { es: 'Palabras clave', en: 'Keywords' },
})
const ETIQUETAS = () => [T.limpia, T.primero, T.sinTildes, T.clave]

const igual = (a: Busqueda, b: Busqueda) => `${a.artist}|${a.title}`.toLowerCase().trim() === `${b.artist}|${b.title}`.toLowerCase().trim()
/** La búsqueda escrita en una línea, como se tipea en Soulseek. */
export const enUnaLinea = (b: Busqueda) => `${b.artist} ${b.title}`.replace(/\s+/g, ' ').trim()

export function formasDeBuscar(t: Falta, max = 3): FormasDeBuscar {
  const rondas = consultasPorRonda(t)
  const distintas: Sugerencia[] = []
  const simple = [...rondas].reverse().find((b): b is Busqueda => !!b) ?? t
  // de un clic, las que no son ni la de antes ni la que ya está escrita en el campo
  rondas.forEach((b, ronda) => { if (b && !igual(b, t) && enUnaLinea(b) !== enUnaLinea(simple)) distintas.push({ ...b, ronda, etiqueta: ETIQUETAS()[ronda] }) })
  return {
    armada: enUnaLinea(simple),
    sugerencias: distintas.slice(0, max),
    verLoQueAparecio: t.estado === 'soloFalsa' || t.estado === 'sinMejor' || /descartados/.test(t.detalle ?? ''),
    discoEntero: t.album?.trim() ? { artist: t.artist, title: t.album.trim() } : null,
  }
}

