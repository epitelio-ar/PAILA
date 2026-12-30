// «Cómo está tu colección», al pie de Arreglar (antes, arriba del Inicio): la oreja con su termómetro y las notas, y cada parte con sus
// problemas, ver cuáles son, dejar algo como está o volver a contarlo (Estado.tsx).
import { GRADE_HELP, GRADES, type ProblemKey } from './problems'
import type { LibraryStats } from '@paila/shared/tableview'
import type { Partes } from '@paila/shared/arreglar-partes'
import type { ScanStatus } from '@paila/shared/types'
import { minimoParaVeredicto, oreja } from '@paila/shared/oreja'
import { NOTA_DESDE_FABRICA, notasMalas } from '@paila/shared/nota-mala'
import { cant, textos } from '@paila/shared/idioma'
import { Boton, Caja, Nota } from '@paila/diseno'
import Estado from './Estado'
import { n } from './format'
import { useEstado } from './hooks/useEstado'
import type { PageKey } from './nav'
import Termometro from './Termometro'

const T = textos({
  calidad: { es: (k: number) => `La calidad de tu música · ${cant(k, 'tema', 'temas')}`, en: (k: number) => `How your music sounds · ${cant(k, 'track', 'tracks')}` },
  escucha: { es: 'PAILA escucha cada tema para saber su calidad real.', en: 'PAILA listens to every track to find out its real quality.' },
  pocos: { es: (min: number) => `La oreja aparece cuando lleve ${cant(min, 'tema', 'temas')}: con menos, el veredicto no sería justo.`, en: (min: number) => `The verdict shows up at ${cant(min, 'track', 'tracks')}: with fewer, it wouldn't be fair.` },
  temasPorNota: { es: 'Temas por nota', en: 'Tracks by grade' },
  notaTip: { es: (g: string, k: number, ayuda: string) => `${g}: ${cant(k, 'tema', 'temas')}. ${ayuda}`, en: (g: string, k: number, ayuda: string) => `${g}: ${cant(k, 'track', 'tracks')}. ${ayuda}` },
  peores: { es: 'Las peores:', en: 'The worst:' },
  verCuales: { es: 'Ver cuáles', en: 'See which' },
})

export default function ComoEsta({ stats, scan, partes, enDiscos, onGo, onProblem, onRevisar }: { stats: LibraryStats; scan: ScanStatus; /** Las de Arreglar: las carpetas dicen acá los mismos números que sus puertas. */ partes: Partes | null; /** Los temas que esperan con su disco. */ enDiscos: number; onGo: (p: PageKey) => void; onProblem: (k: ProblemKey) => void; onRevisar: () => void }) {
  const estado = useEstado(stats), m = stats.music, o = oreja(m.byGrade), min = minimoParaVeredicto(m.total)
  const malas = notasMalas(estado?.notaDesde ?? NOTA_DESDE_FABRICA), peores = malas.reduce((a, g) => a + (m.byGrade[g] ?? 0), 0)
  return (
    <div className="como-esta">
      {estado && <Estado e={estado} stats={stats} onGo={onGo} onProblem={onProblem} onRevisar={onRevisar} scan={scan} partes={partes} enDiscos={enDiscos} />}
      <Caja className="como-suena" pad head={<span className="rotulo">{T.calidad(m.total)}</span>}>
        {o.limpieza == null || o.analizados < min ? <p className="muted">{T.escucha} {T.pocos(min)}</p> : (<>
          <Termometro limpieza={o.limpieza} nivel={o.nivel} analizados={o.analizados} analizando={scan.running && scan.job === 'analysis'} />
          <div className="ley-notas" role="img" aria-label={T.temasPorNota}>{GRADES.map((g) => <span key={g} title={T.notaTip(g, m.byGrade[g] || 0, GRADE_HELP[g])}><Nota grade={g} /> {n(m.byGrade[g] || 0)}</span>)}</div>
          {peores > 0 && <div className="como-peores">{T.peores} {malas.map((g) => <Nota key={g} grade={g} />)}<Boton size="sm" variant="ghost" onClick={() => onProblem('low')}>{T.verCuales}</Boton></div>}
        </>)}
      </Caja>
    </div>
  )
}
