// Elegir la música: la primera pantalla de PAILA (D239), agregar otra carpeta y ajustar una que ya estaba. La primera vez PAILA busca la música
// sola, propone con cuál empezar y supone qué es cada carpeta (lo muestra después, en el Inicio: InicioRecien.tsx). Acá viven los pasos;
// cada uno se dibuja en su archivo: WizardLugares, WizardSalidas, WizardMirando y WizardRevision.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CollectionKind, FolderAnalysis, RootInfo, ScanStatus } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { conCualEmpezar, type MusicaEncontrada } from '@paila/shared/musica-encontrada'
import { reglasDe } from '@paila/shared/carpetas-recien'
import { Aviso, Boton } from '@paila/diseno'
import { TraerDeOtraCompu } from './Mudanza'
import Lugares, { type Lugar, type Salida } from './WizardLugares'
import Salidas from './WizardSalidas'
import Mirando from './WizardMirando'
import Revision from './WizardRevision'
import { T } from './Wizard.textos'

interface Props {
  /** La primera vez que se abre PAILA (todavía no hay ninguna carpeta). */
  primera?: boolean
  existing?: RootInfo // si viene, se están ajustando las colecciones de una carpeta ya agregada
  /** La primera vez, justo antes de agregar la primera carpeta: que App siga mostrando esto mientras mira. */
  onEmpezar?: () => void
  onDone: () => void
  onCancel?: () => void
  /** Para contar lo que va encontrando la primera vez. */
  scan?: ScanStatus | null
  stats?: LibraryStats
}
type Paso = 'lugares' | Salida | 'mirando' | 'analizando' | 'revision'

/** Saca el prefijo técnico que agrega Electron a los errores del proceso principal. */
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const enOrden = (p: string) => p.replace(/[\\/]+$/, '').toLowerCase()
/** ¿Una está adentro de la otra? Empezar con las dos sería contar lo mismo dos veces. */
const seCruzan = (a: string, b: string) => { const [x, y] = [enOrden(a), enOrden(b)]; return x === y || [`${x}\\`, `${x}/`].some((p) => y.startsWith(p)) || [`${y}\\`, `${y}/`].some((p) => x.startsWith(p)) }

export default function Wizard({ existing, primera = false, onEmpezar, onDone, onCancel, scan = null, stats }: Props) {
  const [paso, setPaso] = useState<Paso>(existing ? 'analizando' : 'lugares')
  const [encontrada, setEncontrada] = useState<MusicaEncontrada | null>(null)
  const [aMano, setAMano] = useState<Lugar[]>([])
  const [elegidas, setElegidas] = useState<ReadonlySet<string> | null>(null) // null: no tocó nada, vale la propuesta
  const [analysis, setAnalysis] = useState<FolderAnalysis | null>(null)
  const [preparando, setPreparando] = useState(false), [total, setTotal] = useState(0), [avisos, setAvisos] = useState<string[]>([])
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enCurso = useRef(false), vez = useRef(0) // doble clic: el segundo no hace nada

  const buscar = useCallback(() => {
    const yo = ++vez.current
    setEncontrada(null)
    window.paila.encontrarMusica().catch((): MusicaEncontrada => ({ lugares: [], hayMas: false, sinMirar: [], discosVistos: false })).then((r) => { if (vez.current === yo) setEncontrada(r) })
  }, [])
  useEffect(() => { if (existing) void revisar(existing.path); else buscar(); return () => { vez.current++ } }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const lugares: Lugar[] = [...aMano, ...(encontrada?.lugares ?? []).filter((l) => !aMano.some((m) => enOrden(m.ruta) === enOrden(l.ruta)))]
  const propuesta = primera && encontrada ? conCualEmpezar(encontrada.lugares) : null
  const marcadas = elegidas ?? new Set(propuesta ? [propuesta.ruta] : [])
  const elegir = (ruta: string, si: boolean) => setElegidas(new Set(!si ? [...marcadas].filter((r) => r !== ruta) : primera ? [...[...marcadas].filter((r) => !seCruzan(r, ruta)), ruta] : [ruta]))

  /** Corre algo de a una vez, con el botón ocupado y el error a la vista. */
  async function hacer(fn: () => Promise<void>) {
    if (enCurso.current) return
    enCurso.current = true; setOcupado(true); setError('')
    try { await fn() } catch (e) { setError(clean(e)) } finally { enCurso.current = false; setOcupado(false) }
  }

  /** Agregar o ajustar una carpeta: se mira y se muestra la lista de WizardRevision. */
  async function revisar(ruta: string) {
    setPaso('analizando'); setError('')
    try { setAnalysis(await window.paila.analyzeFolder(ruta)); setPaso('revision') } catch (e) { setError(clean(e)); setPaso('lugares') }
  }
  /** La carpeta que eligió la persona, como una tarjeta más y ya tildada: se ve cuánta música tiene antes de empezar. */
  async function sumar(ruta: string) {
    const a = await window.paila.analyzeFolder(ruta)
    setAMano((l) => [{ ruta: a.path, tipo: 'carpeta', temas: a.totals.audio, mas: false, disco: null, rekordbox: false, aMano: true }, ...l.filter((x) => enOrden(x.ruta) !== enOrden(a.path))])
    setElegidas(new Set([a.path])); setPaso('lugares')
  }
  const otraCarpeta = () => hacer(async () => { const p = await window.paila.pickFolder(); if (p) await (primera ? sumar(p) : revisar(p)) })

  /** Agrega las carpetas elegidas con lo que PAILA supone de cada una, y empieza a mirarlas. Solo lee: no cambia ningún archivo. */
  async function agregar(vistas: FolderAnalysis[], quedaronAfuera: string[] = []) {
    onEmpezar?.()
    const mal = [...quedaronAfuera]
    let entraron = 0
    for (const a of vistas) {
      try { const r = await window.paila.addRoot(a.path, reglasDe(a)); entraron++; await window.paila.recienAgregada(r.id, a.dudas) } catch (e) { mal.push(T.noEntro(a.path, clean(e))) }
    }
    if (!entraron) throw new Error(mal.join(' '))
    const ocupada = await window.paila.scanStart()
    setAvisos(ocupada ? [...mal, ocupada] : mal)
  }
  const empezar = () => hacer(async () => {
    const rutas = lugares.filter((l) => marcadas.has(l.ruta)).map((l) => l.ruta)
    if (!rutas.length) return
    if (!primera) { await revisar(rutas[0]); return }
    setPreparando(true); setPaso('mirando')
    try {
      const vistas: FolderAnalysis[] = [], mal: string[] = []
      for (const r of rutas) try { vistas.push(await window.paila.analyzeFolder(r)) } catch (e) { mal.push(T.noEntro(r, clean(e))) }
      if (!vistas.length) throw new Error(mal.join(' '))
      setTotal(vistas.reduce((n, a) => n + a.totals.audio, 0))
      await agregar(vistas, mal)
    } catch (e) { setPaso('lugares'); throw e } finally { setPreparando(false) }
  })
  /** «Todavía no tengo música»: una carpeta nueva y se entra. Si ya tenía algo (PAILA instalada de nuevo), se muestra como una más. */
  const crearVacia = () => hacer(async () => {
    const ruta = await window.paila.carpetaNueva(), a = await window.paila.analyzeFolder(ruta)
    if (a.totals.audio) { await sumar(ruta); return }
    await agregar([a]); onDone()
  })
  const guardar = (reglas: { rel: string; kind: CollectionKind }[]) => hacer(async () => { await window.paila.addRoot(analysis!.path, reglas); await window.paila.scanStart(); onDone() })

  if (paso === 'analizando') return (
    <div className="wizard center">
      <div className="spinner" />
      <p className="lead">{T.mirando}</p>
      <p className="muted">{T.soloLee}</p>
    </div>
  )
  // al ajustar una que ya estaba, si no se deja leer (el disco desenchufado) no hay otra carpeta para elegir: se dice y se vuelve
  if (existing && paso === 'lugares') return (
    <div className="wizard center">
      <p className="lead">{T.noSePudo}</p>
      <Aviso tone="error">{error}</Aviso>
      <span className="row"><Boton onClick={() => void revisar(existing.path)}>{T.deNuevo}</Boton><Boton variant="ghost" onClick={onCancel}>{T.cancelar}</Boton></span>
    </div>
  )
  if (paso === 'revision' && analysis) return <Revision key={analysis.path} analysis={analysis} existing={existing} error={error} guardando={ocupado} onGuardar={guardar} onCancel={onCancel} onOtra={() => { setError(''); setPaso('lugares') }} />
  if (paso === 'mirando' && stats) return <Mirando preparando={preparando} total={total} scan={scan} stats={stats} avisos={avisos} onEntrar={onDone} />
  if (paso === 'sinMusica' || paso === 'otra' || paso === 'napia') return <Salidas cual={paso} error={error} ocupado={ocupado} onCrear={crearVacia} onNapia={() => hacer(async () => { await window.paila.traerNapia() })} onVolver={() => { setError(''); setPaso('lugares') }} />
  return <Lugares primera={primera} encontrada={encontrada} lugares={lugares} elegidas={marcadas} error={error} ocupado={ocupado} onElegir={elegir} onEmpezar={empezar} onOtraCarpeta={otraCarpeta}
    onBuscar={buscar} onSalida={(s) => { setError(''); setPaso(s) }} onCancel={onCancel} traer={primera ? undefined : <TraerDeOtraCompu bienvenida />} />
}
