// La caja de búsqueda de arriba. Dice dónde busca («Buscar en «Mi playlist»…», «Buscar en Música…») y, cuando no es en todo, al
// escribir aparece al lado «en … · Buscar en toda tu música» para pasar la misma búsqueda a todo (dondeBusca, en buscarEn.ts).
import { textos } from '@paila/shared/idioma'
import { Icon } from './icons'

const T = textos({
  buscarTodo: { es: 'Buscar en toda tu música: artista, título, álbum, género o carpeta…  (Ctrl+K: ir a cualquier pantalla)', en: 'Search all your music: artist, title, album, genre or folder…  (Ctrl+K: jump to any screen)' },
  buscarEn: { es: (d: string) => `Buscar en ${d}: artista, título, álbum…  (Ctrl+K: ir a cualquier pantalla)`, en: (d: string) => `Search in ${d}: artist, title, album…  (Ctrl+K: jump to any screen)` },
  en: { es: (d: string) => `en ${d}`, en: (d: string) => `in ${d}` },
  enTodo: { es: 'Buscar en toda tu música', en: 'Search all your music' },
  enTodoTip: { es: (d: string) => `Ahora busca solo en ${d}. Con esto busca lo mismo en toda tu música.`, en: (d: string) => `Right now it only searches in ${d}. This runs the same search over all your music.` },
})

/** `donde`: el nombre de dónde busca (null = toda la música). `onTodo`: pasar a buscar en todo, con lo mismo escrito. */
export default function Buscador({ query, donde, onQuery, onTodo }: { query: string; donde: string | null; onQuery: (q: string) => void; onTodo: () => void }) {
  return (
    <div className="searchbox">
      <Icon name="search" size={15} />
      <input type="search" placeholder={donde ? T.buscarEn(donde) : T.buscarTodo} aria-label={donde ? T.buscarEn(donde) : T.buscarTodo} value={query} onChange={(e) => onQuery(e.target.value)} />
      {query && donde && (
        <span className="buscar-donde small">
          <span className="donde muted" title={T.en(donde)}>{T.en(donde)}</span>
          <button type="button" className="link" title={T.enTodoTip(donde)} onClick={onTodo}>{T.enTodo}</button>
        </span>
      )}
    </div>
  )
}
