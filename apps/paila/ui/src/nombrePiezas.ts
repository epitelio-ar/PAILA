// El nombre de un archivo armado con piezas, sin códigos con % (el autor, 05/12: "hacelo más didáctico, no con %%"): las piezas
// en orden (número, artista, título, disco, año, género) y lo que va entre una y otra. Se pasa al patrón con códigos que entienden
// Organizar (core/organizer.ts) y las acciones de tags (core/tagactions.ts), y de vuelta, para abrir los bloques como estaban.

export type Pieza = 'n' | 'artista' | 'titulo' | 'album' | 'anio' | 'genero'
export const PIEZAS: readonly Pieza[] = ['n', 'artista', 'titulo', 'album', 'anio', 'genero']
export type Sep = 'guion' | 'espacio' | 'bajo'
export const SEPS: Record<Sep, string> = { guion: ' - ', bajo: '_', espacio: ' ' }
export interface Nombre { piezas: Pieza[]; sep: Sep }

const CODIGO: Record<Pieza, string> = { n: '%n%', artista: '%artista%', titulo: '%titulo%', album: '%album%', anio: '%año%', genero: '%genero%' } // idioma-ok: los códigos del patrón
const DE_CODIGO: Record<string, Pieza> = { n: 'n', artista: 'artista', titulo: 'titulo', título: 'titulo', album: 'album', álbum: 'album', año: 'anio', anio: 'anio', genero: 'genero', género: 'genero' }

export const aPatron = (x: Nombre) => x.piezas.map((p) => CODIGO[p]).join(SEPS[x.sep])

/** Del patrón con códigos a las piezas; null si tiene algo que las piezas no saben armar (queda para escribirlo a mano). */
export function dePatron(patron: string): Nombre | null {
  for (const sep of Object.keys(SEPS) as Sep[]) {
    const partes = patron.split(SEPS[sep])
    const piezas = partes.map((p) => { const m = p.match(/^%([^%]+)%$/); return m ? DE_CODIGO[m[1].toLowerCase()] : undefined })
    if (piezas.every(Boolean) && new Set(piezas).size === piezas.length) return { piezas: piezas as Pieza[], sep: partes.length > 1 ? sep : 'guion' }
  }
  return null
}

/** Un tema de ejemplo para mostrar el nombre al instante, antes que los temas tuyos. */
const EJEMPLO: Record<Pieza, string> = { n: '07', artista: 'La Renga', titulo: 'Embrolos, fatos y paquetes', album: 'Esquivando charcos', anio: '1991', genero: 'Rock' } // idioma-ok: un tema de ejemplo
/** `muestra`: los datos de un tema tuyo (el primero elegido); lo que le falta sale del tema de ejemplo. */
export type Muestra = Partial<Record<Pieza, string | null>>
export const ejemploNombre = (x: Nombre, muestra: Muestra = {}) => x.piezas.map((p) => muestra[p] || EJEMPLO[p]).join(SEPS[x.sep])
