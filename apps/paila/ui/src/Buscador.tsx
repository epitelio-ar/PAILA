// La caja de búsqueda de arriba. Dice dónde busca («Buscar en «Mi playlist»», «Buscar en Música»); pasar la misma búsqueda a toda tu
// música se ofrece en la lista (Biblioteca.tsx). La pista «Ctrl K» abre el buscador de pantallas y acciones (CommandPalette.tsx).
import { textos } from '@paila/shared/idioma'
import { teclas } from '@paila/shared/teclas'
import { Icon } from './icons'
import { ENTER } from './SinResultados'

const T = textos({
  buscarTodo: { es: 'Buscar en tu música', en: 'Search your music' },
  buscarEn: { es: (d: string) => `Buscar en ${d}`, en: (d: string) => `Search in ${d}` },
  tip: { es: 'Por artista, título, álbum, género o carpeta', en: 'By artist, title, album, genre or folder' },
  ir: { es: 'Ir a cualquier pantalla, playlist o ajuste', en: 'Go to any screen, playlist or setting' },
})

/** `donde`: el nombre de dónde busca (null = toda la música). */
export default function Buscador({ query, donde, onQuery, onPaleta }: { query: string; donde: string | null; onQuery: (q: string) => void; onPaleta: () => void }) {
  const dice = donde ? T.buscarEn(donde) : T.buscarTodo
  return (
    <div className="searchbox">
      <Icon name="search" size={16} />
      <input type="search" placeholder={dice} aria-label={dice} title={T.tip} value={query} onChange={(e) => onQuery(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && query) window.dispatchEvent(new Event(ENTER)) }} />
      {!query && <button type="button" className="buscar-ir" title={T.ir} aria-label={T.ir} onClick={onPaleta}>{teclas('Ctrl K')}</button>}
    </div>
  )
}
