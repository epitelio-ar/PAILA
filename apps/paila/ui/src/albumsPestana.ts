// Con qué pestaña abre «Discos y tapas» cuando te mandan ahí por las tapas (el renglón «Tapas» del Inicio, el cartelito
// «Buscando tapas»): antes abría siempre en «Discos completos» y había que encontrar la otra pestaña (auditoría del 09/12).
export type PestanaAlbums = 'completos' | 'tapas'
let pedida: PestanaAlbums | null = null
/** Que la próxima vez que se abra «Discos y tapas» arranque en Tapas. */
export const pedirTapas = () => { pedida = 'tapas' }
/** Lo usa la pantalla al abrir (una sola vez). */
export const tomarPestana = (): PestanaAlbums | null => { const p = pedida; pedida = null; return p }
/** La pestaña que corresponde a esa parte del estado o a ese trabajo en curso (null = la de siempre). */
export const pestanaDe = (clave: string): PestanaAlbums | null => (clave === 'tapas' || clave === 'covers' ? 'tapas' : null)
