// Un tema «para mirar a mano» de la pestaña Nombres (Tidy.tsx): la propuesta de cada campo, por qué es dudosa y sus botones.
import { useState } from 'react'
import type { TidyReview } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { Icon } from './icons'
import { T } from './Tidy.textos'
import { TemaFicha } from './ficha'

export const FIELD: Record<string, string> = { filename: T.fNombre, extension: T.fExtension, title: T.fTitulo, artist: T.fArtista, albumArtist: T.fArtistaAlbum, album: T.fAlbum, track: T.fNum, year: T.fAnio, genre: T.fGenero, bpm: T.fBpm, key: T.fTono }
export const fileOf = (rel: string) => rel.split('/').pop() ?? rel

/**
 * Un tema "para mirar a mano": la propuesta más probable de cada campo, por qué es dudosa, y tres botones:
 * aceptarla (va a Cambios pendientes), editarla antes de aceptar, o dejar el tema como está (no vuelve a aparecer).
 */
export function HandItem({ items, busy, onAccept, onKeep }: {
  items: TidyReview[]; busy: boolean
  onAccept: (v: { id: number; field: 'filename' | TidyReview['field']; value: string }[]) => void
  onKeep: (xs: TidyReview[]) => void
}) {
  const [edit, setEdit] = useState(false)
  const [vals, setVals] = useState<Record<string, string>>(() => Object.fromEntries(items.map((x) => [x.field, x.to])))
  const first = items[0]
  // un nombre de archivo que chocaría con otro no se puede aceptar: es un duplicado
  const blocked = items.some((x) => x.field === 'filename' && x.blocked)
  const whys = [...new Set(items.map((x) => x.why))]
  const accept = () => onAccept(items.filter((x) => x.field !== 'extension').map((x) => ({ id: x.id, field: x.field, value: (vals[x.field] ?? x.to).trim() })).filter((x) => x.value))
  return (
    <div className="tidy-hand">
      <div className="tidy-hand-file" title={first.rel}><TemaFicha id={first.id}>{fileOf(first.rel)}</TemaFicha> <span className="muted small">· {first.rel.includes('/') ? first.rel.slice(0, first.rel.lastIndexOf('/')) : T.raiz}</span></div>
      <div className="tidy-hand-fields">
        {items.map((x) => (
          <div key={x.field} className="tidy-hand-field">
            <span className="muted small">{FIELD[x.field] ?? x.field}</span>
            <span className="small muted tidy-hand-now">{x.from ?? T.vacio}</span>
            <span className="small">→</span>
            {edit
              ? <input className="small" value={vals[x.field] ?? ''} onChange={(e) => setVals({ ...vals, [x.field]: e.target.value })} />
              : <b className="small">{x.to}</b>}
          </div>
        ))}
      </div>
      <div className="small doubt"><Icon name="alert" size={13} className="ic-inline" /> {whys.join(' · ')}</div>
      <div className="tidy-hand-actions">
        {blocked
          ? <span className="muted small">{T.bloqueado}</span>
          : <>
            <Boton size="sm" disabled={busy} onClick={accept}>{edit ? T.aceptarAsi : T.aceptar}</Boton>
            <Boton variant="ghost" size="sm" disabled={busy} onClick={() => setEdit((e) => !e)}>{edit ? T.cancelar : T.editar}</Boton>
          </>}
        <Boton variant="ghost" size="sm" disabled={busy} onClick={() => onKeep(items)} title={T.dejarTip}>{T.dejar}</Boton>
      </div>
    </div>
  )
}
