// Filtrar los ajustes de Configuración por palabra: una sección se ve si TODAS las palabras escritas están en su texto (sin mayúsculas
// ni tildes; un plural encuentra el singular). Sin lógica de pantalla, para poder probarla.
const plano = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') // idioma-ok
const raiz = (w: string) => (w.length > 4 && w.endsWith('s') ? w.slice(0, -1) : w)

/** Las palabras de una búsqueda, listas para comparar. */
export const palabras = (q: string) => plano(q).split(/\s+/).filter(Boolean).map(raiz)

/** ¿El texto de una sección responde a lo escrito? Sin nada escrito, siempre. */
export function coincide(texto: string, q: string): boolean {
  const ws = palabras(q)
  if (!ws.length) return true
  const t = plano(texto)
  return ws.every((w) => t.includes(w))
}

/** Las secciones que arrancan abiertas: lo que más se toca (pantalla e idioma, DJ, análisis). El resto, plegado hasta que se lo busque. */
export const ABIERTAS = new Set(['cfg-pantalla', 'cfg-dj', 'cfg-analisis'])
