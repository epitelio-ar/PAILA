// Pantalla «Escuchando»: lo que suena en grande, encima de la zona central: la tapa, el título con su nota, la onda, Pausa y Siguiente,
// y abajo lo que viene después. Las piezas (onda, volumen, cola) las arma Player.tsx y llegan ya hechas. Sin nada sonando: NadaSuena.tsx.
// Lo que se ve tocable hace algo (01/11): el título abre la ficha; la tapa y el nombre del disco, el disco; el artista, su pantalla.
import { useEffect, useRef, type ReactNode } from 'react'
import type { Track } from '@paila/shared/types'
import { Boton, Icon } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { display, duration } from './format'
import { colorDe, iniciales } from './thumbs'
import { irAlArtista, irAlDisco } from './buscarEn'
import { abrirMenuTema, menuDebajo } from './pedidosTema'

const T = textos({
  escuchando: { es: 'Escuchando', en: 'Now playing' },
  mas: { es: 'Más: la ficha, la cola, una playlist, la carpeta…', en: 'More: details, the queue, a playlist, the folder…' },
  verFicha: { es: 'Ver la ficha de este tema', en: 'See this track’s details' },
  delArtista: { es: (a: string) => `Ver los discos y los temas de ${a}`, en: (a: string) => `See ${a}’s albums and tracks` },
  delDisco: { es: (a: string) => `Abrir «${a}»`, en: (a: string) => `Open “${a}”` },
  pausa: { es: 'Pausa', en: 'Pause' },
  seguir: { es: 'Escuchar', en: 'Play' },
  pausaTip: { es: 'Barra espaciadora', en: 'Space' },
  siguiente: { es: 'Siguiente', en: 'Next' },
  siguienteTip: { es: 'Ctrl + →', en: 'Ctrl + →' },
})

interface Props {
  track: Track | null; cover: string | null; time: number; total: number; suena: boolean
  calidad: ReactNode; pulso: ReactNode; onda: ReactNode; volumen: ReactNode; cola: ReactNode
  /** Anterior, aleatorio y repetir: los mismos botones de la barra de abajo. */ otros: ReactNode
  onPausa: () => void; onSiguiente: () => void; onOpenTrack?: (id: number) => void
}

export default function Escuchando({ track, cover, time, total, suena, calidad, pulso, onda, volumen, cola, otros, onPausa, onSiguiente, onOpenTrack }: Props) {
  const d = track && display(track), zona = useRef<HTMLElement>(null)
  // al darle play desde «Nada sonando» o a uno de «Después», el botón apretado ya no está: el Tab sigue desde acá y no desde el principio
  useEffect(() => { if (document.activeElement === document.body) zona.current?.focus({ preventScroll: true }) }, [track?.id])
  if (!d || !track) return <section className="escuchando" ref={zona} tabIndex={-1} aria-label={T.escuchando} /> // los datos del tema están en camino
  const ficha = () => onOpenTrack?.(track.id)
  const disco = track.album ? () => irAlDisco(track.album!, track.albumArtist, track.id) : null
  const quien = d.artist || d.title
  return (
    <section className="escuchando" ref={zona} tabIndex={-1} aria-label={T.escuchando}>
      <div className="esc">
        <button type="button" className="esc-tapa" onClick={disco ?? ficha} title={disco ? T.delDisco(track.album!) : T.verFicha} aria-label={disco ? T.delDisco(track.album!) : T.verFicha}
          style={{ background: cover ? `center / cover url(${cover})` : colorDe(quien) }}>{cover ? null : iniciales(quien)}</button>
        <div className="esc-lado" onContextMenu={(e) => { if ((e.target as Element).closest('.pq, input')) return; e.preventDefault(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids: [track.id], desde: 'pantalla' }) }}>
          {disco && <button type="button" className="link esc-disco" title={T.delDisco(track.album!)} onClick={disco}>{track.album}</button>}
          <div className="esc-nombre">
            {/* los títulos largos van más chicos: en letra gigante tapaban media pantalla */}
            <h2 className={d.title.length > 60 ? 'muy-largo' : d.title.length > 28 ? 'largo' : undefined}><button type="button" className="tocable" title={`${d.title}\n${T.verFicha}`} onClick={ficha}>{d.title}</button></h2>
            {calidad}
          </div>
          <div className="esc-artista">{d.artist && <button type="button" className="tocable" title={T.delArtista(d.artist)} onClick={() => irAlArtista(d.artist)}>{d.artist}</button>}{pulso}</div>
          <div className="esc-onda">
            {onda}
            <div className="esc-tiempos num"><span>{duration(time) || '0:00'}</span><span>{duration(total) || '0:00'}</span></div>
          </div>
          <div className="esc-ctl">
            <Boton size="lg" className="esc-pausa" onClick={onPausa} title={T.pausaTip}><Icon name={suena ? 'pause' : 'play'} size={16} /> {suena ? T.pausa : T.seguir}</Boton>
            <Boton size="lg" variant="ghost" onClick={onSiguiente} title={T.siguienteTip}><Icon name="next" size={16} /> {T.siguiente}</Boton>
            <span className="esc-otros">{otros}</span>
            <span className="player-vol">{volumen}</span>
            <button type="button" className="pd-menu" onClick={(e) => menuDebajo(e.currentTarget, [track.id], 'pantalla')} title={T.mas} aria-label={T.mas}>⋯</button>
          </div>
          {cola}
        </div>
      </div>
    </section>
  )
}
