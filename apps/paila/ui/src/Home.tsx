// Pantalla de Inicio (D251): seguir escuchando, lo que llegó a la Bandeja, los últimos discos que sumaste, tus playlists y, abajo, un
// renglón con lo que propone Arreglar. Una parte sin nada para mostrar no ocupa lugar. Cómo está la colección vive en Arreglar
// (ComoEsta.tsx); la papelera y los respaldos viejos, en Espacio (EspacioPaila.tsx).
import { useEffect, useState } from 'react'
import { irAlDisco } from './buscarEn'
import type { PlaylistNode, RecentAlbum, ScanStatus } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { Nota } from '@paila/diseno'
import { GRADE_HELP } from './problems'
import type { PageKey } from './nav'
import { Icon } from './icons'
import RecoveryNotice from './RecoveryNotice'
import InicioRecien from './InicioRecien'
import { OfrecerRecorrido } from './Recorrido'
import InicioCera from './InicioCera'
import InicioLlego from './InicioLlego'
import InicioSeguir from './InicioSeguir'
import InicioVacio from './InicioVacio'
import { T } from './Inicio.textos'
import type { PlayRequest } from './playerprefs'
import { Tapa } from './Tapas'

/** Los discos que entran en la ventana más ancha (inicio.css muestra los que caben en un renglón) y las playlists. */
const DISCOS = 10, PLAYLISTS = 4

interface Props {
  stats: LibraryStats; scan: ScanStatus; playlists: PlaylistNode[]
  /** La ruta de la carpeta, si hay una sola: con la carpeta vacía se dice cuál es. */
  carpeta?: string | null
  playingId: number | null
  onGo: (page: PageKey) => void
  /** Seguir por donde iba lo último que sonó. */
  onSeguir: (r: PlayRequest) => void
  /** Que la lista de cambios se ponga al día: el renglón de abajo arma lo que propone Arreglar. */
  onStaged: () => void
  onOpenPlaylist: (id: number) => void; onPlayPlaylist: (id: number) => void; onPlayAlbum: (trackId: number, name: string) => void
}

export default function Home({ stats, carpeta, scan, playlists, playingId, onGo, onSeguir, onStaged, onOpenPlaylist, onPlayPlaylist, onPlayAlbum }: Props) {
  const total = stats.music.total
  const [discos, setDiscos] = useState<RecentAlbum[]>([])
  useEffect(() => { void window.paila.recentAlbums(DISCOS).then(setDiscos, () => setDiscos([])) }, [total])
  const pls = playlists.filter((p) => p.kind !== 'folder' && p.count > 0).sort((a, b) => b.count - a.count).slice(0, PLAYLISTS)

  return (
    <div className="home inicio">
      <RecoveryNotice />
      <InicioRecien />
      {total > 0 && <OfrecerRecorrido />}

      {total === 0 && !scan.running ? <InicioVacio carpeta={carpeta ?? null} onGo={onGo} /> : (
        <div className="ini-arriba">
          <InicioSeguir playingId={playingId} onSeguir={onSeguir} onAbrir={() => onGo('escuchando')} />
          <InicioLlego onGo={onGo} />
        </div>
      )}

      {discos.length > 0 && (<>
        <h2 className="inicio-h"><span className="titulo">{T.llegaron}</span><button type="button" className="link" onClick={() => onGo('discos')}>{T.todosDiscos(stats.discos)}</button></h2>
        <div className="ini-discos">
          {discos.map((dsc) => (
            <div key={dsc.trackId} className="tarjeta">
              <button className="tarjeta-tapa" onClick={() => onPlayAlbum(dsc.trackId, dsc.album)} title={T.escucharX(dsc.album)}>
                <Tapa id={dsc.trackId} name={dsc.artist || dsc.album} disco />
                {dsc.grade && <span className="tarjeta-nota"><Nota grade={dsc.grade} title={GRADE_HELP[dsc.grade as keyof typeof GRADE_HELP]} /></span>}
              </button>
              <button type="button" className="tocable" title={T.verDisco(dsc.album)} onClick={() => irAlDisco(dsc.album, dsc.artist, dsc.trackId)}><b>{dsc.album}</b></button><span className="muted small">{dsc.artist ?? T.varios}{dsc.year ? ` · ${dsc.year}` : ''}</span>
            </div>
          ))}
        </div>
      </>)}

      {pls.length > 0 && (<>
        <h2 className="inicio-h"><span className="titulo">{T.tusPlaylists}</span><button type="button" className="link" onClick={() => onGo('playlists')}>{T.todas}</button></h2>
        <div className="ini-listas">
          {pls.map((p) => (
            <div key={p.id} className="ini-lista">
              <button type="button" className="ini-play" onClick={() => onPlayPlaylist(p.id)} title={T.escucharX(p.name)} aria-label={T.escucharXAria(p.name)}><Icon name="play" size={13} /></button>
              <button type="button" className="ini-nombre" onClick={() => onOpenPlaylist(p.id)} title={T.abrirX(p.name)}><b>{p.name}</b><span className="muted">{T.nTemas(p.count)}</span></button>
            </div>
          ))}
        </div>
      </>)}

      {total > 0 && <InicioCera stats={stats} scan={scan} onGo={onGo} onStaged={onStaged} />}
    </div>
  )
}
