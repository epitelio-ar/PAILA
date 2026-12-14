// Con qué pestaña abre una pantalla cuando te mandan ahí desde otro lado (el renglón del Inicio, el cartelito de un trabajo en
// curso). Tapas: abre en «Tapas» salvo que te manden a «Discos completos». Nombres y tags: el cartelito «Buscando en MusicBrainz»
// abre en «Disco, año y pista», que es donde se ve ese avance (D189, 13/12).
export type PestanaAlbums = 'completos' | 'tapas'
export type PestanaNombres = 'nombres' | 'datos'
let pedida: PestanaAlbums | null = null
let pedidaNombres: PestanaNombres | null = null
/** Que la próxima vez que se abra Tapas arranque en Tapas. */
export const pedirTapas = () => { pedida = 'tapas' }
/** Lo usa la pantalla al abrir (una sola vez). */
export const tomarPestana = (): PestanaAlbums | null => { const p = pedida; pedida = null; return p }
/** Que la próxima vez que se abra Nombres y tags arranque en esa pestaña. */
export const pedirPestanaNombres = (p: PestanaNombres) => { pedidaNombres = p }
export const tomarPestanaNombres = (): PestanaNombres | null => { const p = pedidaNombres; pedidaNombres = null; return p }
/** La pestaña de Tapas que corresponde a esa parte del estado o a ese trabajo en curso (null = la de siempre). */
export const pestanaDe = (clave: string): PestanaAlbums | null => (clave === 'tapas' || clave === 'covers' ? 'tapas' : null)
/** La pestaña de Nombres y tags de ese trabajo en curso (null = la de siempre). */
export const pestanaNombresDe = (trabajo: string): PestanaNombres | null => (trabajo === 'mb' ? 'datos' : trabajo === 'names' ? 'nombres' : null)
