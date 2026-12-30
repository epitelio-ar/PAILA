// Elegir temas en una pantalla que hace algo con ellos (Grilla, Pendrive y celular): los botones de dónde salen y la misma tabla de Temas con
// sus casillas, donde tocar el renglón lo tilda. El estado, en hooks/useElegidor.ts; la barra de abajo, cada pantalla (BarraElegidos.tsx).
import { useState, type ReactNode } from 'react'
import type { PlaylistNode } from '@paila/shared/types'
import type { DiscoEnLista } from '@paila/shared/discos'
import { num, plural, textos } from '@paila/shared/idioma'
import { Icon } from './icons'
import { useDiscos, type DeDonde } from './hooks/useDiscos'
import type { UsoElegidor } from './hooks/useElegidor'
import MenuMas from './MenuMas'
import { buscarNombre, type Nombrado } from './elegidorBuscar'
import type { VerTabla } from './MenuTabla'
import TrackTable, { type useColumns } from './TrackTable'

const T = textos({
  buscar: { es: 'Buscar', en: 'Search' },
  mas: { es: (k: number) => `Hay ${num(k)} más: escribí para encontrarlos.`, en: (k: number) => `${num(k)} more: type to find ${plural(k, 'it', 'them')}.` },
  ninguna: { es: 'No hay ninguno con ese nombre.', en: 'Nothing with that name.' },
  sinPlaylists: { es: 'Todavía no tenés playlists.', en: "You don't have playlists yet." },
  sinDiscos: { es: 'Todavía no hay discos.', en: 'No albums yet.' },
  juntando: { es: 'Juntando tus discos…', en: 'Gathering your albums…' },
})

/** Uno de los botones de dónde salen los temas. */
export const BotonFuente = ({ puesto, children, onClick }: { puesto: boolean; children: ReactNode; onClick: () => void }) =>
  <button type="button" className={`fuente${puesto ? ' on' : ''}`} aria-pressed={puesto} onClick={onClick}>{children}</button>

/** Una lista con buscador, para elegir uno. */
function ListaBuscar({ cosas, vacia, onElegir }: { cosas: Nombrado[] | null; vacia: string; onElegir: (id: number) => void }) {
  const [q, setQ] = useState('')
  if (!cosas) return <p className="muted small">{T.juntando}</p>
  const { ver, faltan } = buscarNombre(cosas, q)
  return (<>
    {cosas.length > 8 && <input type="search" autoFocus placeholder={T.buscar} aria-label={T.buscar} value={q} onChange={(e) => setQ(e.target.value)} />}
    <div className="fuente-lista">
      {ver.map((c) => <button key={c.id} type="button" onClick={() => onElegir(c.id)}><span className="ellipsis">{c.nombre}{c.sub && <span className="muted"> · {c.sub}</span>}</span><span className="muted num">{num(c.n)}</span></button>)}
      {!ver.length && <p className="muted small">{cosas.length ? T.ninguna : vacia}</p>}
      {faltan > 0 && <p className="muted small">{T.mas(faltan)}</p>}
    </div>
  </>)
}

function ListaDiscos({ lib, onElegir }: { lib: DeDonde; onElegir: (d: DiscoEnLista) => void }) {
  const discos = useDiscos(lib)
  return <ListaBuscar cosas={discos?.map((d) => ({ id: d.id, nombre: d.titulo, sub: d.artista, n: d.n })) ?? null} vacia={T.sinDiscos} onElegir={(id) => onElegir(discos!.find((d) => d.id === id)!)} />
}

/** «De una playlist ▾» y «De un disco ▾»: con uno elegido, el botón dice cuál. */
export function FuentesConLista({ el, lib, playlists, dice }: { el: UsoElegidor; lib: DeDonde; playlists: PlaylistNode[]; dice: { playlist: string; disco: string } }) {
  const { fuente } = el
  const cara = (tipo: 'playlist' | 'disco') => ({ clase: `fuente${fuente.tipo === tipo ? ' on' : ''}`, texto: <><span className="ellipsis">{fuente.tipo === tipo ? fuente.nombre : dice[tipo]}</span><Icon name="down" size={12} /></> })
  const listas = playlists.filter((p) => p.kind !== 'folder')
  return (<>
    <MenuMas tip={dice.playlist} clase="fuente-menu" cara={cara('playlist')}>{(cerrar) =>
      <ListaBuscar cosas={listas.map((p) => ({ id: p.id, nombre: p.name, n: p.count }))} vacia={T.sinPlaylists} onElegir={(id) => { cerrar(); void el.playlist(id, listas.find((p) => p.id === id)!.name) }} />}</MenuMas>
    <MenuMas tip={dice.disco} clase="fuente-menu" cara={cara('disco')}>{(cerrar) => <ListaDiscos lib={lib} onElegir={(d) => { cerrar(); el.disco(d) }} />}</MenuMas>
  </>)
}

/** La tabla de Temas, para elegir. */
export function TablaElegir({ el, columnas, ver, sonando, onPlay, onOcultas, vacio }: { el: UsoElegidor; columnas: ReturnType<typeof useColumns>; ver: VerTabla; sonando: number | null; onPlay: (id: number) => void; onOcultas: () => void; vacio?: ReactNode }) {
  const { vista: { rows, sort, setSort }, elegidos } = el
  return (
    <TrackTable rows={rows} sort={sort} onSort={(key) => setSort((p) => ({ key, dir: p.key === key ? (p.dir === 1 ? -1 : 1) : 1 }))} eligiendo numerar={sort.key === 'order'}
      selected={el.mirado} elegidos={elegidos} dragIds={(id) => (elegidos.ids.has(id) ? elegidos.lista : [id])} onSelect={el.mirar} onElegir={(id, mod) => elegidos.tocar(id, mod.shift)}
      onOpen={onPlay} shown={columnas[0]} ver={ver} onOcultas={onOcultas} sonando={sonando} vacio={vacio} />
  )
}
