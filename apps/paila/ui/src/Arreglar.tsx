// Arreglar: una propuesta sola arriba, las cuatro cosas que pueden molestar (cada una con su puerta), cómo está la colección y lo demás
// a la vista. Los números salen de un solo lugar (hooks/useArreglar.ts) y son los del Inicio y los de adentro de cada puerta. Acá no se
// aplica nada: cada botón abre la lista de lo que haría (ArreglarPuerta.tsx, ArreglarMal.tsx).
import { useState, type ReactNode } from 'react'
import type { ParteArreglar } from '@paila/shared/arreglar-partes'
import { decirAhoraNo, queProponer, quedaAlgo, type ParaProponer } from '@paila/shared/arreglar-propone'
import type { LibraryStats } from '@paila/shared/tableview'
import type { ScanStatus } from '@paila/shared/types'
import { Aviso, Boton, Icon, Nota } from '@paila/diseno'
import { T } from './Arreglar.textos'
import { pedirTapas } from './albumsPestana'
import { decir, dicho, useDicho } from './arreglarDicho'
import { useConTapa } from './arreglarTapas'
import { discosDe, temasDe } from './arreglarEspera'
import { Propuesta, PropuestaVacia } from './ArreglarPropuesta'
import ComoEsta from './ComoEsta'
import { useArreglar, useMirando, type Arreglo } from './hooks/useArreglar'
import { useEstado } from './hooks/useEstado'
import { PUERTA, TAMBIEN } from './marco'
import { itemDe, type PageKey } from './nav'
import { cera, Oreja } from './Oreja'
import type { ProblemKey } from './problems'
import { Tapa } from './Tapas'

/** `enDiscos`: en cada parte, los temas que esperan porque su disco se muda entero (core/organizer-espera.ts). */
export interface ParaMostrar extends ParaProponer { enDiscos: Partial<Record<ParteArreglar, number>> }
/** Lo que hace falta para proponer, con lo que ya se sabe: también lo usa el renglón de abajo del Inicio. Null: todavía se está mirando. */
export function paraProponer(a: Arreglo, mal: number | null): ParaMostrar | null {
  const en = (x: ParteArreglar) => temasDe(discosDe(a.lectura!.revision, x))
  return a.partes && a.lectura ? { partes: a.partes, mal, enDiscos: { llego: en('llego'), carpetas: en('carpetas') }, sinForma: a.lectura.revision.carpetas === null ? a.lectura.enRecibidos : 0 } : null
}
/** El número de una parte: lo que se puede hacer hoy. Es el de Arreglar, el del Inicio y el del botón de su puerta. */
export const cuantosDe = (p: ParaProponer, x: ParteArreglar): number => (x === 'mal' ? p.mal ?? 0 : p.partes[x].aplica.length || (x === 'llego' ? p.sinForma ?? 0 : 0))
/** Lo que además hay y hoy no se puede aplicar: espera otra parte o una respuesta. Se dice aparte; vacío si no hay. */
export function aparteDe(p: ParaMostrar, x: ParteArreglar): string {
  if (x === 'mal') return ''
  const { decidir } = p.partes[x], k = p.partes[x].esperan + decidir + (p.enDiscos[x] ?? 0)
  return !k || (x === 'llego' && p.sinForma) ? '' : x === 'repetidos' ? T.dElegir(decidir) : T.dEsperan(k)
}

const TITULO: Record<Exclude<ParteArreglar, 'llego'>, string> = { get repetidos() { return T.pRepetidos }, get mal() { return T.pMal }, get nombres() { return T.pNombres }, get carpetas() { return T.pCarpetas } }

/** Lo que dice una puerta debajo de su título. Sin nada para hacer, lo dice y no molesta; si PAILA todavía está escuchando (`mirando`), no afirma que no hay. */
export function diceLaPuerta(x: Exclude<ParteArreglar, 'llego'>, p: ParaMostrar, carpetas: 'regla' | 'no-tocar' | null, mirando = false): string {
  const k = cuantosDe(p, x)
  if (x === 'mal') return k ? T.dMal(k) : p.mal == null ? T.dEscuchando : mirando ? T.dMirando : T.dSinMal
  if (x === 'carpetas' && carpetas !== 'regla') return carpetas === null ? T.dSinForma : T.dNoTocar
  const DICE = { repetidos: T.dSacar, nombres: T.dNombres, carpetas: T.dCarpetas }, NADA = { repetidos: T.dSinRepetidos, nombres: T.dSinNombres, carpetas: T.dSinCarpetas }
  return [k ? DICE[x](k) : '', aparteDe(p, x)].filter(Boolean).join(' · ') || (mirando ? T.dMirando : NADA[x])
}

function Puerta({ x, dibujo, dice, apagada, onIr }: { x: Exclude<ParteArreglar, 'llego'>; dibujo: ReactNode; dice: string; apagada: boolean; onIr: () => void }) {
  return (
    <button type="button" className={`arr-puerta${apagada ? ' apagada' : ''}`} data-puerta={x} onClick={onIr}>
      <span className="arr-dibujo" aria-hidden="true">{dibujo}</span><b>{TITULO[x]}</b><span className="muted">{dice}</span>
    </button>
  )
}

export default function Arreglar({ stats, scan, onGo, onStaged, onProblem, onRevisar }: { stats: LibraryStats; scan: ScanStatus; onGo: (p: PageKey) => void; onStaged: () => void; onProblem: (k: ProblemKey) => void; onRevisar: () => void }) {
  const a = useArreglar('siempre', onStaged), estado = useEstado(stats), lo = useDicho()
  const [comoEsta, setComoEsta] = useState(false)
  const mirando = useMirando(scan, estado, onStaged)
  const mal = estado?.grupos.sonido.n ?? null, p = paraProponer(a, mal), rev = a.lectura?.revision
  const propone = p && queProponer(p, lo), no = (x: ParteArreglar) => lo.noMeInteresa.includes(x)
  const llego = p ? cuantosDe(p, 'llego') : 0
  const llegoAparte = p && !p.sinForma ? p.partes.llego.esperan + p.partes.llego.decidir + (p.enDiscos.llego ?? 0) : 0
  const c = cera(stats), danados = stats.music.problems.damaged?.count ?? 0, tapas = estado?.grupos.tapas, sinRevisar = tapas?.aparte ?? 0, paraPoner = (tapas?.n ?? 0) - sinRevisar
  // dos tapas de verdad para los dibujos: las de lo primero de la lista que tenga
  const conDibujo = p ? [...new Set([...p.partes.repetidos.filas.map((f) => f.quedaId ?? f.fileId), ...[...p.partes.llego.filas, ...p.partes.nombres.filas, ...p.partes.carpetas.filas].map((f) => f.fileId)])] : []
  const ids = useConTapa(conDibujo.map((id) => ({ tapas: [id] })), 2).map((x) => x.tapa)
  const tapa = (i: number, clase = '') => <Tapa id={ids[i] ?? null} name="" className={`arr-tapa ${clase}`} disco />
  const DIBUJO: Record<Exclude<ParteArreglar, 'llego'>, ReactNode> = {
    repetidos: <>{tapa(0)}{tapa(0, 'encima')}</>,
    mal: <><Nota grade="D" big /><span className="arr-flecha">→</span><Nota grade="A" big /></>,
    nombres: <><span className="arr-hueco" /><span className="arr-flecha">→</span>{tapa(1)}</>,
    carpetas: <><Icon name="folder" size={46} /><Icon name="folder" size={32} /></>,
  }
  return (
    <div className="page arr">
      {a.error && <Aviso tone="atencion">{T.error} {a.error}</Aviso>}
      {!p || !rev ? <PropuestaVacia titulo={T.mirando} dice={T.mirandoSub} />
        : propone ? <Propuesta key={propone} parte={propone} cuantos={cuantosDe(p, propone)} aparte={aparteDe(p, propone)} filas={propone === 'mal' ? [] : p.partes[propone].aplica} hereda={propone === 'repetidos' ? p.partes.repetidos.hereda : []} rev={rev} sinForma={propone === 'llego' && rev.carpetas === null}
          onVer={() => onGo(PUERTA[propone])} onAhoraNo={() => decir(decirAhoraNo(dicho(), p, propone))} />
          : quedaAlgo(p, lo) ? <PropuestaVacia titulo={T.porAhora} dice={T.porAhoraP} /> : <PropuestaVacia titulo={T.nadaT} dice={mal == null || mirando ? T.nadaEscuchando : T.nadaP} />}
      {propone !== 'llego' && llego + llegoAparte > 0 && <p className="arr-siguen">{no('llego') ? T.dNoInteresa : [llego > 0 && T.siguen(llego), llegoAparte > 0 && T.siguenOtros(llegoAparte, llego > 0)].filter(Boolean).join(' ')} <button type="button" className="link" data-ir={PUERTA.llego} onClick={() => onGo(PUERTA.llego)}>{T.ver}</button></p>}

      {danados > 0 && <p className="arr-siguen arr-danados"><Icon name="alert" size={15} className="ic-inline" /> <b title={T.danadosTip}>{T.danados(danados)}</b> <button type="button" className="link" data-ir="danados" onClick={() => onProblem('damaged')}>{T.verCuales}</button></p>}

      <div className="arr-otra">
        <h3 className="titulo">{T.otraCosa}</h3>
        <span><span className="muted">{T.todoJuntoP}</span> <Boton variant="ghost" data-ir="ordenar" title={T.todoJuntoTip} onClick={() => onGo('ordenar')}>{T.todoJunto}</Boton></span>
      </div>
      <div className="arr-puertas">
        {(['repetidos', 'mal', 'nombres', 'carpetas'] as const).map((x) => {
          const dice = !p || !rev ? '…' : no(x) ? T.dNoInteresa : diceLaPuerta(x, p, rev.carpetas, mirando)
          return <Puerta key={x} x={x} dibujo={DIBUJO[x]} dice={dice} apagada={!!p && (no(x) || (cuantosDe(p, x) === 0 && !aparteDe(p, x) && !(x === 'carpetas' && rev?.carpetas === null)))} onIr={() => onGo(PUERTA[x])} />
        })}
      </div>

      <div className="arr-pie">
        <button type="button" className="arr-oreja" title={T.comoEstaTip} aria-expanded={comoEsta} onClick={() => setComoEsta(!comoEsta)}>
          <Oreja nivel={c.nivel} /><b>{c.corto}</b>{c.pct != null && <span className="muted">· {c.pct} %</span>}<Icon name="chevron" size={14} className={`ord-chevron${comoEsta ? ' abierto' : ''}`} />
        </button>
        {paraPoner + sinRevisar > 0 && <span>{[paraPoner > 0 && T.tapaParaPoner(paraPoner), sinRevisar > 0 && T.tapasSinRevisar(sinRevisar)].filter(Boolean).join(' · ')} <button type="button" className="link" data-ir="albums" onClick={() => { pedirTapas(); onGo('albums') }}>{T.ver}</button></span>}
      </div>
      <div className="arr-tambien"><span className="muted small">{T.tambien}</span>{TAMBIEN.map((x) => { const it = itemDe(x); return <button key={x} type="button" className="arr-chip" data-ir={x} title={it.help} onClick={() => onGo(x)}>{it.label}</button> })}</div>
      {comoEsta && <ComoEsta stats={stats} scan={scan} partes={a.partes} enDiscos={p ? (p.enDiscos.llego ?? 0) + (p.enDiscos.carpetas ?? 0) : 0} onGo={onGo} onProblem={onProblem} onRevisar={onRevisar} />}
    </div>
  )
}
