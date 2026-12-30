// La lista de una puerta de Arreglar: un renglón por carpeta con su tilde, su tapa, cuántos son y «Ver», que abre cada tema con el antes
// y el después y su propia tilde. Lo que hay que mirar de a uno no entra en la tilde de la carpeta (ordenarTildar.ts).
import { useRef, useState, type ReactNode } from 'react'
import type { FilaParte } from '@paila/shared/arreglar-partes'
import { Info } from '@paila/diseno'
import { T } from './Arreglar.textos'
import { T as TA } from './ArreglarAvisos.textos'
import { cuentaDe, ejemploDe, tildeDe, type CuentaGrupo, type GrupoFilas } from './arreglarGrupos'
import { resumenDe, type Toma } from './arreglarHereda'
import { campo, Fila } from './OrdenarGrupos'
import { TT } from './OrdenarTildar.textos'
import { Tapa } from './Tapas'

/** De a cuántas carpetas, y de a cuántos temas adentro de una, se muestran. */
const DE_A = 60, FILAS_DE_A = 200
const sinExtension = (ruta: string) => (ruta.split('/').pop() ?? ruta).replace(/\.[^.]+$/, '')
type Tildar = (claves: string[], on: boolean) => void
const NADIE: ReadonlySet<string> = new Set()

/** «3 cambios · 6 para mirar»: cuántos se aplican, y los que no, con su porqué. */
function Cuantos({ c, nombre }: { c: CuentaGrupo; nombre: (k: number) => string }) {
  const partes = [c.on > 0 && nombre(c.on), c.mirar > 0 && T.paraMirar(c.mirar), c.fuera > 0 && T.sinTildar(c.fuera)].filter(Boolean)
  return <span className="muted arr-cuantos" title={c.mirar ? T.paraMirarTip : undefined}>{partes.join(' · ')}</span>
}

/** «año», «número», «BPM del tag»: el nombre del dato en medio de una frase. */
const dato = (c: string) => { const x = c === 'track' ? T.numero : campo(c); return /^\p{Lu}{2}/u.test(x) ? x : x.charAt(0).toLowerCase() + x.slice(1) }
/** Qué cambia, sin abrir: «artista: Leo Jaime → Léo Jaime y 2 más · falta: año, género». */
function Ejemplo({ filas }: { filas: FilaParte[] }) {
  const e = ejemploDe(filas), nombres = (xs: string[]) => xs.map(dato).join(', ')
  return (<>
    {e.corrige && <>{dato(e.corrige.campo)}: {e.corrige.antes} → <em>{e.corrige.despues}</em>{e.masCorrige > 0 && ` ${T.yMas(e.masCorrige)}`}</>}
    {[e.cambiaTapa && T.otraTapa, e.completa.length > 0 && T.completa(nombres(e.completa)), e.borra.length > 0 && T.borra(nombres(e.borra))].filter(Boolean).map((x, i) => <span key={i}>{(i > 0 || e.corrige) && ' · '}{x}</span>)}
  </>)
}

/** Lo que la copia que queda toma de la que se va: «El FLAC toma el lugar del MP3 en el disco «Salón»: número, año y tapa». */
function LoQueToma({ tomas }: { tomas: Toma[] }) {
  const r = resumenDe(tomas)
  if (!r) return null
  const datos = r.datos.map(dato), k = r.cuantas
  return <span className="arr-toma">{!r.lugar ? (k === 1 ? TA.datosUna(datos) : TA.datosVarias(k, datos)) : k > 1 ? TA.toman(k, r.discos, datos)
    : r.formatos ? TA.tomaFormato(...r.formatos, r.discos[0], datos) : TA.tomaUna(r.discos[0], datos)}</span>
}

function Filas({ filas, deInternet = NADIE, onTildar }: { filas: FilaParte[]; deInternet?: ReadonlySet<string>; onTildar: Tildar }) {
  const [tope, setTope] = useState(FILAS_DE_A)
  // los que estaban para mirar al abrir se quedan en su lugar aunque se tilden: si no, el renglón saltaba al tocarlo
  const [dudosos] = useState(() => new Set(filas.filter((f) => !f.on && deInternet.has(f.clave)).map((f) => f.clave)))
  const mirar = filas.filter((f) => f.mirar), dudas = filas.filter((f) => !f.mirar && dudosos.has(f.clave)), resto = filas.filter((f) => !f.mirar && !dudosos.has(f.clave))
  const sinTildar = dudas.filter((f) => !f.on && !f.error).map((f) => f.clave)
  const fila = (f: FilaParte) => <Fila key={f.clave} f={f} onTildar={onTildar} tema={f.campo !== 'mover' && f.campo !== 'papelera'} />
  return (
    <div className="ord-filas arr-filas">
      {resto.slice(0, tope).map(fila)}
      {resto.length > tope && <button type="button" className="link small" onClick={() => setTope(tope + FILAS_DE_A)}>{T.masFilas(resto.length - tope)}</button>}
      {dudas.length > 0 && <div className="ord-tema ord-mirar">{T.mirarTitulo(dudas.length)} {sinTildar.length > 0 && <button type="button" className="link" onClick={() => onTildar(sinTildar, true)}>{T.tildarlos(sinTildar.length)}</button>}</div>}
      {dudas.slice(0, tope).map(fila)}
      {mirar.length > 0 && <div className="ord-tema ord-mirar">{TT.mirarTitulo(mirar.length)} <Info tip={TT.mirarTip} /></div>}
      {mirar.map(fila)}
    </div>
  )
}

function Renglon({ g, deDatos, deInternet, toman, onTildar }: { g: GrupoFilas; deDatos: boolean; deInternet: ReadonlySet<string>; toman?: ReadonlyMap<string, Toma>; onTildar: Tildar }) {
  const [abierto, setAbierto] = useState(false), sacados = useRef<string[]>([])
  const tomas = g.filas.map((f) => toman?.get(f.clave)).filter((x) => x != null)
  const cuenta = cuentaDe(g.filas, deInternet), tilde = tildeDe(g.filas, deInternet, sacados.current)
  const tocar = () => { const { claves, on } = tilde.alTocar; if (!on) sacados.current = claves; onTildar(claves, on) }
  // un tema solo sin disco dice cuál es, no «Temas sueltos»
  const nombre = g.disco || (g.recien ? T.recienLlegados : g.filas.length === 1 ? sinExtension(deDatos ? g.filas[0].rel : g.filas[0].despues ?? g.filas[0].rel) : g.artista ? T.temasSueltos : T.enLaRaiz)
  return (
    <li className={cuenta.on ? undefined : 'apagado'}>
      <div className="arr-renglon">
        <input type="checkbox" checked={tilde.todos} disabled={tilde.apagada} ref={(el) => { if (el) el.indeterminate = tilde.medio }} aria-label={[nombre, g.artista].filter(Boolean).join(', ')} onChange={tocar} />
        <Tapa id={g.tapa} name={g.artista || nombre} className="arr-tapa" disco />
        <div className="arr-nombre"><b title={g.clave.startsWith('Recibidos|') ? undefined : g.clave}>{nombre}{deDatos && (g.artista || g.recien) && <small className="muted"> · {g.artista || T.sinDiscoAun}</small>}</b><span className="muted">{deDatos ? <Ejemplo filas={g.filas} /> : g.artista}</span><LoQueToma tomas={tomas} /></div>
        <Cuantos c={cuenta} nombre={deDatos ? T.nCambios : T.nTemas} />
        <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>
      </div>
      {abierto && <Filas filas={g.filas} deInternet={deInternet} onTildar={onTildar} />}
      {abierto && tomas.length > 0 && <div className="arr-filas"><div className="ord-tema ord-mirar">{TA.loQueToma(tomas.length)}</div>{tomas.flatMap((t) => t.filas).map((f) => <Fila key={f.clave} f={f} onTildar={onTildar} tema />)}</div>}
    </li>
  )
}

/** `deInternet`: los cambios que vinieron de internet; los que PAILA dejó sin tildar se cuentan aparte, para mirar. `toman`: por la copia que se va, lo que toma la que queda (arreglarHereda.ts). */
export function GruposPuerta({ grupos, deDatos, deInternet = NADIE, toman, onTildar }: { grupos: GrupoFilas[]; deDatos: boolean; deInternet?: ReadonlySet<string>; toman?: ReadonlyMap<string, Toma>; onTildar: Tildar }) {
  const [tope, setTope] = useState(DE_A)
  return (
    <ul className="arr-lista">
      {grupos.slice(0, tope).map((g) => <Renglon key={g.clave} g={g} deDatos={deDatos} deInternet={deInternet} toman={toman} onTildar={onTildar} />)}
      {grupos.length > tope && <li className="arr-mas"><button type="button" className="link" onClick={() => setTope(tope + DE_A)}>{T.masCarpetas(grupos.length - tope)}</button></li>}
    </ul>
  )
}

/** Solo mayúsculas, acentos o signos del nombre del archivo: aparte y sin tildar, con una tilde para todos. */
export function Letras({ filas, onTildar }: { filas: FilaParte[]; onTildar: Tildar }) {
  const [abierto, setAbierto] = useState(false)
  const cuenta = cuentaDe(filas, NADIE), on = cuenta.on, tilde = tildeDe(filas, NADIE)
  return (
    <ul className="arr-lista arr-letras">
      <li className={on ? undefined : 'apagado'}>
        <div className="arr-renglon">
          <input type="checkbox" checked={tilde.todos} disabled={tilde.apagada} ref={(el) => { if (el) el.indeterminate = tilde.medio }} aria-label={T.letras(filas.length)} onChange={() => onTildar(tilde.alTocar.claves, tilde.alTocar.on)} />
          <div className="arr-nombre"><b>{T.letras(filas.length)}</b><span className="muted">{T.letrasSub}</span></div>
          {on > 0 && on < filas.length && <Cuantos c={cuenta} nombre={T.nTemas} />}
          <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>
        </div>
        {abierto && <Filas filas={filas} onTildar={onTildar} />}
      </li>
    </ul>
  )
}

/** Los que hoy no tienen adónde ir (o irían arriba de otro) hasta que se aplique otra parte: se dice cuál, se ven y no los aplica este botón. */
export function Esperan({ filas, dice, tip, ir, onTildar, onIr }: { filas: FilaParte[]; dice: string; tip: string; ir: string; onTildar: Tildar; onIr: () => void }) {
  const [abierto, setAbierto] = useState(false)
  return (
    <div className="arr-esperan">
      <span>{dice} <Info tip={tip} /></span> <button type="button" className="link" onClick={onIr}>{ir}</button> <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>
      {abierto && <Filas filas={filas} onTildar={onTildar} />}
    </div>
  )
}

/** Lo que espera una respuesta (de quién es un tema, dos que irían al mismo lugar): se dice cuántos son y se abre acá mismo. */
export function Contestar({ n, abierto, onAbrir, children }: { n: number; abierto: boolean; onAbrir: (si: boolean) => void; children: ReactNode }) {
  return (<>
    <p className="arr-esperan">{T.contestar(n)} <button type="button" className="link" aria-expanded={abierto} onClick={() => onAbrir(!abierto)}>{abierto ? T.cerrar : T.ver}</button></p>
    {abierto && children}
  </>)
}
