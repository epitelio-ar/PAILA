// La puerta «Tengo temas repetidos»: una carta por tema, con su tapa, y abajo cada copia con lo que la distingue, para escucharlas y quedarse
// con una o dejar todas. Es la forma de «¿Es el mismo tema?» de la Bandeja y usa sus piezas; las cartas son las de Ordenar (core/revision.ts).
// Elegir no mueve nada: las otras quedan listas arriba y las manda a la papelera el botón de la puerta (ArreglarPuerta.tsx).
import { useRef, useState } from 'react'
import type { CartaRevision, EleccionRevision, Track } from '@paila/shared/types'
import { Boton, Info, Nota } from '@paila/diseno'
import { cartaDe, razonDe, type Copia } from './arreglarCopias'
import { RAZON, T } from './ArreglarRepetidos.textos'
import { Play } from './BandejaFilas'
import { useEscucha, type Escucha } from './escuchaBandeja'
import { TemaFicha } from './ficha'
import { duration } from './format'
import { Tapa } from './Tapas'

export type CartaPar = Extract<CartaRevision, { tipo: 'par' }>
type Decidir = (clave: string, e: EleccionRevision) => Promise<void>

const señas = (c: Copia) => [c.otroNombre && T.seLlama(c.otroNombre), c.disco && T.delDisco(c.disco), c.enRecibidos && T.enRecibidos, c.ademas && ('carpeta' in c.ademas ? T.enCarpeta(c.ademas.carpeta) : T.archivo(c.ademas.archivo)), c.masLarga > 0 && T.masLarga(c.masLarga)].filter(Boolean).join(' · ')

function Carta({ c, temas, e, onDecidir }: { c: CartaPar; temas: ReadonlyMap<number, Track>; e: Escucha; onDecidir: Decidir }) {
  const [yendo, setYendo] = useState(false), ya = useRef(false) // doble clic: una sola respuesta
  const { titulo, artista, tapa, copias } = cartaDe(c.items, temas, c.keep), razon = razonDe(c.porQue)
  const decir = (x: EleccionRevision) => { if (ya.current) return; ya.current = true; setYendo(true); void onDecidir(c.clave, x).finally(() => { ya.current = false; setYendo(false) }) }
  return (
    <section className="bj-caja rep-carta" aria-label={[titulo, artista].filter(Boolean).join(', ')} aria-busy={yendo}>
      <header className="bj-cabeza">
        <Tapa id={tapa} name={artista || titulo} className="arr-tapa" disco />
        <div className="rep-que"><h3 className="ellipsis" title={titulo}>{titulo}</h3><span className="muted ellipsis">{artista}</span></div>
        <span className="muted rep-razon">{razon ? RAZON[razon] : `${c.porQue}.`} <Info tip={T.porque(c.porQue)} /></span>
        <Boton size="sm" variant="ghost" disabled={yendo} title={T.dejarTip} onClick={() => decir('distintos')}>{T.dejar}</Boton>
      </header>
      {copias.map((x) => (
        <div key={x.id} className="bj-fila">
          <Play e={e} path={`copia:${x.id}`} tuyo={x.id} grupo={c.clave} lado="tuya" nombre={`${titulo}, ${x.formato}`} />
          <span className="bj-dos"><b><TemaFicha id={x.id} title={x.rel}>{x.formato}{x.canales && ` ${T[x.canales]}`}{x.suena && `, ${x.suena === 'mejor' ? T.mejor : T.peor}`}</TemaFicha></b><span className="muted small ellipsis" title={x.rel}>{señas(x)}</span></span>
          <span className="bj-dato muted">{x.duration ? duration(x.duration) : ''} {x.grade && <Nota grade={x.grade} />} <Info tip={[x.rel, x.kbps && `${x.kbps} kbps`].filter(Boolean).join(' · ')} /></span>
          <Boton size="sm" variant="ghost" disabled={yendo} title={[T.quedarmeTip(copias.length), !x.disco && copias.some((o) => o.disco) && T.heredaTip].filter(Boolean).join(' ')} onClick={() => decir({ quedaId: x.id })}>{T.quedarme}</Boton>
        </div>
      ))}
    </section>
  )
}

/** `cuantas`: las que hay de verdad (en `cartas` vienen las primeras). */
export default function Repetidos({ cartas, cuantas, temas, onDecidir }: { cartas: CartaPar[]; cuantas: number; temas: ReadonlyMap<number, Track>; onDecidir: Decidir }) {
  const e = useEscucha()
  return (
    <div className="bandeja rep-cartas">
      <h3 className="rotulo">{T.elegir(cuantas)}</h3>
      {cartas.map((c) => <Carta key={c.clave} c={c} temas={temas} e={e} onDecidir={onDecidir} />)}
      {cuantas > cartas.length && <p className="muted small">{T.mas(cuantas - cartas.length)}</p>}
      {e.audio}
    </div>
  )
}
