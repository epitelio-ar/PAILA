// Lo que viene después: «seguir con…», lo que pediste que suene enseguida y lo que sigue de la lista. Va en Escuchando (`inline`) y en
// la ventanita del botón de la cola, que además dice qué suena.
// Cada tema tiene su menú (clic derecho o «⋯»: MenuTema.tsx); los de «En la cola» se suben, se bajan o se sacan, y se pueden
// soltar temas arrastrados desde la tabla (al final de la cola).
import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './icons'
import type { Track } from '@paila/shared/types'
import { quedan, upcoming, type PlayQ } from '@paila/shared/playqueue'
import { useFocoCola } from './focoCola'
import { Info, Pestanas } from '@paila/diseno'
import { display, duration } from './format'
import { n } from './format'
import { conTeclado } from './conTeclado'
import type { Follow } from './Player'
import { textos } from '@paila/shared/idioma'
import { DRAG_TYPE } from './Playlists'
import { abrirMenuTema, menuDebajo } from './pedidosTema'

const T = textos({
  helpVista: { es: 'Cuando termina un tema sigue el que viene en la lista que estabas viendo al darle play: tu búsqueda, una colección o una playlist.', en: 'When a track ends, the next one in the list you were viewing when you hit play comes on: your search, a collection or a playlist.' },
  helpAlbum: { es: 'Sigue con los demás temas del mismo disco, en orden.', en: 'It continues with the other tracks of the same album, in album order.' },
  helpTema: { es: 'Suena este tema y se detiene; solo sigue lo que pongas en la cola.', en: 'This track plays and then stops; only what you add to the queue comes next.' },
  cargando: { es: 'Cargando…', en: 'Loading…' },
  sacar: { es: 'Sacar de la cola', en: 'Remove from queue' },
  subir: { es: 'Que suene antes', en: 'Play earlier' },
  bajar: { es: 'Que suene después', en: 'Play later' },
  mas: { es: 'Qué hacer con este tema', en: 'What to do with this track' },
  soltar: { es: 'Soltá acá los temas para sumarlos al final de la cola', en: 'Drop tracks here to add them to the end of the queue' },
  laCola: { es: 'La cola', en: 'The queue' },
  cerrar: { es: 'Cerrar', en: 'Close' },
  seguirCon: { es: 'Seguir con', en: 'Play next from' },
  seguirTip: { es: 'Qué suena cuando termina el tema. Lo que pongas en la cola suena primero.', en: 'What plays when the track ends. Whatever you put in the queue plays first.' },
  laLista: { es: 'La lista', en: 'The list' },
  elAlbum: { es: 'El disco', en: 'The album' },
  soloEste: { es: 'Solo este tema', en: 'Just this track' },
  suenaAhora: { es: 'Suena ahora', en: 'Playing now' },
  enLaCola: { es: 'En la cola', en: 'In the queue' },
  vaciar: { es: 'Vaciar', en: 'Clear' },
  despues: { es: 'Después', en: 'Up next' },
  sumar: { es: 'Para sumar temas a la cola: el ⋯ o el clic derecho de cada uno, o arrastrarlos hasta acá. Con el teclado, en un tema elegido de la tabla: la tecla E lo pone al final; Mayús + E, a continuación.', en: 'To add tracks to the queue: each track’s ⋯ or right-click, or drag them here. With the keyboard, on a track selected in the table: the E key adds it to the end; Shift + E, next.' },
  saltear: { es: 'Que no suene', en: 'Skip it' },
  tocar: { es: 'Tocá para que suene ya', en: 'Click to play it now' },
  verFicha: { es: 'Ver la ficha de este tema', en: 'See this track’s details' },
  sigue: { es: (l: string) => (l ? `Sigue ${l}` : 'Sigue la lista'), en: (l: string) => (l ? `Then ${l}` : 'Then the list') },
  elDisco: { es: 'el disco', en: 'the album' },
  azar: { es: 'aleatorio', en: 'shuffle' },
  aleatorio: { es: 'El que sigue se elige al azar entre los que todavía no sonaron.', en: "The next one is picked at random from those that haven't played yet." },
  vuelve: { es: 'Al terminar vuelve al principio de la lista.', en: 'When it ends, it goes back to the start of the list.' },
  noHay: { es: 'No hay más temas en la lista.', en: 'There are no more tracks in the list.' },
})
const FOLLOW_HELP = { get vista() { return T.helpVista }, get album() { return T.helpAlbum }, get tema() { return T.helpTema } }

/** ¿Se está arrastrando un tema? (el botón de la cola se marca como lugar donde soltarlo) */
export function useArrastrandoTemas() {
  const [si, setSi] = useState(false)
  useEffect(() => {
    const empieza = (e: DragEvent) => { if (e.dataTransfer?.types.includes(DRAG_TYPE)) setSi(true) }
    const termina = () => setSi(false)
    window.addEventListener('dragstart', empieza); window.addEventListener('dragend', termina); window.addEventListener('drop', termina)
    return () => { window.removeEventListener('dragstart', empieza); window.removeEventListener('dragend', termina); window.removeEventListener('drop', termina) }
  }, [])
  return si
}

/** La cola y la salida se dibujan en la columna de los avisos (`#lugar-paneles`, App.tsx), abajo de todo: los cartelitos quedan arriba. */
export function useLugarDePaneles() {
  const [lugar, setLugar] = useState<HTMLElement | null>(null)
  useEffect(() => setLugar(document.getElementById('lugar-paneles')), [])
  return (x: ReactNode) => (lugar ? createPortal(x, lugar) : x)
}

/** Arrastrar temas desde la tabla y soltarlos: al final de la cola (en el botón de la cola o en el panel). */
export const soltarEnCola = (alSoltar: (ids: number[]) => void) => ({
  onDragOver: (e: React.DragEvent) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' } },
  onDrop: (e: React.DragEvent) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE)
    if (!raw) return
    e.preventDefault()
    try { const ids = (JSON.parse(raw) as unknown[]).filter((x): x is number => typeof x === 'number'); if (ids.length) alSoltar(ids) } catch { /* no eran temas */ }
  },
})

function Row({ t, id, onClick, onRemove, quitar = T.sacar, onUp, onDown, hint }: { t?: Track; id: number; onClick?: () => void; onRemove?: () => void; /** Qué dice la ×. */ quitar?: string
  /** Subir y bajar (solo en «En la cola»): null = el botón está pero apagado (el primero no sube). */ onUp?: (() => void) | null; onDown?: (() => void) | null; hint?: string }) {
  const d = t && display(t)
  return (
    <div className={`pq-row ${onClick ? 'click' : ''}`} onClick={onClick} {...(onClick ? conTeclado(onClick) : {})} title={hint}
      onContextMenu={(e) => { e.preventDefault(); abrirMenuTema({ x: e.clientX, y: e.clientY, ids: [id], desde: 'cola', de: e.currentTarget }) }}>
      {hint === T.tocar && <span className="pq-play" aria-hidden="true"><Icon name="play" size={12} /></span>}
      <span className="pq-name">{d ? <><b>{d.title}</b><small>{d.artist}</small></> : <span className="muted">{T.cargando}</span>}</span>
      {onUp !== undefined && <button data-b="subir" className="pq-btn pq-mover" disabled={!onUp} onClick={(e) => { e.stopPropagation(); onUp?.() }} title={T.subir} aria-label={T.subir}><Icon name="up" size={13} /></button>}
      {onDown !== undefined && <button data-b="bajar" className="pq-btn pq-mover" disabled={!onDown} onClick={(e) => { e.stopPropagation(); onDown?.() }} title={T.bajar} aria-label={T.bajar}><Icon name="down" size={13} /></button>}
      <button className="pq-btn pq-mas" onClick={(e) => { e.stopPropagation(); menuDebajo(e.currentTarget, [id], 'cola') }} title={T.mas} aria-label={T.mas}>⋯</button>
      <span className="muted num pq-dura">{t ? duration(t.duration) : ''}</span>
      {onRemove && <button data-b="sacar" className="pq-btn" onClick={(e) => { e.stopPropagation(); onRemove() }} title={quitar} aria-label={quitar}><Icon name="close" size={14} /></button>}
    </div>
  )
}

export default function PlayerQueue({ q, info, follow, label, onFollow, onJump, onRemove, onSkip, onMove, onDrop, onClear, onClose, onOpenTrack, inline }: {
  /** Tocar lo que suena abre su ficha (la persona 2, 01/11: lo tocó 10 veces y no pasaba nada). */
  onOpenTrack?: (id: number) => void
  /** Dentro de la pantalla Escuchando (sin ventanita ni botón de cerrar). */
  inline?: boolean
  q: PlayQ; info: Map<number, Track>; follow: Follow; label: string
  onFollow: (f: Follow) => void; onJump: (id: number) => void; onRemove: (index: number) => void; onClear: () => void; onClose: () => void
  /** Sacar un tema de lo que sigue de la lista (la playlist no se toca). */ onSkip: (id: number) => void
  /** Subir o bajar un tema de «En la cola». */ onMove: (from: number, to: number) => void
  /** Temas soltados desde la tabla: al final de la cola. */ onDrop: (ids: number[]) => void
}) {
  const next = upcoming(q, 20), cola = q.upNext.length
  const left = quedan(q).length
  const sigue = T.sigue(follow === 'album' ? T.elDisco : follow === 'vista' ? label : ''), cuantos = left > 0 && <span className="muted num">{n(left)}</span>
  const { caja, y } = useFocoCola()
  const nada = q.shuffle ? T.aleatorio : next.length ? null : q.repeat === 'all' ? T.vuelve : T.noHay
  return (
    <div className={inline ? 'pq pq-inline' : 'player-pop pq'} role={inline ? undefined : 'dialog'} aria-label={T.laCola} {...soltarEnCola(onDrop)}>
      {!inline && <button className="close" onClick={onClose} title={T.cerrar}><Icon name="close" size={14} /></button>}
      {!inline && q.current != null && (<>
        <h4>{T.suenaAhora}</h4>
        <Row id={q.current} t={info.get(q.current)} onClick={onOpenTrack && (() => onOpenTrack(q.current!))} hint={T.verFicha} />
      </>)}

      <div className="pq-seguir"><h4>{T.seguirCon} <Info tip={T.seguirTip} /></h4>
        <Pestanas label={T.seguirCon} value={follow} onChange={onFollow} items={[{ key: 'vista', label: T.laLista, title: FOLLOW_HELP.vista }, { key: 'album', label: T.elAlbum, title: FOLLOW_HELP.album }, { key: 'tema', label: T.soloEste, title: FOLLOW_HELP.tema }]} />
      </div>

      <h4>{T.despues}{q.shuffle && <> · {T.azar}</>} <Info tip={T.sumar} /></h4>
      <div className="pq-caja" ref={caja} tabIndex={-1}>
        {cola > 0 && <div className="pq-parte"><span>{T.enLaCola}</span> <span className="muted num">{n(cola)}</span><button type="button" className="link" onClick={onClear}>{T.vaciar}</button></div>}
        {q.upNext.map((id, i) => <Row key={`${id}-${i}`} id={id} t={info.get(id)} onClick={() => onJump(id)} onRemove={y(i, 'sacar', () => onRemove(i))} hint={T.tocar}
          onUp={i > 0 ? y(i - 1, 'subir', () => onMove(i, i - 1)) : null} onDown={i < cola - 1 ? y(i + 1, 'bajar', () => onMove(i, i + 1)) : null} />)}
        {(next.length > 0 || cola > 0) && <div className="pq-parte"><span>{sigue}</span> {cuantos}</div>}
        {nada ? <p className="muted small">{nada}</p> : next.map((id, i) => <Row key={id} id={id} t={info.get(id)} onClick={() => onJump(id)} onRemove={y(cola + i, 'sacar', () => onSkip(id))} quitar={T.saltear} hint={T.tocar} />)}
      </div>
    </div>
  )
}
