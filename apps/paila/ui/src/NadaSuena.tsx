// «Escuchando» cuando no suena nada: en vez de una pantalla vacía, algo tuyo para escuchar con su play. Primero la última playlist que
// usaste (o el último disco que llegó); abajo, unas pocas más. Sin playlists ni discos, la lista de temas que se estaba viendo.
import { useEffect, useState, type ReactNode } from 'react'
import type { PlaylistNode, RecentAlbum } from '@paila/shared/types'
import { Boton, Icon } from '@paila/diseno'
import { cant, textos } from '@paila/shared/idioma'
import CabeceraLista from './CabeceraLista'
import { SinMusica } from './escanear'
import { listasPrimero } from './MenuTema'
import { Mosaico, Tapa } from './Tapas'

const T = textos({
  titulo: { es: 'Escuchando', en: 'Now playing' },
  nada: { es: 'Nada sonando', en: 'Nothing playing' },
  playlist: { es: 'Playlist', en: 'Playlist' },
  disco: { es: 'Disco', en: 'Album' },
  tuMusica: { es: 'Tu música', en: 'Your music' },
  escuchar: { es: 'Escuchar', en: 'Play' },
  escucharX: { es: (x: string) => `Escuchar «${x}»`, en: (x: string) => `Play “${x}”` },
  oEsto: { es: 'O esto', en: 'Or this' },
  temas: { es: (k: number) => cant(k, 'tema', 'temas'), en: (k: number) => cant(k, 'track', 'tracks') },
  varios: { es: 'Varios artistas', en: 'Various artists' },
})

interface Opcion { clave: string; que: string; nombre: string; sub: string; tapa: ReactNode; poner: () => void }

/** Qué se ofrece y en qué orden: una playlist y un disco, y así, para que no sean todas de lo mismo. */
export function intercalar<X>(a: X[], b: X[], max: number): X[] {
  const out: X[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) { if (a[i] !== undefined) out.push(a[i]); if (b[i] !== undefined) out.push(b[i]) }
  return out.slice(0, max)
}

export default function NadaSuena({ playlists, primero, sinMusica, temas, onPlaylist, onDisco, onTemas }: {
  playlists: PlaylistNode[]; /** Las fijadas y las que se usaron, en orden. */ primero: number[]; sinMusica: boolean
  /** La lista de temas que se estaba viendo. */ temas: { cuantos: number; nombre: string }
  onPlaylist: (id: number) => void; onDisco: (temaId: number, nombre: string) => void; onTemas: () => void
}) {
  const [discos, setDiscos] = useState<RecentAlbum[] | null>(null)
  useEffect(() => { void window.paila.recentAlbums(6).then(setDiscos, () => setDiscos([])) }, [])
  const listas = listasPrimero(playlists.filter((p) => p.count > 0), primero).map((p): Opcion => ({
    clave: `p${p.id}`, que: T.playlist, nombre: p.name, sub: T.temas(p.count), tapa: <Mosaico node={p} />, poner: () => onPlaylist(p.id),
  }))
  const albumes = (discos ?? []).map((d): Opcion => ({
    clave: `d${d.trackId}`, que: T.disco, nombre: d.album, sub: d.artist ?? T.varios, tapa: <Tapa id={d.trackId} name={d.album} disco />, poner: () => onDisco(d.trackId, d.album),
  }))
  const [una, ...otras] = intercalar(listas, albumes, 7)
  const ofrece: Opcion | undefined = una ?? (temas.cuantos ? { clave: 't', que: T.tuMusica, nombre: temas.nombre, sub: T.temas(temas.cuantos), tapa: <Icon name="note" size={48} />, poner: onTemas } : undefined)
  return (
    <div className="page pagina-nada">
      <CabeceraLista titulo={T.titulo} sub={T.nada} />
      {sinMusica ? <SinMusica /> : discos && ofrece && (<>
        <div className="nada-una">
          <div className="nada-tapa" key={ofrece.clave}>{ofrece.tapa}</div>
          <div className="nada-datos">
            <span className="rotulo">{ofrece.que}</span>
            <h3>{ofrece.nombre}</h3>
            <span className="muted">{ofrece.sub}</span>
            <Boton size="lg" onClick={ofrece.poner}><Icon name="play" size={16} /> {T.escuchar}</Boton>
          </div>
        </div>
        {otras.length > 0 && (<>
          <h4 className="rotulo">{T.oEsto}</h4>
          <div className="nada-otras">
            {otras.map((o) => (
              <button key={o.clave} type="button" className="caja-disco" title={T.escucharX(o.nombre)} onClick={o.poner}>
                <span className="caja-disco-tapa">{o.tapa}<span className="nada-play"><Icon name="play" size={16} /></span></span>
                <b className="dos-renglones">{o.nombre}</b><small>{o.sub}</small>
              </button>
            ))}
          </div>
        </>)}
      </>)}
    </div>
  )
}
