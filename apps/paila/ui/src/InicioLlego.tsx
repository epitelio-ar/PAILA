// «Llegó», arriba del Inicio: lo que espera en la Bandeja, con su misma cuenta (hooks/useBandeja.ts, shared/llegadas.ts). Los renglones
// suman el número. Sin nada esperando no se dibuja.
import { cuentaLlegadas, parteDe } from '@paila/shared/llegadas'
import type { InboxResult } from '@paila/shared/types'
import { Caja } from '@paila/diseno'
import { n } from './format'
import { useBandeja } from './hooks/useBandeja'
import { T } from './Inicio.textos'
import type { PageKey } from './nav'

/** De quién son los nuevos: los primeros artistas, sin repetir. */
export function deQuienes(rs: InboxResult[], cuantos = 3): string {
  const son = [...new Set(rs.filter((r) => parteDe(r) === 'nuevos').map((r) => r.artist?.trim()).filter((x): x is string => !!x))]
  return son.slice(0, cuantos).join(', ') + (son.length > cuantos ? '…' : '')
}

export default function InicioLlego({ onGo }: { onGo: (p: PageKey) => void }) {
  const b = useBandeja(), c = cuentaLlegadas(b.llegaron)
  if (!b.esperan) return null
  const filas: [k: number, que: string, detalle: string][] = [
    [c.nuevos, T.nuevos(c.nuevos), deQuienes(b.llegaron)], [c.mejores, T.mejores(c.mejores), T.mejoresDe],
    [c.mirar, T.comparar(c.mirar), T.compararDe], [b.soltados.length, T.soltados(b.soltados.length), T.soltadosDe],
  ]
  return (
    <Caja className="ini-llego" head={<><span className="titulo">{T.llego} <span className="ini-cuenta">{n(b.esperan)}</span></span><button type="button" className="link push-right" onClick={() => onGo('inbox')}>{T.verBandeja}</button></>}>
      <ul>{filas.filter(([k]) => k > 0).map(([, que, detalle]) => <li key={que}><b>{que}</b> <span className="muted">{detalle}</span></li>)}</ul>
    </Caja>
  )
}
