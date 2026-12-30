// El último renglón del Inicio: cuánta cera tiene tu música y lo que propone Arreglar, con los mismos números que Arreglar y sus puertas
// (hooks/useArreglar.ts). Lo que dijiste «Ahora no» o «No me interesa» tampoco sale acá.
import type { ParteArreglar } from '@paila/shared/arreglar-partes'
import { queProponer, quedaAlgo } from '@paila/shared/arreglar-propone'
import type { LibraryStats } from '@paila/shared/tableview'
import type { ScanStatus } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { cuantosDe, paraProponer } from './Arreglar'
import { useDicho } from './arreglarDicho'
import { useArreglar, useMirando } from './hooks/useArreglar'
import { useEstado } from './hooks/useEstado'
import { T } from './Inicio.textos'
import type { PageKey } from './nav'
import { cera, Oreja } from './Oreja'

const DICE: Record<ParteArreglar, (k: number) => string> = { llego: (k) => T.aLlego(k), repetidos: (k) => T.aRepetidos(k), nombres: (k) => T.aNombres(k), carpetas: (k) => T.aCarpetas(k), mal: (k) => T.aMal(k) }

export default function InicioCera({ stats, scan, onGo, onStaged }: { stats: LibraryStats; scan: ScanStatus; onGo: (p: PageKey) => void; onStaged: () => void }) {
  const a = useArreglar('una', onStaged), estado = useEstado(stats), mal = estado?.grupos.sonido.n ?? null, lo = useDicho() // idioma-ok
  const mirando = useMirando(scan, estado, onStaged)
  const p = paraProponer(a, mal), c = cera(stats), propone = p && queProponer(p, lo)
  // lo que propone y, si no es eso, lo que suena mal: es lo que explica la cera
  const dice = !p ? [] : [propone, propone !== 'mal' && mal && !lo.noMeInteresa.includes('mal') ? 'mal' as const : null].filter((x) => x != null).map((x) => DICE[x](cuantosDe(p, x)))
  if (p && !mirando && c.pct != null && !dice.length && !quedaAlgo(p, lo)) dice.push(T.aNada) // sin haber escuchado bastante no se da por hecho
  return (
    <section className="ini-cera">
      <Oreja nivel={c.nivel} /><span><b>{c.titulo}</b>{dice.map((x) => <span key={x} className="muted"> · {x}</span>)}</span>
      <Boton variant="ghost" onClick={() => onGo('arreglar')}>{T.arreglar}</Boton>
    </section>
  )
}
