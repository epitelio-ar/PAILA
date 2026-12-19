// Una fila de la tabla de «Para aplicar» (ChangesBar.tsx), con su elección tema por tema (el autor, 16/12: «los que ya tienen tapa
// es mejor que la que me proponen y no puedo aplicar la del resto que sí está buena a los faltantes»). Las tapas se ven las dos, la
// que tiene y la nueva; cualquier cambio de una tanda se puede dejar como está en ese tema solo, sin tocar los demás.
import { useEffect, useState } from 'react'
import type { PendingChange } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { Info } from '@paila/diseno'
import { TemaFicha } from './ficha'
import { Tapa } from './Tapas'

const T = textos({
  vacio: { es: '(vacío)', en: '(empty)' },
  dejar: { es: 'Dejar como está', en: 'Leave as is' },
  dejarTip: { es: 'Saca este cambio de «Para aplicar» solo en este tema: el archivo queda como está y los demás cambios siguen', en: 'Removes this change from «To apply» for this track only: the file stays as it is and the other changes remain' },
  dejarTapa: { es: 'Dejar la que tiene', en: 'Keep its own' },
  dejarTapaTip: { es: 'Este tema se queda con la tapa que ya tiene; a los demás se les pone la nueva', en: 'This track keeps the cover it already has; the others get the new one' },
  tapaActual: { es: 'La tapa que tiene ahora', en: 'The cover it has now' },
  tapaNueva: { es: 'La tapa que se le pondría', en: 'The cover it would get' },
})

/** La tapa nueva de un cambio pendiente, chiquita. */
function TapaNueva({ id }: { id: number }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => { let vivo = true; void window.paila.tapaPendiente(id).then((x) => { if (vivo) setSrc(x) }, () => null); return () => { vivo = false } }, [id])
  return src ? <img className="cambio-tapa" src={src} alt={T.tapaNueva} title={T.tapaNueva} /> : <span className="cambio-tapa" />
}

export function ChangesFila({ p, label, onDejar }: { p: PendingChange; label: string; onDejar: () => void }) {
  const tapa = p.field === 'cover' || p.field === 'folderCover'
  const nombre = p.rel.split(/[\\/]/).pop() ?? p.rel
  return (
    <tr>
      <td>{p.fileId > 0 ? <TemaFicha id={p.fileId} title={p.rel}>{nombre}</TemaFicha> : <span title={p.rel}>{nombre}</span>}</td>
      <td>{label}</td>
      <td className="muted">{tapa && p.fileId > 0 && p.field === 'cover'
        ? <span className="cambio-tapas" title={T.tapaActual}><Tapa id={p.fileId} name={nombre} className="cambio-tapa" />{p.before}</span>
        : p.before || T.vacio}</td>
      <td>{tapa ? <span className="cambio-tapas"><TapaNueva id={p.id} /><b>{p.after}</b></span> : <b>{p.after || T.vacio}</b>}
        {p.nota && <div className="muted small changes-nota">{p.nota}{p.notaTip && <> <Info tip={p.notaTip} /></>}</div>}</td>
      <td><button type="button" className="link small" onClick={onDejar} title={tapa ? T.dejarTapaTip : T.dejarTip}>{tapa ? T.dejarTapa : T.dejar}</button></td>
    </tr>
  )
}
