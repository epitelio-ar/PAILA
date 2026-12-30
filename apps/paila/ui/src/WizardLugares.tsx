// Primera pantalla: dónde hay música (lo que encontró PAILA y lo que eligió la persona) y con cuál se empieza. Sus tres estados: buscando,
// encontró y no encontró nada. Agregando otra carpeta con PAILA ya andando es la misma lista, de a una y sin las puertas de al lado.
import type { ReactNode } from 'react'
import { Aviso, Barra, Boton } from '@paila/diseno'
import { masDe, type LugarConMusica, type MusicaEncontrada } from '@paila/shared/musica-encontrada'
import { Icon, type IconName } from './icons'
import { nombreDe } from './bandejaDiscos'
import Marco from './WizardMarco'
import { T } from './Wizard.textos'

/** `aMano`: la eligió la persona, no la encontró PAILA. */
export type Lugar = LugarConMusica & { aMano?: boolean }
export type Salida = 'sinMusica' | 'otra' | 'napia'

/** «Disco E:» y no «Disco «»» cuando no tiene nombre. */
const elDisco = (l: Lugar) => l.disco!.nombre || l.disco!.ruta.replace(/[\\/]+$/, '')
/** Cómo se llama en la tarjeta: Música, el disco, o la carpeta si en ese disco hay más de una (o la eligió la persona). */
export function nombreLugar(l: Lugar, todos: readonly Lugar[]): string {
  if (l.aMano) return nombreDe(l.ruta) || l.ruta
  if (!l.disco) return T.musica
  if (l.tipo === 'carpeta' && todos.filter((x) => x.disco?.ruta === l.disco!.ruta).length > 1) return nombreDe(l.ruta)
  return l.disco.nombre ? T.disco(l.disco.nombre) : T.discoLetra(elDisco(l))
}
/** Lo mismo, para el botón: «Empezar con el disco TOSHIBA». */
const enElBoton = (l: Lugar, todos: readonly Lugar[]) => {
  const n = nombreLugar(l, todos)
  return l.disco && !l.aMano && n !== nombreDe(l.ruta) ? T.elDisco(elDisco(l)) : n
}
const cuantos = (l: Lugar) => (!l.temas ? T.vacia : l.mas ? T.masDe(masDe(l.temas)) : T.temas(l.temas))
const donde = (l: Lugar) => (l.aMano ? T.laElegiste : l.rekordbox ? T.rekordbox : l.disco?.externo ? T.externo : T.enCompu)

function Tarjeta({ l, todos, tipo, on, onChange }: { l: Lugar; todos: readonly Lugar[]; tipo: 'checkbox' | 'radio'; on: boolean; onChange: (si: boolean) => void }) {
  return (
    <label className={`box lugar${on ? ' on' : ''}`}>
      <input type={tipo} name={tipo === 'radio' ? 'lugar' : undefined} checked={on} onChange={(e) => onChange(e.target.checked)} />
      <Icon name={l.disco && !l.aMano ? 'hdd' : 'folder'} size={22} />
      <span className="lugar-que"><b>{nombreLugar(l, todos)}</b><small title={l.ruta}>{l.ruta}</small></span>
      <span className="lugar-cuanto"><b>{cuantos(l)}</b><small>{donde(l)}</small></span>
    </label>
  )
}

const puertasDe = (): [Salida, IconName, string, string][] => [['sinMusica', 'plus', T.sinMusica, T.sinMusicaDet], ['otra', 'compu', T.otraCompu, T.otraCompuDet], ['napia', 'import', T.soloBajar, T.soloBajarDet]]

interface Props {
  primera: boolean
  /** null: todavía está buscando. */
  encontrada: MusicaEncontrada | null
  lugares: Lugar[]
  elegidas: ReadonlySet<string>
  error: string
  ocupado: boolean
  onElegir: (ruta: string, si: boolean) => void
  onEmpezar: () => void
  onOtraCarpeta: () => void
  onBuscar: () => void
  onSalida: (s: Salida) => void
  onCancel?: () => void
  /** «Traer de otra compu», al agregar otra carpeta. */
  traer?: ReactNode
}

export default function Lugares({ primera, encontrada, lugares, elegidas, error, ocupado, onElegir, onEmpezar, onOtraCarpeta, onBuscar, onSalida, onCancel, traer }: Props) {
  const buscando = !encontrada, si = lugares.filter((l) => elegidas.has(l.ruta))
  const puertas = primera && <div className="puertas">{puertasDe().map(([s, icono, t]) => <button key={s} type="button" onClick={() => onSalida(s)}><Icon name={icono} size={18} /> {t}</button>)}</div>
  const avisos = <>
    {error && <Aviso tone="error">{error}</Aviso>}
    {encontrada && (encontrada.sinMirar.length > 0 || !encontrada.discosVistos) && (
      <Aviso tone="atencion">{[...(encontrada.discosVistos ? [] : [T.sinDiscos]), ...encontrada.sinMirar.map((p) => T.sinMirar(p))].join(' ')} <button type="button" className="link" onClick={onBuscar}>{T.deNuevo}</button></Aviso>
    )}
  </>
  const lista = lugares.map((l) => <Tarjeta key={l.ruta} l={l} todos={lugares} tipo={primera ? 'checkbox' : 'radio'} on={elegidas.has(l.ruta)} onChange={(x) => onElegir(l.ruta, x)} />)
  const boton = si.length > 1 ? T.empezarVarias(si.length) : si.length ? (primera ? T.empezarCon : T.seguirCon)(enElBoton(si[0], lugares)) : T.elegiUna
  const mientras = buscando && <div className="primera-busca" role="status"><Barra /><p className="bajada">{T.buscandoTxt}</p></div>

  if (!primera) return (
    <Marco titulo={T.agregar}>
      {avisos}
      {mientras || <p className="bajada">{T.agregarTxt(lugares.length)}</p>}
      {lista}
      <div className="primera-fila">
        {si.length > 0 && <Boton size="lg" loading={ocupado} onClick={onEmpezar}>{boton}</Boton>}
        <Boton size="lg" variant={si.length ? 'ghost' : 'primary'} disabled={ocupado} onClick={onOtraCarpeta}>{T.elegir}</Boton>
        {onCancel && <button type="button" className="link" onClick={onCancel}>{T.cancelar}</button>}
      </div>
      {traer}
    </Marco>
  )
  if (!lugares.length) return buscando ? (
    <Marco titulo={T.buscando}>
      {avisos}
      {mientras}
      <div className="primera-fila"><button type="button" className="link" disabled={ocupado} onClick={onOtraCarpeta}>{T.otraCarpeta}</button></div>
      {puertas}
    </Marco>
  ) : (
    <Marco titulo={T.nada}>
      <p className="bajada">{encontrada.discosVistos ? T.nadaTxt : T.nadaSoloMusica}</p>
      {avisos}
      {([['carpeta', 'folder', T.enOtra, T.enOtraDet], ...puertasDe()] as const).map(([s, icono, t, d]) => (
        <button key={s} type="button" className="box lugar" disabled={ocupado} onClick={() => (s === 'carpeta' ? onOtraCarpeta() : onSalida(s))}>
          <Icon name={icono} size={22} /><span className="lugar-que"><b>{t}</b><small>{d}</small></span>
        </button>
      ))}
    </Marco>
  )
  return (
    <Marco titulo={buscando ? T.buscando : encontrada.lugares.length ? T.encontre : T.nada}>
      {mientras || <p className="bajada">{encontrada!.lugares.length ? T.cual(lugares.length) : T.laTuya}</p>}
      {avisos}
      {lista}
      {encontrada?.hayMas && <p className="muted small">{T.hayMas}</p>}
      <div className="primera-fila">
        <Boton size="lg" disabled={!si.length} loading={ocupado} onClick={onEmpezar}>{boton}</Boton>
        <button type="button" className="link" disabled={ocupado} onClick={onOtraCarpeta}>{T.otraCarpeta}</button>
      </div>
      <p className="primera-nota">{T.noCambia}</p>
      {puertas}
    </Marco>
  )
}
