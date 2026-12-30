// Ordenar: los grupos de lo que PAILA propone (repetidos, nombres y datos, de internet, tapas, a su carpeta), cerrados con su
// número, que se abren para ver el antes y el después. Se tilda o destilda el grupo entero o un cambio solo; lo destildado queda a
// la vista y no se aplica. (La clase del grupo abierto es ord-abierto: .abierto, de marco.css, gira 90° lo que la lleva y el
// grupo salía de costado, 13/11.)
import { useState } from 'react'
import { resumenMudanza } from '@paila/shared/mudanza'
import { GRUPOS_REVISION, type FilaRevision, type GrupoRevision, type RevisionOrdenar } from '@paila/shared/types'
import { Icon, Info } from '@paila/diseno'
import { AvisoRekordbox } from './AvisoRekordbox'
import { T } from './OrdenarGrupos.textos'
import { TT } from './OrdenarTildar.textos'
import { CORRIGE, juntarIguales, porTipo, tildeDelGrupo } from './ordenarTildar'
import { T as BARRA } from './ChangesBar.textos'
import { n } from './format'
import { TemaFicha } from './ficha'

const TOPE = 200
const DICE: Record<GrupoRevision, [() => string, () => string, () => string]> = {
  rep: [() => T.rep, () => T.repDice, () => T.repTip],
  nom: [() => T.nom, () => T.nomDice, () => T.nomTip],
  net: [() => T.net, () => T.netDice, () => T.netTip],
  tap: [() => T.tap, () => T.tapDice, () => T.tapTip],
  mov: [() => T.mov, () => T.movDice, () => T.movTip],
}
// el nombre del dato: el de acá o, si Ordenar propone uno que no es de los suyos (el BPM o el tono del tag), el de la barra de arriba
const nombres = (t: unknown) => t as Record<string, string | undefined>
export const campo = (c: string) => nombres(T)[c] ?? nombres(BARRA)[c] ?? c
const base = (rel: string) => rel.split('/').pop() ?? rel

/** Un cambio: su tilde, qué dato es, el antes y el después (también adentro de cada puerta de Arreglar). */
export function Fila({ f, onTildar, tema }: { f: FilaRevision; onTildar: (claves: string[], on: boolean) => void; tema?: boolean }) {
  const despues = f.campo === 'papelera' ? (f.antes ? T.seQueda(base(f.antes)) : T.aPapelera) : f.despues ?? T.vacio
  const antes = f.campo === 'papelera' || f.campo === 'mover' ? f.rel : f.antes ?? T.vacio
  return (
    <label className={`ord-fila${f.on ? '' : ' apagada'}`} title={f.rel}>
      <input type="checkbox" checked={f.on} onChange={(e) => onTildar([f.clave], e.target.checked)} />
      {tema && <TemaFicha id={f.fileId} className="ord-tema-fila" title={f.rel}>{base(f.rel)}</TemaFicha>}
      {f.campo !== 'papelera' && f.campo !== 'mover' && <span className="ord-campo">{campo(f.campo)}</span>}
      <span className="muted ord-antes">{antes}</span><span className="ord-flecha">→</span><span className="ord-despues">{despues}</span>
      {f.mirar && !f.error && <span className="muted ord-nota">{f.mirar === 'artista' ? TT.artista : TT.letras}</span>}
      {f.nota && !f.error && <span className="muted ord-nota" title={f.nota}>{f.nota}</span>}
      {f.nota && f.notaTip && !f.error && <Info tip={f.notaTip} />}
      {f.error && <span className="ord-error" title={f.error}>{T.noSePudo} {f.error}</span>}
    </label>
  )
}

/** El mismo cambio en varios temas: un renglón que dice cuántos son, con una tilde para todos; al abrirlo, cada tema. */
function Juntos({ filas, onTildar }: { filas: FilaRevision[]; onTildar: (claves: string[], on: boolean) => void }) {
  const [abierto, setAbierto] = useState(false)
  const on = filas.filter((f) => f.on).length, todos = on === filas.length, f = filas[0]
  return (
    <>
      <div className={`ord-fila${on ? '' : ' apagada'}`}>
        <input type="checkbox" checked={todos} ref={(el) => { if (el) el.indeterminate = on > 0 && !todos }} aria-label={`${TT.varios(filas.length)}: ${campo(f.campo)}`}
          onChange={() => onTildar(filas.map((x) => x.clave), !todos)} />
        <span className="ord-tema-fila">{TT.varios(filas.length)} <button className="link" onClick={() => setAbierto(!abierto)}>{abierto ? TT.ocultarTemas : TT.verTemas}</button></span>
        <span className="ord-campo">{campo(f.campo)}</span>
        <span className="muted ord-antes">{f.antes ?? T.vacio}</span><span className="ord-flecha">→</span><span className="ord-despues">{f.despues ?? T.vacio}</span>
      </div>
      {abierto && filas.map((x) => <Fila key={x.clave} f={x} onTildar={onTildar} tema />)}
    </>
  )
}

function Grupo({ g, filas, abierto, onAbrir, onTildar, enRekordbox, otroDice, pie, apagado, aviso }: { g: GrupoRevision; filas: FilaRevision[]; abierto: boolean; onAbrir: () => void
  onTildar: (claves: string[], on: boolean) => void; enRekordbox: number; otroDice?: string; pie?: React.ReactNode; apagado?: boolean; siempre?: boolean
  /** Una línea que se ve con el grupo cerrado (en «A su carpeta», los discos incompletos: OrdenarDiscos.tsx). */
  aviso?: React.ReactNode }) {
  const [nombre, decir, tip] = DICE[g]
  const dice = () => otroDice ?? decir()
  const on = filas.filter((f) => f.on).length
  // la tilde del grupo no tilda lo que hay que mirar de a uno (ordenarTildar.ts)
  const tilde = tildeDelGrupo(filas)
  const aMirar = filas.filter((f) => f.mirar), renglones = juntarIguales(filas.filter((f) => !f.mirar))
  // los cambios de un mismo tema van juntos, con el nombre del tema arriba
  const temas = new Set(filas.map((f) => f.fileId)).size
  const porTema = g !== 'rep' && g !== 'mov' && temas !== filas.length
  return (
    <div className={`ord-grupo${abierto ? ' ord-abierto' : ''}${apagado ? ' ord-apagado' : ''}`}>
      <div className="ord-grupo-fila">
        {apagado ? <span className="ord-sin-tilde" /> : <input type="checkbox" checked={tilde.todos} disabled={tilde.apagada} ref={(el) => { if (el) el.indeterminate = on > 0 && !tilde.todos }} aria-label={nombre()}
          onChange={() => onTildar(tilde.alTocar.claves, tilde.alTocar.on)} />}
        <button className="ord-grupo-boton" onClick={onAbrir} aria-expanded={abierto}>
          <span className="ord-grupo-texto"><b>{nombre()}</b> <span className="muted small">{dice()}</span></span>
          <span className="ord-grupo-n" title={on !== filas.length ? T.destildados(filas.length - on) : undefined}>{n(on)}{on !== filas.length && <span className="muted small"> {T.deTotal(n(filas.length))}</span>}</span>
          <Icon name="chevron" size={14} className={`ord-chevron${abierto ? ' abierto' : ''}`} />
        </button>
        <Info tip={tip()} />
      </div>
      {g === 'mov' && !apagado && <AvisoRekordbox n={enRekordbox} que="lugar" />}
      {!apagado && aviso}
      {abierto && pie && <div className="ord-pie">{pie}</div>}
      {abierto && filas.length > 0 && (
        <div className="ord-filas">
          {renglones.slice(0, TOPE).map((r, i, rs) => {
            if (r.tipo === 'varios') return <Juntos key={r.clave} filas={r.filas} onTildar={onTildar} />
            const f = r.f, antes = rs[i - 1]
            return (
              <div key={f.clave}>
                {porTema && !(antes?.tipo === 'uno' && antes.f.fileId === f.fileId) && <div className="ord-tema"><TemaFicha id={f.fileId} title={f.rel}>{base(f.rel)}</TemaFicha></div>}
                {/* cada cambio dice de qué tema es: con un cambio por tema, en la misma fila (antes salía "Año (vacío) → 2008" sin saber de cuál) */}
                <Fila f={f} onTildar={onTildar} tema={g !== 'rep' && g !== 'mov' && !porTema} />
              </div>
            )
          })}
          {/* lo que cambia letras o saca un artista: aparte, con el tema en cada renglón, para tildar de a uno */}
          {aMirar.length > 0 && <div className="ord-tema ord-mirar">{TT.mirarTitulo(aMirar.length)} <Info tip={TT.mirarTip} /></div>}
          {aMirar.slice(0, TOPE).map((f) => <Fila key={f.clave} f={f} onTildar={onTildar} tema />)}
          {renglones.length > TOPE && <div className="muted small">{T.yMas(renglones.length - TOPE)}</div>}
        </div>
      )}
    </div>
  )
}

/**
 * Lo dudoso sin tildar, aceptado de una por tipo ("Tildar los 3 de año"), no de a uno (docs/pruebas/mp5-internet-dudoso.md). Las
 * correcciones del año (un año que el tema ya tenía: D137) van aparte, así llenar los años vacíos no pisa de paso los que había.
 * Lo que cambia letras o saca un artista no entra en ningún botón: el número es lo que de verdad tilda (ordenarTildar.ts).
 */
function PorTipo({ filas, onTildar }: { filas: FilaRevision[]; onTildar: (claves: string[], on: boolean) => void }) {
  const { tipos, aMirar } = porTipo(filas)
  return (
    <span className="row ord-por-tipo"><span className="muted">{T.sinTildar}</span>
      {[...tipos].map(([c, ks]) => <button key={c} className="link" onClick={() => onTildar(ks, true)}>{c === CORRIGE ? T.tildarCorrecciones(ks.length) : T.tildarTipo(ks.length, campo(c))}</button>)}
      {aMirar.length > 0 && <span className="muted">{TT.mirarAparte(aMirar.length)}</span>}
    </span>
  )
}

export function GruposOrdenar({ rev, onTildar, onCambiarCarpetas, discos }: { rev: RevisionOrdenar; onTildar: (claves: string[], on: boolean) => void; onCambiarCarpetas: () => void
  /** La línea de los discos incompletos, abajo de «A su carpeta». */
  discos?: React.ReactNode }) {
  const [abiertos, setAbiertos] = useState<Set<GrupoRevision>>(new Set())
  const abrir = (g: GrupoRevision) => setAbiertos((s) => { const x = new Set(s); if (x.has(g)) x.delete(g); else x.add(g); return x })
  const cambiar = <button className="link" onClick={onCambiarCarpetas}>{T.cambiarForma}</button>
  const { mudan, renombran } = resumenMudanza({ moves: rev.grupos.mov.map((f) => ({ fileId: f.fileId, from: f.antes ?? f.rel, to: f.despues ?? f.rel })) })
  // "De internet" se ve mientras busca aunque todavía no haya nada; "A su carpeta", apagado si eligió no tocar las carpetas
  const extra: Partial<Record<GrupoRevision, { otroDice?: string; pie?: React.ReactNode; apagado?: boolean; siempre?: boolean; aviso?: React.ReactNode }>> = {
    net: { ...(rev.internet.buscando ? { otroDice: T.buscandoNet(rev.grupos.net.length), siempre: true } : {}), ...(rev.grupos.net.some((f) => !f.on) ? { pie: <PorTipo filas={rev.grupos.net} onTildar={onTildar} /> } : {}) },
    mov: rev.carpetas === 'no-tocar' ? (rev.grupos.mov.length ? { otroDice: T.movHereda, pie: cambiar } : { otroDice: T.movNoTocar, pie: cambiar, apagado: true, siempre: true })
      : { ...(mudan.length && renombran.length ? { otroDice: T.movPartes(mudan.length, renombran.length) } : {}), pie: <><span className="muted">{T.carpetaPrincipal(rev.regla.dest || T.tuMusica)}</span> {cambiar}</>, aviso: discos },
  }
  return (
    <div className="ord-grupos">
      {GRUPOS_REVISION.filter((g) => rev.grupos[g].length > 0 || extra[g]?.siempre).map((g) => (
        <Grupo key={g} g={g} filas={rev.grupos[g]} abierto={abiertos.has(g)} onAbrir={() => abrir(g)} onTildar={onTildar} enRekordbox={rev.enRekordbox} {...extra[g]} />
      ))}
    </div>
  )
}
