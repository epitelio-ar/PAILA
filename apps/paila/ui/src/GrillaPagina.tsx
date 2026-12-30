// Grilla: elegir temas y analizarles la grilla y los cues, para los programas de DJ. Los temas se eligen en la misma tabla de siempre
// (Elegidor.tsx), sin nada tildado al entrar; abajo dice cuánto tarda y el botón, cuántos son. Lo técnico va en el «⋯» y la explicación
// en «Cómo funciona» (D248: era un selector con textos y casillas a la vista, y no se podían elegir temas sueltos). Quién analiza: AnalizarGrilla.tsx.
import { useEffect, useState } from 'react'
import type { GridEngineInfo, PlaylistNode } from '@paila/shared/types'
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import { Boton, Cabecera, Info, Rico } from '@paila/diseno'
import { alPedirFaltan, analizarGrilla, paraAnalizar, usePlanGrilla } from './AnalizarGrilla'
import BarraElegidos from './BarraElegidos'
import { BotonFuente, FuentesConLista, TablaElegir } from './Elegidor'
import EmptyState from './EmptyState'
import { T } from './GrillaPagina.textos'
import type { DeDonde } from './hooks/useDiscos'
import { useElegidor } from './hooks/useElegidor'
import { CancelarTrabajo, JobPanel, cuanto, useJob } from './jobs'
import MenuMas from './MenuMas'
import { OpcionesTabla, useVerTabla } from './MenuTabla'
import { TIPS } from './RekordboxPro'
import { T as TA, VistaDj } from './temaAcciones'
import { avisarError } from './toast'
import type { useColumns } from './TrackTable'

interface Props {
  lib: DeDonde; playlists: PlaylistNode[]; columnas: ReturnType<typeof useColumns>; sonando: number | null
  /** Lo escrito en el buscador de arriba. */ busca: string
  /** Cuántos sets hay: no entran en «Todos» (tardan lo que cien temas). */ sets: number
  onPlay: (id: number) => void
}

export default function GrillaPagina({ lib, playlists, columnas, sonando, busca, sets, onPlay }: Props) {
  // «Todos»: lo mismo que analiza una pasada entera (core/gridrun.ts, gridCandidates)
  const el = useElegidor(lib, { inicial: 'sin-grilla', clases: ['musica', 'revisar', 'proyectos'], busca }), { fuente, elegidos, vista } = el
  const ver = useVerTabla(vista.rows.ids.length)
  const [rehacer, setRehacer] = useState(false), [deOtros, setDeOtros] = useState(false), [pedido, setPedido] = useState(0)
  const { poner } = el
  useEffect(() => alPedirFaltan(() => poner('sin-grilla')), []) // eslint-disable-line react-hooks/exhaustive-deps
  const job = useJob('grid'), plan = usePlanGrilla(elegidos.lista, rehacer, deOtros), faltan = plan ? paraAnalizar(plan) : 0
  const nombre = 'nombre' in fuente && elegidos.cuantos === fuente.ids.length && !elegidos.ocultos ? fuente.nombre : TA.elegidos(elegidos.cuantos)
  const afuera = plan ? elegidos.cuantos - plan.tracks : 0
  const dato = job?.running ? T.cuandoTermine : !plan ? '' : <>
    {[faltan ? cuanto(plan.seconds / 60) : '', faltan ? T.seguiUsando : '', plan.already ? T.yaTienen(plan.already) : ''].filter(Boolean).join(' · ')}
    {afuera > 0 && <>{plan.tracks ? ' · ' : ''}{T.noSePuede(afuera)} <Info tip={T.noSePuedeTip} /></>}
  </>
  const todos = vista.rows.ids.length > 0 && !elegidos.todos && <Boton variant="ghost" onClick={elegidos.tocarTodos}>{T.elegirTodos}</Boton>
  return (
    <div className="page pagina-lista pagina-elegir">
      <Cabecera nivel={2} titulo={tr(LUGAR.grilla)} ayuda={<Rico texto={T.como} partes={{ grilla: <Info tip={TIPS.grilla} />, desfase: <Info tip={TIPS.desfase} /> }} />} />
      <div className="fuentes">
        <BotonFuente puesto={fuente.tipo === 'sin-grilla'} onClick={() => poner('sin-grilla')}>{T.sinGrilla}</BotonFuente>
        <FuentesConLista el={el} lib={lib} playlists={playlists} dice={{ playlist: T.dePlaylist, disco: T.deDisco }} />
        <BotonFuente puesto={fuente.tipo === 'todos'} onClick={() => poner('todos')}>{T.todos}</BotonFuente>
        {fuente.tipo === 'todos' && sets > 0 && <span className="muted small">{T.setsAfuera(sets)} <Info tip={TIPS.sets} /></span>}
        <div className="lista-cab-der">
          <VistaDj />
          <MenuMas tip={T.masTip} clase="menu-tabla" pedido={pedido}>{() => (<>
            <div className="ver-tabla">
              <label><input type="checkbox" checked={rehacer} onChange={() => setRehacer(!rehacer)} />{T.rehacer}</label>
              <label><input type="checkbox" checked={deOtros} onChange={() => setDeOtros(!deOtros)} /><span>{T.deOtros} <Info tip={TIPS.rehacer} /></span></label>
              <Motor />
            </div>
            <hr />
            <OpcionesTabla ver={ver} shown={columnas[0]} onToggleCol={columnas[1]} />
          </>)}</MenuMas>
        </div>
      </div>
      {job && <JobPanel job={job} unit={T.unidad} onDismiss={() => window.paila.dismissJob('grid')}>{job.running && <>
        <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.gridSkip()}>{T.saltear}</Boton><Info tip={TIPS.saltear} />
        <CancelarTrabajo job={job} tipo="grid" />
      </>}</JobPanel>}
      <TablaElegir el={el} columnas={columnas} ver={ver} sonando={sonando} onPlay={onPlay} onOcultas={() => setPedido((n) => n + 1)}
        vacio={fuente.tipo === 'sin-grilla' && !busca ? <EmptyState title={T.todosTienen}>{T.todosTienenQue}</EmptyState> : undefined} />
      {elegidos.cuantos > 0
        ? <BarraElegidos cuantos={elegidos.cuantos} ocultos={elegidos.ocultos} dato={dato} onSoltar={elegidos.soltar}>
          {todos}
          <Boton disabled={!faltan} onClick={() => void analizarGrilla({ ids: elegidos.lista, nombre, rehacer, deOtros }).then((si) => { if (si) elegidos.soltar() })}>{T.analizar(faltan)}</Boton>
        </BarraElegidos>
        : vista.rows.ids.length > 0 && <BarraElegidos cuantos={0} titulo={T.elegi} dato={T.cuantosHay(vista.rows.ids.length)}>{todos}</BarraElegidos>}
    </div>
  )
}

/** Con qué se analiza, y elegir la carpeta de Beat This! si no está. */
function Motor() {
  const [motor, setMotor] = useState<GridEngineInfo | null>(null)
  useEffect(() => { window.paila.gridEngine(true).then(setMotor, avisarError) }, [])
  const elegir = () => { window.paila.gridChooseModels().then((r) => { if (r) setMotor(r) }, avisarError) }
  if (!motor) return null
  const bt = <Info tip={TIPS.beatthis} />
  const como = motor.gpu ? <Rico texto={T.conGpu} partes={{ bt, gpu: <Info tip={TIPS.gpu} />, nombre: motor.gpu }} /> : motor.beatThis ? <Rico texto={T.conCpu} partes={{ bt }} /> : <Rico texto={T.rapido} partes={{ degara: <Info tip={TIPS.degara} /> }} />
  return (<>
    <p className="muted small"><Rico texto={T.seAnaliza} partes={{ como }} /></p>
    {!motor.beatThis && <>
      <Boton variant="ghost" size="sm" onClick={elegir}>{T.elegirCarpeta}</Boton>
      <p className="muted small">{motor.missing} <Rico texto={T.debeTener} partes={{ a: <code>beat-this/</code>, b: <code>npm/</code> }} /></p>
    </>}
  </>)
}
