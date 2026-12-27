// Pantalla Discos: todos los discos de tu música con su tapa. Tocar uno abre su página (PaginaDisco.tsx); el clic derecho, el menú de
// siempre con todos sus temas. Qué es un disco y en qué orden van: packages/shared/discos.ts. La grilla: Cajas.tsx.
import { Cargando } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import type { DiscoEnLista } from '@paila/shared/discos'
import { irAlDisco } from './buscarEn'
import CabeceraLista from './CabeceraLista'
import { CajaDisco, GrillaCajas } from './Cajas'
import EmptyState from './EmptyState'
import { SinMusica } from './escanear'
import { useDiscos, type DeDonde } from './hooks/useDiscos'

const T = textos({
  titulo: { es: 'Discos', en: 'Albums' },
  n: { es: (k: number) => cant(k, 'disco', 'discos'), en: (k: number) => cant(k, 'album', 'albums') },
  temas: { es: (k: number) => cant(k, 'tema', 'temas'), en: (k: number) => cant(k, 'track', 'tracks') },
  varios: { es: 'Varios artistas', en: 'Various artists' },
  juntando: { es: 'Juntando tus discos…', en: 'Gathering your albums…' },
  nadaT: { es: 'Todavía no hay discos', en: 'No albums yet' },
  nada: { es: 'Acá van los temas que dicen de qué disco son, desde tres del mismo.', en: 'Tracks that say which album they are from go here, from three of the same one.' },
})

export default function Discos({ sinMusica, ...de }: DeDonde & { sinMusica: boolean }) {
  const discos = useDiscos(de)
  return (
    <div className="page pagina-discos">
      <CabeceraLista titulo={T.titulo} sub={discos?.length ? T.n(discos.length) : ''} />
      {sinMusica ? <SinMusica /> : !discos ? <Cargando>{T.juntando}</Cargando> : discos.length ? <Grilla discos={discos} /> : <EmptyState title={T.nadaT}>{T.nada}</EmptyState>}
    </div>
  )
}

const Grilla = ({ discos }: { discos: DiscoEnLista[] }) => (
  <GrillaCajas clave="discos" n={discos.length} caja={(i, teclado) => {
    const d = discos[i], quien = d.artista ?? T.varios
    return <CajaDisco key={d.id} id={d.id} titulo={d.titulo} sub={quien} tip={[d.titulo, quien, [d.anio, T.temas(d.n)].filter(Boolean).join(' · ')].join('\n')} ids={d.ids}
      {...teclado} onAbrir={() => irAlDisco(d.titulo, d.artista, d.id)} />
  }} />
)
