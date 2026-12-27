// Lo elegido, en el panel de la derecha: la ficha de un tema, o la edición de varios juntos.
import type { EditableField, PendingChange, PlaylistNode, TagAction, Track } from '@paila/shared/types'
import { T } from './App.textos'
import Detail from './Detail'
import { ElegidosSuenan } from './ElegidosSuenan'
import { n } from './format'
import { Icon } from './icons'
import MultiEdit from './MultiEdit'
import { AddToPlaylist } from './Playlists'

interface Props {
  /** El tema elegido, y los varios elegidos (`null`: se están pidiendo). */
  tema: Track | null; varios: Track[] | null; cuantos: number
  playlists: PlaylistNode[]; pending: PendingChange[]
  onCerrar: () => void
  onAddToPlaylist: (id: number, ids: number[]) => void
  onStage: (ids: number[], campo: EditableField, valor: string | null) => void
  onAction: (ids: number[], a: TagAction) => Promise<number>
  onPlay: (id: number) => void; onQueue: (ids: number[], where: 'next' | 'end') => void
  onReplace: (t: Track) => void; onPropuesto: () => void; onGrande: () => void
}

export default function AlCostado({ tema, varios, cuantos, playlists, pending, onCerrar, onAddToPlaylist, onStage, onAction, onPlay, onQueue, onReplace, onPropuesto, onGrande }: Props) {
  const cerrar = <button className="close" onClick={onCerrar} title={T.cerrar}><Icon name="close" size={14} /></button>
  if (cuantos > 1) {
    const ids = varios?.map((t) => t.id) ?? []
    return (
      <aside className="detail">
        {cerrar}
        {!varios ? <div className="center"><div className="spinner" /><p className="muted small">{T.cargando(n(cuantos))}</p></div> : (<>
          <ElegidosSuenan ids={ids} />
          <AddToPlaylist nodes={playlists} onAdd={(id) => onAddToPlaylist(id, ids)} />
          <MultiEdit tracks={varios} pending={pending} onClose={onCerrar} onStage={onStage} onAction={(a: TagAction) => onAction(ids, a)} />
        </>)}
      </aside>
    )
  }
  if (!tema) return null
  return (
    <aside className="detail">
      {cerrar}
      <AddToPlaylist nodes={playlists} onAdd={(id) => onAddToPlaylist(id, [tema.id])} />
      <Detail t={tema} onReplace={() => onReplace(tema)} onPlay={onPlay} onQueue={(where) => onQueue([tema.id], where)} pending={pending.filter((c) => c.fileId === tema.id)} onCoverStaged={onPropuesto} onStage={(f, v) => onStage([tema.id], f, v)} onGrande={onGrande} />
    </aside>
  )
}
