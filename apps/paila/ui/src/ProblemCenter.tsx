// Los problemas que PAILA encontró en tu Música (calidad falsa, sin tags, formatos que no se leen…), cada uno con su arreglo a un
// clic (que lleva a la vista previa: nada se aplica solo). Hasta el 12/12 era una pantalla aparte, el «Centro de problemas»; ahora
// cada renglón de «Cómo está tu colección» (Estado.tsx, en el Inicio) se abre y muestra los suyos: un solo lugar dice qué anda mal
// (el autor, D190; cierra M2). Qué problema va en qué renglón: FILA_DE.
import { useMemo } from 'react'
import type { LibraryStats } from '@paila/shared/tableview'
import { Boton, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { Icon, type IconName } from './icons'
import { PROBLEMS, type Problem, type ProblemKey } from './problems'
import type { ClaveEstado } from './Estado.lista'
import { espacioEn } from './Space'
import { bytes, n } from './format'
import type { PageKey } from './nav'
import { useProfile } from './profile'
import { T as TG } from './grilla.textos'
import { pedirGrillaFaltan } from './grillaPedida'

const T = textos({
  lista: { es: 'Mejorar calidad', en: 'Improve quality' },
  original: { es: 'Buscar el original', en: 'Look for the original' },
  arreglar: { es: 'Nombres y tags', en: 'Names and tags' },
  convertir: { es: 'Convertir…', en: 'Convert…' },
  recortar: { es: 'Recortar…', en: 'Trim…' },
  verTemas: { es: (x: string) => `Ver los temas: ${x}`, en: (x: string) => `See the tracks: ${x}` },
  solo: { es: 'Ver los temas', en: 'See the tracks' },
})

/** `prep`: lo que se deja listo antes de ir (por ejemplo, tildar la casilla de la Lista que los muestra). */
interface Arreglo { page: PageKey; cta: string; prep?: () => Promise<unknown> }
interface Estilo { icon: IconName; tone: 'error' | 'atencion' | 'info' }

/** Qué pantalla arregla cada problema (los que no tienen arreglo propio solo se pueden mirar en la tabla). */
const ARREGLO: Partial<Record<ProblemKey, Arreglo>> = {
  fake_lossless: { page: 'wishlist', cta: T.lista },
  upscaled: { page: 'wishlist', cta: T.lista },
  fake_hires: { page: 'wishlist', cta: T.lista },
  low: { page: 'wishlist', cta: T.lista },
  // son B: en la Lista entran solo con su casilla (destildada de fábrica), así que se tilda antes de ir
  mp3like: { page: 'wishlist', cta: T.original, prep: async () => window.paila.wanted({ ...(await window.paila.wantedCriteria()), mp3like: true }) },
  no_tags: { page: 'tidy', cta: T.arreglar },
  // sin las herramientas para DJ, a Espacio → Formatos difíciles (convertir no es solo de DJ: el autor, 05/12)
  rekordbox: { page: 'rekordbox', cta: T.convertir },
  silence: { page: 'silencios', cta: T.recortar },
  // la misma sección «Grilla y cues» de Programas de DJ, con los de tu Música sin grilla ya elegidos (grillaPedida.ts)
  no_grid: { page: 'rekordbox', cta: TG.calcularGrilla, prep: async () => pedirGrillaFaltan() },
}
const ESTILO: Record<ProblemKey, Estilo> = {
  fake_lossless: { icon: 'alert', tone: 'error' }, fake_hires: { icon: 'alert', tone: 'atencion' }, upscaled: { icon: 'alert', tone: 'atencion' },
  low: { icon: 'down', tone: 'atencion' }, as_recorded: { icon: 'info', tone: 'info' }, mp3like: { icon: 'info', tone: 'info' }, damaged: { icon: 'alert', tone: 'error' },
  no_tags: { icon: 'wand', tone: 'atencion' }, missing: { icon: 'search', tone: 'info' }, rekordbox: { icon: 'headphones', tone: 'atencion' },
  bpm_doubtful: { icon: 'activity', tone: 'info' }, silence: { icon: 'info', tone: 'info' }, fake_stereo: { icon: 'info', tone: 'info' }, no_grid: { icon: 'headphones', tone: 'info' },
}
/** Los problemas que solo le importan a quien usa las herramientas para DJ: sin ellas no se ven (hallazgo 9). */
export const PROBLEMAS_DJ: ReadonlySet<ProblemKey> = new Set<ProblemKey>(['bpm_doubtful', 'no_grid'])
const COLOR = { error: 'var(--error)', atencion: 'var(--atencion)', info: 'var(--info)' }
const FONDO = { error: 'var(--error-suave)', atencion: 'var(--atencion-suave)', info: 'var(--info-suave)' }

/** Un renglón de «Cómo está tu colección»: los del estado (Estado.lista.ts) y «Espacio», que no es un pendiente. */
export type FilaInicio = ClaveEstado | 'espacio'

/** En qué renglón del Inicio se ve cada problema. Sonido junta todo lo que PAILA notó al escuchar; lo que no se pudo leer o medir
 * va con el Análisis, y los formatos que casi nada lee, con Espacio (ahí se convierten). */
export const FILA_DE: Record<ProblemKey, FilaInicio> = {
  fake_lossless: 'sonido', as_recorded: 'sonido', mp3like: 'sonido', upscaled: 'sonido', fake_hires: 'sonido', low: 'sonido', fake_stereo: 'sonido', silence: 'sonido',
  damaged: 'escuchar', missing: 'escuchar', bpm_doubtful: 'escuchar', no_grid: 'escuchar', no_tags: 'nombres', rekordbox: 'espacio',
}

export type ProblemaContado = Problem & { count: number; bytes: number }
/** Los problemas con casos de un renglón, del que tiene más al que tiene menos (sin las herramientas para DJ, sin los de DJ). */
export function problemasDe(fila: FilaInicio, stats: LibraryStats, djTools: boolean): ProblemaContado[] {
  return PROBLEMS.filter((p) => FILA_DE[p.key] === fila && (djTools || !PROBLEMAS_DJ.has(p.key)))
    .map((p) => ({ ...p, ...stats.music.problems[p.key] })).filter((p) => p.count > 0).sort((a, b) => b.count - a.count)
}

/** Los problemas de un renglón, cada uno con «ver los temas» (toda la fila) y el botón que lo arregla. */
export default function Problemas({ fila, stats, onProblem, onGo }: { fila: FilaInicio; stats: LibraryStats; onProblem: (k: ProblemKey) => void; onGo: (p: PageKey) => void }) {
  const { djTools } = useProfile()
  const grupos = useMemo(() => problemasDe(fila, stats, djTools), [fila, stats, djTools])
  if (!grupos.length) return null
  return (
    <div className="grupos-problemas en-estado">
      {grupos.map((g) => {
        const e = ESTILO[g.key]
        const fix: Arreglo | undefined = g.key === 'rekordbox' && !djTools ? { page: 'space', cta: T.convertir, prep: async () => espacioEn('formatos') } : ARREGLO[g.key]
        return (
          <div key={g.key} className="grupo-problema una-linea clicable" role="button" tabIndex={0} title={`${T.verTemas(g.label)}. ${g.help}`}
            onClick={() => onProblem(g.key)} onKeyDown={(ev) => { if (ev.key === 'Enter' && ev.target === ev.currentTarget) onProblem(g.key) }}>
            <div className="gp-ico" style={{ background: FONDO[e.tone], color: COLOR[e.tone] }}><Icon name={e.icon} size={15} /></div>
            <div className="gp-texto">
              <div className="gp-titulo"><b className="num">{n(g.count)}</b> {g.label} <Info tip={g.help} /> <span className="muted small num">· {bytes(g.bytes)}</span></div>
            </div>
            <div className="gp-acciones">
              <Boton size="sm" variant="ghost" onClick={(ev) => { ev.stopPropagation(); onProblem(g.key) }}>{T.solo}</Boton>
              {fix && <Boton size="sm" onClick={async (ev) => { ev.stopPropagation(); try { await fix.prep?.() } finally { onGo(fix.page) } }}>{fix.cta}</Boton>}
            </div>
          </div>
        )
      })}
    </div>
  )
}
