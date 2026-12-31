// Las piezas de las filas de la Bandeja (Inbox.tsx, BandejaDisco.tsx): el nombre de lo que llegó, su botón de escuchar, la casilla, el formato
// con la nota y el «⋯» de cada tema. Cada caja (`Caja`) es una parte: su título con el número, lo que se hace con todos y sus filas.
import { useEffect, useRef, type ReactNode } from 'react'
import { Boton, Nota } from '@paila/diseno'
import type { InboxItem, InboxResult, Track, TuyoAlLado } from '@paila/shared/types'
import { notaNueva } from '@paila/shared/llegadas'
import { display, formatoYKbps } from '@paila/shared/trackinfo'
import { Icon } from './icons'
import MenuMas from './MenuMas'
import { TemaFicha, abrirFicha } from './ficha'
import type { Escucha, Lado } from './escuchaBandeja'
import { bytes, duration, n } from './format'
import { T } from './Inbox.textos'

/** Lo que se puede hacer con un tema que llegó (lo pone Inbox.tsx). */
export interface Acciones {
  /** Abre la ventana de reemplazar (Replace.tsx): las dos, con su calidad, y recién ahí el cambio. */
  comparar: (fileId: number, path: string) => void
  /** Abre la vista previa de pasar a tu música, con esos y nada más. */
  pasar: (paths: string[]) => void
  ignorar: (path: string) => void
  revisar: (path: string) => void
  carpeta: (path: string) => void
}
type Llegado = InboxResult | InboxItem

/** Cómo se llama lo que llegó: sus tags, el tema que te faltaba o, si no hay, el nombre del archivo. */
export function nombreLlegado(r: Llegado): { artist: string; title: string } {
  const f = 'missing' in r ? r.missing : null
  return display({ rel: r.name, artist: f?.artist ?? r.artist, title: f?.title ?? r.title } as Track)
}
export const formatoDe = (x: { ext: string; kbps: number | null; codec?: string | null }) => formatoYKbps(x as Track)
const base = (rel: string) => rel.split('/').pop() ?? rel
/** El nombre del tema tuyo con el que se emparejó. */
export const nombreTuyo = (m: { rel: string; artist?: string | null; title?: string | null }) => m.title || base(m.rel).replace(/\.[^.]+$/, '')

export function Caja({ titulo, cuantos, nota, accion, children }: { titulo: string; cuantos: number; nota?: ReactNode; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="bj-caja" aria-label={titulo}>
      <header className="bj-cabeza"><h3>{titulo} · {n(cuantos)}</h3>{nota && <span className="muted bj-nota">{nota}</span>}{accion && <span className="bj-accion">{accion}</span>}</header>
      {children}
    </section>
  )
}

/** La casilla de una fila: con teclado también (Tab y espacio). */
export function Tilde({ si, algunos = false, nombre, onTocar }: { si: boolean; algunos?: boolean; nombre: string; onTocar: () => void }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (ref.current) ref.current.indeterminate = algunos }, [algunos])
  return <input ref={ref} type="checkbox" className="elegir" checked={si} aria-label={nombre} onChange={onTocar} />
}

export function Play({ e, path, tuyo, grupo, lado = 'nueva', nombre }: { e: Escucha; path: string; tuyo?: number | null; grupo?: string; lado?: Lado; nombre: string }) {
  const suena = e.suena?.path === path, dice = suena ? T.parar : T.escuchar(nombre)
  return <button type="button" className={`bj-play${suena ? ' on' : ''}`} aria-pressed={suena} title={dice} aria-label={dice} onClick={() => e.tocar({ path, tuyo, grupo }, suena ? e.suena!.lado : lado)}><Icon name={suena ? 'pause' : 'play'} size={15} /></button>
}

/** El globito del nombre: dónde está, cuánto pesa y, si se parece a uno tuyo, por qué lo dice PAILA (los tags, el nombre o el sonido). */
export const globito = (r: Llegado) => [r.path, bytes(r.size), r.match && T.emparejado(r.match.by)].filter(Boolean).join('\n')

/** « · se parece un poco a «X»», « · ya tenés «X»» o « · ya tenés otra versión, dura 6:12», con su ficha a un clic. */
export function AlLado({ x }: { x: TuyoAlLado | null | undefined }) {
  if (!x) return null
  if (x.dura) return <> · <TemaFicha id={x.fileId} title={x.rel}>{T.otraVersion(duration(x.dura))}</TemaFicha></>
  return <> · {x.igual ? T.yaTenes : T.pareceUnPoco} <TemaFicha id={x.fileId} title={x.rel}>«{x.title}»</TemaFicha></>
}

/** «Título · Artista · detalles» en un renglón. */
export function Renglon({ r, mas, sinArtista }: { r: Llegado; mas?: ReactNode; /** Este artista no se repite: ya está arriba, en el disco. */ sinArtista?: string }) {
  const d = nombreLlegado(r), quien = d.artist === sinArtista ? '' : d.artist
  return <span className="bj-nombre ellipsis" title={globito(r)}><b>{d.title}</b><span className="muted">{quien && <> · {quien}</>}{mas}</span></span>
}

/** «Tuyo: FLAC A  Nuevo: FLAC A»: la calidad de las dos, con sus notas. Sin nota de la nueva, solo el formato. */
export function LasDos({ r }: { r: InboxResult }) {
  const m = r.match, nota = notaNueva(r)
  if (!m) return <span className="bj-dato muted">{formatoDe(r)}</span>
  return <span className="bj-dato muted" title={r.why}>{T.tuyo} {formatoDe(m)} <Nota grade={m.grade} /> <span className="bj-hacia">{T.nuevo} {formatoDe(r)} {nota && <Nota grade={nota} />}</span></span>
}

/** Lo que conviene saber antes de elegir: otro master, dura distinto, o que ya tenés otra copia igual de buena. */
export function Avisos({ r }: { r: Llegado }) {
  const check = 'check' in r ? r.check : null
  return (
    <>
      {check?.warnings.map((w, i) => <span key={w} className="pill pill-amber" title={w}>{check.warningKinds?.[i] === 'duracion' ? T.duraPoco : T.otroMaster}</span>)}
      {r.otra && <span className="bj-otra small"> · <TemaFicha id={r.otra.fileId} title={r.otra.rel}>{T.tambien(formatoDe(r.otra))}</TemaFicha> <Nota grade={r.otra.grade} /></span>}
    </>
  )
}

/** El «⋯» de un tema: el porqué de PAILA arriba y, abajo, lo que no está a la vista de la fila. `sin`: lo que la fila ya ofrece. */
export function MenuFila({ r, a, sin = {}, suelto }: { r: Llegado; a: Acciones; sin?: { pasar?: boolean; comparar?: boolean; ocultar?: boolean }; /** Lo que soltaste: no está en la carpeta, así que no se pasa ni se revisa. */ suelto?: boolean }) {
  const m = r.match, porque = 'why' in r ? r.why : r.note, nombre = nombreLlegado(r).title
  return (
    <span className="bj-menu"><MenuMas tip={T.masDe(nombre)}>{(cerrar) => {
      const op = (dice: string, hacer: () => void, tip?: string) => <button type="button" title={tip} onClick={() => { cerrar(); hacer() }}>{dice}</button>
      return (<>
        {porque && <p className="bj-porque muted small">{porque}</p>}
        {m && !sin.comparar && op(T.comparar, () => a.comparar(m.fileId, r.path), T.cambiarlaTip)}
        {!suelto && !sin.pasar && op(T.pasarUno, () => a.pasar([r.path]), T.pasarTip)}
        {m && op(T.verTuyo, () => abrirFicha(m.fileId))}
        {op(T.mostrar, () => a.carpeta(r.path))}
        {!suelto && op(T.probarDeNuevo, () => a.revisar(r.path))}
        {!sin.ocultar && op(T.noMostrar, () => a.ignorar(r.path), T.noMostrarTip)}
      </>)
    }}</MenuMas></span>
  )
}

/** El conmutador para escuchar cada una: no elige con cuál te quedás. */
export function TuyaNueva({ lado, onLado }: { lado: Lado; onLado: (l: Lado) => void }) {
  return (
    <span className="bj-lados" role="group" aria-label={T.cualSuena}>
      {(['tuya', 'nueva'] as const).map((l) => <Boton key={l} size="sm" variant="ghost" selected={lado === l} onClick={() => onLado(l)}>{l === 'tuya' ? T.tuya : T.nueva}</Boton>)}
    </span>
  )
}
