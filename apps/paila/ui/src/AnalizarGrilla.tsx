// Analizar la grilla desde donde estés: Temas, un disco, una playlist, el clic derecho y la pantalla Grilla piden lo mismo acá. Primero se
// calcula cuánto tarda; si no hay nada para hacer lo dice, si son más de 20 minutos pregunta, y si no arranca. El avance va en la tira de
// arriba (Tira.tsx), sin cambiar de pantalla. Cómo se analiza no es de acá: packages/core/gridrun.ts.
import { useEffect, useState } from 'react'
import type { GridPlan } from '@paila/shared/types'
import { cant, num, textos } from '@paila/shared/idioma'
import { Boton, Rico, Ventana } from '@paila/diseno'
import type { PageKey } from './nav'
import { avisarError, toast } from './toast'
import { useJob } from './jobs'

const T = textos({
  yaTienen: { es: (k: number) => (k === 1 ? 'Ese tema ya tiene grilla.' : `Los ${num(k)} ya tienen grilla.`), en: (k: number) => (k === 1 ? 'That track already has a beat grid.' : `All ${num(k)} already have a beat grid.`) },
  noSePuede: { es: (k: number) => `${k === 1 ? 'A ese tema no se le puede' : 'A esos temas no se les puede'} analizar la grilla: ${k === 1 ? 'dura' : 'duran'} menos de 20 segundos o no se ${k === 1 ? 'puede' : 'pueden'} leer.`, en: (k: number) => `The beat grid can't be analyzed for ${k === 1 ? 'that track' : 'those tracks'}: under 20 seconds long, or unreadable.` },
  titulo: { es: (k: number) => `Analizar la grilla de ${cant(k, 'tema', 'temas')}`, en: (k: number) => `Analyze the beat grid of ${cant(k, 'track', 'tracks')}` },
  tarda: {
    es: (t: string) => `Son **${t}**: conviene dejar la compu enchufada. Mientras tanto podés seguir usando PAILA; el análisis de calidad espera.`,
    en: (t: string) => `That is **${t}**: it is best to leave your computer plugged in. You can keep using PAILA meanwhile; the quality analysis waits.`,
  },
  si: { es: 'Sí, analizar', en: 'Yes, analyze' },
  no: { es: 'No', en: 'No' },
  otraTanda: { es: 'Ya se está analizando otra grilla: cuando termine, se puede con estos.', en: 'Another beat grid is being analyzed: once it finishes, you can do these.' },
})

/** Desde cuánto se pregunta antes de arrancar (segundos). */
const PREGUNTAR = 20 * 60
/** Lo que tarda, corto: «30 s», «12 min», «2,5 h». */
export const tardanza = (s: number) => (s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${num(s / 3600, { maximumFractionDigits: 1 })} h`)
/** Los que faltan analizar de un plan. */
export const paraAnalizar = (p: GridPlan) => p.tracks - p.already

export interface PedidoGrilla { ids: number[]; /** Cómo se llaman, para el título del avance: «Migajas», «el disco Fuerza natural», «5 temas elegidos». */ nombre: string; /** También los que ya tienen la de PAILA. */ rehacer?: boolean; /** También los que tienen la de Rekordbox o Serato. */ deOtros?: boolean }

let preguntar: ((p: GridPlan) => Promise<boolean>) | null = null
let andando = false

/** Analiza la grilla de estos temas. Contesta si arrancó (false: no había nada para hacer, dijo que no, o ya hay otra andando). */
export async function analizarGrilla({ ids, nombre, rehacer = false, deOtros = false }: PedidoGrilla): Promise<boolean> {
  if (!ids.length) return false
  if (andando) { toast(T.otraTanda, 'info'); return false }
  const pedido = { ids, nombre }
  try {
    const plan = await window.paila.gridPlan(pedido, rehacer, deOtros)
    if (!paraAnalizar(plan)) { toast(plan.tracks ? T.yaTienen(plan.tracks) : T.noSePuede(ids.length), 'info'); return false }
    if (plan.seconds > PREGUNTAR && !(await preguntar?.(plan))) return false
    // contesta al terminar: el avance se ve en la tira de arriba
    void window.paila.gridRun(pedido, rehacer, deOtros).catch(avisarError)
    return true
  } catch (e) { avisarError(e); return false }
}

/** Cuánto tarda analizar estos temas (null: todavía no se sabe, o hay otra tanda andando: dos tiempos a la vez se confundían). */
export function usePlanGrilla(ids: number[], rehacer = false, deOtros = false): GridPlan | null {
  const corriendo = useJob('grid')?.running ?? false
  const [plan, setPlan] = useState<{ de: number[]; p: GridPlan } | null>(null)
  useEffect(() => {
    if (corriendo || !ids.length) { setPlan(null); return }
    let vivo = true
    // un respiro: tildando seguido se calcula una sola vez
    const t = setTimeout(() => { window.paila.gridPlan({ ids, nombre: '' }, rehacer, deOtros).then((p) => { if (vivo) setPlan({ de: ids, p }) }, avisarError) }, 200)
    return () => { vivo = false; clearTimeout(t) }
  }, [ids, rehacer, deOtros, corriendo])
  return plan && plan.de === ids && !corriendo ? plan.p : null
}

const FALTAN = 'paila:grilla-faltan'
/** Abre la pantalla Grilla con los que no la tienen (y, si ya estaba abierta en otra cosa, vuelve a esos). */
export function irAGrilla() {
  window.dispatchEvent(new CustomEvent<PageKey>('paila:ir-a', { detail: 'grilla' }))
  window.dispatchEvent(new Event(FALTAN))
}
export function alPedirFaltan(f: () => void) { window.addEventListener(FALTAN, f); return () => window.removeEventListener(FALTAN, f) }

const ID = 'pregunta-grilla' // idioma-ok (el id del título)
/** La pregunta antes de una tanda larga; App.tsx la pone una vez. */
export default function PreguntaGrilla() {
  const [q, setQ] = useState<{ plan: GridPlan; contestar: (si: boolean) => void } | null>(null)
  andando = useJob('grid')?.running ?? false
  useEffect(() => { preguntar = (plan) => new Promise((ok) => setQ({ plan, contestar: (si) => { setQ(null); ok(si) } })); return () => { preguntar = null } }, [])
  if (!q) return null
  return (
    <Ventana onClose={() => q.contestar(false)} titulo={ID}>
      <h3 id={ID}>{T.titulo(paraAnalizar(q.plan))}</h3>
      <p><Rico texto={T.tarda(tardanza(q.plan.seconds))} /></p>
      <div className="actionrow"><Boton onClick={() => q.contestar(true)}>{T.si}</Boton><Boton variant="ghost" onClick={() => q.contestar(false)}>{T.no}</Boton></div>
    </Ventana>
  )
}
