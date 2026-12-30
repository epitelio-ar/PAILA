// «Seguí escuchando», arriba del Inicio: lo que suena, o lo último que sonó en esta PC (seguirDonde.ts) con un botón para seguir por
// donde iba. Nunca suena solo. Sin nada para seguir no se dibuja.
import { useEffect, useState } from 'react'
import type { Track } from '@paila/shared/types'
import { Boton, Icon } from '@paila/diseno'
import { display } from './format'
import { toTrack } from './hooks/useBigTable'
import { T } from './Inicio.textos'
import type { PlayRequest } from './playerprefs'
import { leerQuedo, porDondeSigue } from './seguirDonde'
import { Tapa } from './Tapas'

interface Para { tema: Track; label: string; /** Null: ya está sonando. */ pedido: Omit<PlayRequest, 'at'> | null }

async function mirar(playingId: number | null): Promise<Para | null> {
  const tema = async (id: number) => { const [r] = await window.paila.playerTracks([id]); return r ? toTrack(r) : null }
  if (playingId != null) { const t = await tema(playingId); return t && { tema: t, label: '', pedido: null } }
  const q = leerQuedo()
  if (!q) return null
  // los que se borraron de la base no contestan; los que no están en el disco, PAILA ya sabe que no suenan
  const [hay, no] = await Promise.all([window.paila.playerTracks(q.ids), window.paila.playerNoSuenan()])
  const fuera = new Set(no), estan = new Map(hay.map((r) => { const t = toTrack(r); return [t.id, t] as const }))
  const s = porDondeSigue(q, (id) => estan.has(id) && !fuera.has(id))
  return s && { tema: estan.get(s.id)!, label: q.label, pedido: { kind: 'play', id: s.id, ids: s.ids, label: q.label || undefined, desde: s.segundo, todo: true } }
}

export default function InicioSeguir({ playingId, onSeguir, onAbrir }: { playingId: number | null; onSeguir: (r: PlayRequest) => void; onAbrir: () => void }) {
  const [x, setX] = useState<Para | null>(null)
  useEffect(() => {
    let vivo = true
    void mirar(playingId).then((r) => { if (vivo) setX(r) }, () => { if (vivo) setX(null) })
    return () => { vivo = false }
  }, [playingId])
  if (!x) return null
  const d = display(x.tema), disco = x.tema.album?.trim()
  return (
    <section className="ini-seguir">
      <Tapa id={x.tema.id} name={d.artist || d.title} disco={!!disco} className="ini-tapa" />
      <div className="ini-que">
        <span className="rotulo">{x.pedido ? T.segui : T.suena}</span>
        <h2 className="titulo" title={disco || d.title}>{disco || d.title}</h2>
        <p className="muted" title={`${d.title} · ${d.artist}`}>{disco ? `${d.artist} · ${d.title}` : d.artist}</p>
        {x.pedido
          ? <Boton title={T.seguirTip(x.label)} onClick={() => onSeguir({ ...x.pedido!, at: Date.now() })}><Icon name="play" size={16} /> {T.seguir}</Boton>
          : <Boton variant="ghost" onClick={onAbrir}>{T.abrirEsc}</Boton>}
      </div>
    </section>
  )
}
