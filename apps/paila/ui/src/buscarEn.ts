// Buscar en la biblioteca desde cualquier pantalla: tocar el artista o el disco en Escuchando o en la ficha, o una nota en
// Análisis, abre la biblioteca con esa búsqueda (App.tsx escucha el evento). Lo que se ve tocable tiene que hacer algo
// (prueba con la persona 2, 01/11: tocaba el disco, el artista y las notas, y no pasaba nada).
const EVENTO = 'paila:buscar'

export const buscarEnBiblioteca = (q: string) => window.dispatchEvent(new CustomEvent<string>(EVENTO, { detail: q }))

/** La búsqueda de los temas con esa nota (la entiende shared/tableview.ts: "nota:F"). */
export const buscarNota = (g: string) => buscarEnBiblioteca(`nota:${g}`)

export function alBuscar(f: (q: string) => void) {
  const h = (e: Event) => f((e as CustomEvent<string>).detail)
  window.addEventListener(EVENTO, h)
  return () => window.removeEventListener(EVENTO, h)
}

/**
 * Dónde busca la caja de arriba, con nombre, o null si busca en toda la música. La caja busca en lo que está abierto (una playlist,
 * una colección, un filtro de «solo los que…») y antes no lo decía: se escribía un artista con una playlist abierta, salían dos
 * temas y parecía que no había más (auditoría del 09/12; el autor: que diga dónde busca y deje pasar a toda la música).
 */
export function dondeBusca(d: { playlist: string | null; coleccion: string | null; filtro: string | null }): string | null {
  if (d.playlist != null) return `«${d.playlist}»`
  if (d.coleccion == null) return d.filtro
  return d.filtro ? `${d.coleccion} (${d.filtro})` : d.coleccion
}
