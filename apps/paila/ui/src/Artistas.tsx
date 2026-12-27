// Pantalla Artistas: tus artistas con la tapa de uno de sus discos. Al entrar, los de tres temas o más (la mayoría tiene uno solo); el
// resto, con «Ver todos» al final. El buscador de arriba filtra acá, entre todos. Tocar uno abre su página (PaginaDisco.tsx) y el clic
// derecho, el menú de siempre con sus temas. Quiénes son y qué tiene cada uno: packages/shared/discos.ts. La grilla: Cajas.tsx.
import { useMemo, useState } from 'react'
import { Boton, Cargando } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import { plano } from '@paila/shared/claves-disco'
import { artistasDeEntrada, type ArtistaEnLista } from '@paila/shared/discos'
import { buscarArtistas, useBuscaArtistas } from './buscaArtistas'
import { irAlArtista } from './buscarEn'
import CabeceraLista from './CabeceraLista'
import { CajaDisco, GrillaCajas } from './Cajas'
import EmptyState from './EmptyState'
import { SinMusica } from './escanear'
import { n } from './format'
import { useArtistas, type DeDonde } from './hooks/useDiscos'
import { TapaArtista } from './Tapas'

const T = textos({
  titulo: { es: 'Artistas', en: 'Artists' },
  n: { es: (k: number) => cant(k, 'artista', 'artistas'), en: (k: number) => cant(k, 'artist', 'artists') },
  conTres: { es: (k: number, todos: number) => `${n(k)} con tres temas o más · ${n(todos)} en total`, en: (k: number, todos: number) => `${n(k)} with three tracks or more · ${n(todos)} in all` },
  tiene: { es: (d: number, t: number) => `${d ? `${cant(d, 'disco', 'discos')} · ` : ''}${cant(t, 'tema', 'temas')}`, en: (d: number, t: number) => `${d ? `${cant(d, 'album', 'albums')} · ` : ''}${cant(t, 'track', 'tracks')}` },
  verTodos: { es: (k: number) => `Ver todos (${n(k)})`, en: (k: number) => `See all (${n(k)})` },
  verMenos: { es: 'Ver solo los de tres temas o más', en: 'See only those with three tracks or more' },
  ninguno: { es: (q: string) => `Ningún artista se llama «${q}».`, en: (q: string) => `No artist is called "${q}".` },
  limpiar: { es: 'Borrar la búsqueda', en: 'Clear the search' },
  juntando: { es: 'Juntando tus artistas…', en: 'Gathering your artists…' },
  nadaT: { es: 'Todavía no hay artistas', en: 'No artists yet' },
  nada: { es: 'Acá van los artistas de los temas que dicen de quién son.', en: 'The artists of the tracks that say who they are by go here.' },
})

/** Si se tocó «Ver todos»: queda así mientras PAILA está abierta, para volver de un artista al mismo lugar. */
let todosAbiertos = false

export default function Artistas({ sinMusica, ...de }: DeDonde & { sinMusica: boolean }) {
  const todos = useArtistas(de), q = useBuscaArtistas().trim()
  const [abiertos, setAbiertos] = useState(todosAbiertos)
  const abrir = (v: boolean) => { todosAbiertos = v; setAbiertos(v) }
  const entrada = useMemo(() => artistasDeEntrada(todos ?? []), [todos])
  const lista = useMemo(() => {
    if (!q) return abiertos ? todos ?? [] : entrada
    const palabras = plano(q).split(/\s+/)
    return (todos ?? []).filter((a) => { const s = plano(a.nombre); return palabras.every((p) => s.includes(p)) })
  }, [todos, entrada, abiertos, q])
  const hayMas = !!todos && entrada.length < todos.length
  const sub = !todos?.length ? '' : q ? T.n(lista.length) : hayMas ? T.conTres(entrada.length, todos.length) : T.n(todos.length)
  // cada lista se acuerda de su lugar: la de entrada, la de todos y la de lo buscado
  const clave = q ? `artistas?${q}` : abiertos ? 'artistas-todos' : 'artistas'
  return (
    <div className="page pagina-discos">
      <CabeceraLista titulo={T.titulo} sub={sub}>{hayMas && abiertos && !q && <button type="button" className="link" onClick={() => abrir(false)}>{T.verMenos}</button>}</CabeceraLista>
      {sinMusica ? <SinMusica /> : !todos ? <Cargando>{T.juntando}</Cargando> : !todos.length ? <EmptyState title={T.nadaT}>{T.nada}</EmptyState>
        : !lista.length ? <p className="muted">{T.ninguno(q)} <button type="button" className="link" onClick={() => buscarArtistas('')}>{T.limpiar}</button></p>
          : <Grilla key={clave} clave={clave} artistas={lista} pie={hayMas && !abiertos && !q && <div className="discos-pie"><Boton variant="ghost" onClick={() => abrir(true)}>{T.verTodos(todos.length)}</Boton></div>} />}
    </div>
  )
}

const Grilla = ({ clave, artistas, pie }: { clave: string; artistas: readonly ArtistaEnLista[]; pie: React.ReactNode }) => (
  <GrillaCajas clave={clave} n={artistas.length} pie={pie} caja={(i, teclado) => {
    const a = artistas[i], tiene = T.tiene(a.discos, a.ids.length)
    return <CajaDisco key={a.clave} tapa={<TapaArtista ids={a.tapas} name={a.nombre} />} titulo={a.nombre} sub={tiene} tip={`${a.nombre}\n${tiene}`} ids={a.ids} {...teclado} onAbrir={() => irAlArtista(a.nombre)} />
  }} />
)
