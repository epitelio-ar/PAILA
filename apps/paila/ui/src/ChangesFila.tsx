// Una fila de la ventana de Aplicar (AplicarAntes.tsx): qué tema, qué cambia, cómo está y cómo queda, con su elección tema por tema
// (el autor, 16/12: «los que ya tienen tapa es mejor que la que me proponen y no puedo aplicar la del resto que sí está buena a los
// faltantes»). Las tapas se ven las dos, la que tiene y la nueva; cualquier cambio se puede dejar como está en ese tema solo.
import { useEffect, useState } from 'react'
import type { PendingChange } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { Info } from '@paila/diseno'
import { TemaFicha } from './ficha'
import { Tapa } from './Tapas'

const T = textos({
  vacio: { es: '(vacío)', en: '(empty)' },
  raiz: { es: '(sin carpeta)', en: '(no folder)' },
  queda: { es: 'queda', en: 'becomes' },
  dejar: { es: 'Dejar como está', en: 'Leave as is' },
  dejarTip: { es: 'Saca este cambio de la lista solo en este tema: el archivo queda como está y los demás cambios siguen', en: 'Takes this change off the list for this track only: the file stays as it is and the other changes remain' },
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

const partir = (rel: string) => { const p = rel.split(/[\\/]/), nombre = p.pop() ?? rel; return { nombre, carpeta: p.join('/') } }

export function ChangesFila({ p, label, onDejar }: { p: PendingChange; label: string; onDejar: () => void }) {
  const tapa = p.field === 'cover' || p.field === 'folderCover', { nombre, carpeta } = partir(p.rel)
  // lo que va a la papelera no tiene un antes: se dice dónde está y qué le pasa. Lo que se mueve, de qué carpeta a cuál (el nombre, solo
  // si cambia también)
  const va = p.field === 'papelera' || p.field === 'limpieza' || p.field === 'comprimido'
  const destino = p.field === 'mover' ? partir(p.after ?? '') : null
  const antes = va ? carpeta || T.raiz : destino ? carpeta || T.raiz : p.before || T.vacio
  const despues = destino ? (destino.nombre === nombre ? destino.carpeta || T.raiz : p.after) : p.after || T.vacio
  return (
    <li className="cambio">
      <div className="cambio-que">{p.fileId > 0 ? <TemaFicha id={p.fileId} title={p.rel}>{nombre}</TemaFicha> : <span title={p.rel}>{nombre}</span>} <span className="muted">{label}</span></div>
      <div className="cambio-dif">
        <span className="cambio-antes" title={va || destino ? p.rel : undefined}>{tapa && p.fileId > 0 && p.field === 'cover'
          ? <span className="cambio-tapas" title={T.tapaActual}><Tapa id={p.fileId} name={nombre} className="cambio-tapa" adentro />{p.before}</span> : antes}</span>
        <span className="cambio-flecha" role="img" aria-label={T.queda}>→</span>
        <span className="cambio-despues" title={destino ? p.after ?? undefined : undefined}>{tapa ? <span className="cambio-tapas"><TapaNueva id={p.id} />{p.after}</span> : despues}
          {p.nota && <span className="muted small changes-nota">{p.nota}{p.notaTip && <> <Info tip={p.notaTip} /></>}</span>}</span>
      </div>
      <button type="button" className="link small cambio-dejar" onClick={onDejar} title={tapa ? T.dejarTapaTip : T.dejarTip}>{tapa ? T.dejarTapa : T.dejar}</button>
    </li>
  )
}
