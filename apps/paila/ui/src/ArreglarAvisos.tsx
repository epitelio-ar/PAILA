// Lo que hay que saber antes de aplicar en Arreglar, en sus puertas y en «Arreglar todo junto»: las listas .m3u de la persona que dejan de
// encontrar temas, los discos que esperan enteros (con el enlace adonde se decide) y la copia que queda sin tomar ningún disco. Solo avisan.
// Tests: tests/arreglar-avisos.test.tsx.
import { useEffect, useMemo, useState } from 'react'
import type { FilaParte, ParteConCambios } from '@paila/shared/arreglar-partes'
import { listasQueSeRompen, type CambioDeLugar, type ListaDeMusica } from '@paila/shared/listas-rotas'
import type { DiscoEnEspera, RevisionOrdenar } from '@paila/shared/types'
import { Aviso, Info, Rico } from '@paila/diseno'
import { T } from './ArreglarAvisos.textos'
import { preguntasDe, temasDe } from './arreglarEspera'
import { TemaFicha } from './ficha'
import { PUERTA } from './marco'
import type { PageKey } from './nav'
import { Fila } from './OrdenarGrupos'

const DE_LUGAR = new Set(['papelera', 'mover', 'filename', 'extension'])
/** Cuántas listas se nombran en la «i». */
const NOMBRA = 8

/** `filas`: lo que manda el botón, ni más ni menos. `vuelta`: cambia después de aplicar, para mirar de nuevo (no con cada tilde: recorre las carpetas). */
export function AvisoListas({ filas, vuelta = 0 }: { filas: CambioDeLugar[]; vuelta?: number }) {
  const [listas, setListas] = useState<ListaDeMusica[] | 'mirando' | 'error'>('mirando')
  const hay = filas.some((f) => DE_LUGAR.has(f.campo))
  useEffect(() => {
    if (!hay) return
    let vivo = true
    void (async () => window.paila.listasDeMusica())().then((x) => { if (vivo) setListas(x) }, () => { if (vivo) setListas('error') })
    return () => { vivo = false }
  }, [hay, vuelta])
  const r = useMemo(() => (Array.isArray(listas) ? listasQueSeRompen(listas, filas) : null), [listas, filas])
  if (!hay) return null
  if (!r) return <p className="muted small arr-listas">{listas === 'error' ? T.sinMirarListas : T.mirandoListas}</p>
  if (!r.listas.length) return null
  const cuales = [...r.listas.slice(0, NOMBRA).map((l) => T.deCada(l.nombre, l.temas, l.total)), r.listas.length > NOMBRA && T.yMas(r.listas.length - NOMBRA)].filter(Boolean).join(' · ')
  return <Aviso tone="atencion" style={{ margin: 'var(--sp-3) 0' }}><Rico texto={T.listas(r.listas.length, r.temas)} partes={{ info: <Info tip={T.listasTip(cuales)} /> }} /></Aviso>
}

const IR: Record<ParteConCambios, () => string> = { llego: () => T.irALlego, repetidos: () => T.irARepetidos, nombres: () => T.irANombres, carpetas: () => T.irACarpetas }

/** Cuántos discos se nombran en el renglón; el resto, en «Ver». */
const DISCOS = 3
const falta = (ds: DiscoEnEspera[]) => {
  const iguales = ds.every((d) => d.faltan === ds[0].faltan)
  return iguales ? T.faltaA(ds.map((d) => d.disco), ds[0].faltan) : ds.map((d) => T.faltaA([d.disco], d.faltan)).join(', ')
}

/** `parte`: la puerta donde se dice; null en «Arreglar todo junto», que tiene las preguntas más abajo. `onAca`: abrir las preguntas de esta misma puerta. */
export function DiscosEsperan({ discos, rev, parte, onGo, onAca }: { discos: DiscoEnEspera[]; rev: Pick<RevisionOrdenar, 'decidir' | 'decidirN'>; parte: ParteConCambios | null; onGo: (p: PageKey) => void; onAca?: () => void }) {
  const [abierto, setAbierto] = useState(false)
  if (!discos.length) return null
  const lugares = (d: DiscoEnEspera) => [...new Set(preguntasDe(d, rev).map((p) => p.parte))]
  const enlaces = (ds: DiscoEnEspera[]) => {
    if (parte === null) return T.abajo
    const ir = [...new Set(ds.flatMap(lugares))], sinSaber = ds.some((d) => !lugares(d).length)
    return <>{ir.map((x) => <button key={x} type="button" className="link" data-ir={x} onClick={() => (x === parte && onAca ? onAca() : onGo(PUERTA[x]))}>{x === parte && onAca ? T.aca : IR[x]()}</button>)}
      {sinSaber && <button type="button" className="link" data-ir="ordenar" onClick={() => onGo('ordenar')}>{T.irAOrdenar}</button>}</>
  }
  const nombra = discos.length > DISCOS ? discos.slice(0, DISCOS - 1) : discos, otros = discos.length - nombra.length
  return (
    <div className="arr-esperan">
      {T.esperan(temasDe(discos), [falta(nombra), otros > 0 && T.faltaAOtros(otros)].filter(Boolean).join(' '))} {T.entero}{' '}{enlaces(discos)}
      {otros > 0 && <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>}
      {abierto && otros > 0 && <ul className="arr-cuales">{discos.map((d) => <li key={`${d.carpeta}|${d.disco}|${d.ids[0]}`} title={d.carpeta}>{T.esperan(d.ids.length, falta([d]))} {parte !== null && enlaces([d])}</li>)}</ul>}
    </div>
  )
}

/** Las que quedan sin tomar ningún disco, porque las que se van son de discos distintos: el nombre abre su ficha, para ponérselo. */
export function NoToman({ cuales = [] }: { cuales?: NonNullable<RevisionOrdenar['noHeredan']> }) {
  const [abierto, setAbierto] = useState(false)
  if (!cuales.length) return null
  const uno = (x: (typeof cuales)[number]) => <><TemaFicha id={x.fileId} title={x.rel}>{x.rel.split('/').pop()}</TemaFicha>{T.noToma(x.discos)}</>
  if (cuales.length === 1) return <p className="arr-esperan">{uno(cuales[0])}</p>
  return (
    <div className="arr-esperan">
      {T.noToman(cuales.length)} <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>
      {abierto && <ul className="arr-cuales">{cuales.map((x) => <li key={x.fileId}>{uno(x)}</li>)}</ul>}
    </div>
  )
}

/** Lo que toma la que queda cuando su copia ya se fue (arreglarHereda.ts, `sinSuCopia`): a la vista, con su tilde. */
export function PorTomar({ filas, onTildar }: { filas: FilaParte[]; onTildar: (claves: string[], on: boolean) => void }) {
  if (!filas.length) return null
  return <div className="arr-esperan">{T.quedoPorTomar(new Set(filas.map((f) => f.fileId)).size)}{filas.map((f) => <Fila key={f.clave} f={f} onTildar={onTildar} tema />)}</div>
}
