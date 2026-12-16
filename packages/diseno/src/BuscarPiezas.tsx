// Las piezas de los resultados de la caja de búsqueda (BuscarVista.tsx): la tapa o foto (pedida al
// programa, nunca directo a internet; si no hay, un dibujo propio con las iniciales, y para «tal como lo escribiste» una onda,
// para que lo que no está en ningún catálogo no parezca de segunda), el renglón de un tema como en un reproductor (tapa, título
// en negrita, artista y disco en gris, duración, y al pasar el mouse escuchar 30 segundos, elegir y bajar) y la muestra que suena:
// el reproductor de Deezer (su widget), abajo de los resultados, como piden sus condiciones (13/12/2026, docs/DECISIONES.md).
import { useEffect, useState, type ReactNode } from 'react'
import type { TemaHallado } from '@paila/shared/buscar'
import { textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { Icon } from './Icono'

const T = textos({
  escuchar: { es: 'Escuchar 30 segundos', en: 'Listen to 30 seconds' },
  parar: { es: 'Parar', en: 'Stop' },
  cerrar: { es: 'Cerrar el reproductor', en: 'Close the player' },
  reproductor: { es: 'Muestra de 30 segundos, en el reproductor de Deezer: tocá su botón de play para escucharla', en: '30-second preview, in the Deezer player: press its play button to listen' },
  elegir: { es: 'Elegir (para sumar varios juntos)', en: 'Pick (to add several at once)' },
  sacar: { es: 'Sacar de los elegidos', en: 'Remove from picked' },
})

export const mmss = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '')

/** Un color para cada nombre, siempre el mismo (el dibujo de lo que no tiene imagen). */
function tono(nombre: string): number {
  let h = 0
  for (const c of nombre) h = (h * 31 + c.codePointAt(0)!) % 360
  return h
}
const iniciales = (nombre: string) => nombre.replace(/[^\p{L}\p{N} ]+/gu, ' ').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => [...w][0]!.toUpperCase()).join('')

/** La onda de «tal como lo escribiste»: un dibujo propio, con el mismo peso que una tapa. */
function Onda() {
  const barras = [5, 11, 7, 15, 9, 18, 12, 6, 14, 8, 16, 10, 5]
  return (
    <svg viewBox="0 0 52 24" aria-hidden className="tapa-onda">
      {barras.map((h, i) => <rect key={i} x={i * 4 + 1} y={12 - h / 2} width="2.2" height={h} rx="1.1" />)}
    </svg>
  )
}

export interface TapaProps {
  /** La dirección ya armada para pedirla al programa (`api.imagen(url)`); sin eso, el dibujo. */
  src?: string | null
  /** De quién es: para el color y las iniciales del dibujo. */
  nombre: string
  lado: number
  redonda?: boolean
  /** `onda`: el dibujo de lo escrito a mano (no hay catálogo que dé una tapa). */
  dibujo?: 'iniciales' | 'onda'
  children?: ReactNode
}

/** La tapa de un disco o la foto de un artista; si no hay imagen (o no llega: sin internet), su dibujo. */
export function Tapa({ src, nombre, lado, redonda, dibujo = 'iniciales', children }: TapaProps) {
  const [falla, setFalla] = useState(false)
  useEffect(() => setFalla(false), [src])
  const h = tono(nombre || '?')
  return (
    <span className={`tapa${redonda ? ' redonda' : ''}${dibujo === 'onda' ? ' tapa-escrito' : ''}`} style={{ width: lado, height: lado, fontSize: Math.round(lado * 0.36), ['--tapa-tono' as string]: h }}>
      {src && !falla ? <img src={src} alt="" loading="lazy" draggable={false} onError={() => setFalla(true)} /> : dibujo === 'onda' ? <Onda /> : <span aria-hidden>{iniciales(nombre) || <Icon name="note" size={Math.round(lado * 0.45)} />}</span>}
      {children}
    </span>
  )
}

/**
 * La muestra de 30 segundos: el reproductor de Deezer de un tema (`dir` da su dirección), uno solo abierto a la vez. Tocar el
 * mismo tema otra vez lo cierra. El audio lo pasa el reproductor de Deezer, no PAILA (sus condiciones). `noHay` queda vacío:
 * si Deezer no tiene muestra, lo dice su reproductor.
 */
export function useEscucha(dir: ((id: string) => string) | undefined) {
  const [sonando, setSonando] = useState<string | null>(null)
  const [noHay] = useState<Set<string>>(new Set())
  const parar = () => setSonando(null)
  const tocar = (id: string) => { if (dir) setSonando((s) => (s === id ? null : id)) }
  return { sonando, noHay, tocar, parar, hay: !!dir, url: sonando && dir ? dir(sonando) : null }
}

/** El reproductor de Deezer del tema elegido, abajo de los resultados, con su botón para cerrarlo. */
export function MuestraDeezer({ escucha }: { escucha: Escucha }) {
  if (!escucha.url) return null
  return (
    <div className="bv-muestra" role="region" aria-label={T.reproductor}>
      <div className="row"><span className="muted small">{T.reproductor}</span><Boton size="sm" variant="ghost" onClick={escucha.parar} title={T.cerrar} aria-label={T.cerrar}><Icon name="close" size={14} /></Boton></div>
      {/* sandbox: el reproductor corre aparte, sin acceso a PAILA; sus enlaces se abren en el navegador (electron/main.ts) */}
      <iframe key={escucha.url} src={escucha.url} title={T.reproductor} width="100%" height="152" allow="autoplay; encrypted-media; clipboard-write"
        sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox" style={{ border: 0, borderRadius: 'var(--r-sm)' }} />
    </div>
  )
}
export type Escucha = ReturnType<typeof useEscucha>

export interface FilaTemaProps {
  t: TemaHallado
  /** El número en la lista (una lista elegida); sin número, la tapa. */
  n?: number
  tapa?: string | null
  /** En una lista de un solo artista, el nombre no se repite en cada renglón. */
  sinArtista?: boolean
  marca?: ReactNode
  /** Si el disco se puede abrir: su nombre es un botón que lleva a ese disco. */
  onAlbum?: () => void
  escucha: Escucha
  elegido?: boolean
  onElegir?: () => void
  /** El botón que aparece al pasar el mouse ("Bajar"). */
  bajar?: { etiqueta: string; fn: () => void; apagado?: boolean }
}

/** Un tema como en un reproductor: tapa chica, título en negrita, artista y disco en gris, duración, y la acción al pasar el mouse. */
export function FilaTema({ t, n, tapa, sinArtista, marca, onAlbum, escucha, elegido, onElegir, bajar }: FilaTemaProps) {
  const suena = !!t.id && escucha.sonando === t.id
  const puede = escucha.hay && !!t.id && !!t.escucha && !escucha.noHay.has(t.id)
  const gris = [sinArtista ? null : t.artist, t.album].filter(Boolean).join(' · ')
  return (
    <div className={`tema-fila${elegido ? ' elegido' : ''}${suena ? ' suena' : ''}`}>
      <span className="tema-tapa">
        {n != null && <span className="num muted tema-n">{n}</span>}
        {n == null && <Tapa src={tapa} nombre={t.album || t.artist || t.title} lado={40} />}
        {puede && <button type="button" className="tema-play" title={suena ? T.parar : T.escuchar} aria-label={suena ? T.parar : T.escuchar} onClick={() => escucha.tocar(t.id!)}><Icon name={suena ? 'pause' : 'play'} size={16} /></button>}
      </span>
      <span className="tema-que">
        <b className="dos-renglones">{t.title}</b>
        {gris && <span className="muted small dos-renglones">{onAlbum && t.album ? <>{sinArtista ? '' : `${t.artist} · `}<button type="button" className="link bv-disco-link" title={t.album} onClick={onAlbum}>{t.album}</button></> : gris}</span>}
      </span>
      {marca}
      <span className="tema-acciones">
        {onElegir && <button type="button" className={`tema-mas${elegido ? ' si' : ''}`} title={elegido ? T.sacar : T.elegir} aria-label={elegido ? T.sacar : T.elegir} aria-pressed={!!elegido} onClick={onElegir}><Icon name={elegido ? 'check' : 'plus'} size={15} /></button>}
        {bajar && <Boton size="sm" disabled={bajar.apagado} onClick={bajar.fn}>{bajar.etiqueta}</Boton>}
      </span>
      <span className="num muted tema-dur">{mmss(t.duration)}</span>
    </div>
  )
}
