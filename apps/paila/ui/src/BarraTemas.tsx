// Lo que se hace con los temas elegidos en Temas, una playlist y un disco, sin salir de ahí: la barra de abajo (BarraElegidos.tsx) con sus
// botones. «Más» es el mismo menú del clic derecho, para todos los elegidos (MenuTema.tsx).
import { Boton } from '@paila/diseno'
import { num, textos } from '@paila/shared/idioma'
import { analizarGrilla, paraAnalizar, tardanza, usePlanGrilla } from './AnalizarGrilla'
import BarraElegidos from './BarraElegidos'
import { copiarA, T as TC } from './copiarA'
import { bytes, minutos } from './format'
import type { UsoElegidos } from './hooks/useElegidos'
import { mejorarConNapia } from './napiaMejorar'
import { menuDebajo } from './pedidosTema'
import { useProfile } from './profile'
import { T as TA } from './temaAcciones'

const T = textos({
  sinGrilla: { es: (k: number) => `${num(k)} sin grilla`, en: (k: number) => `${num(k)} with no beat grid` },
  aPlaylist: { es: 'A una playlist', en: 'To a playlist' },
  aPlaylistTip: { es: 'Agregarlos a una playlist que ya tengas', en: 'Add them to a playlist you already have' },
  napia: { es: 'Con NAPIA', en: 'With NAPIA' },
  napiaTip: {
    es: 'Buscar una copia mejor de cada uno: abre NAPIA con estos temas y solo se queda con las claramente mejores. Lo que baje llega a la Bandeja.',
    en: 'Look for a better copy of each one: it opens NAPIA with these tracks and only keeps the clearly better ones. What it downloads reaches the Inbox.',
  },
  mas: { es: 'Más', en: 'More' },
  masTip: { es: 'Escucharlos, la cola, editar sus datos juntos y las herramientas', en: 'Play them, the queue, edit their details together and the tools' },
})

const NADA: number[] = []

export default function BarraTemas({ elegidos }: { elegidos: UsoElegidos }) {
  const { lista, cuantos, ocultos, suma, soltar } = elegidos, { djTools } = useProfile()
  const plan = usePlanGrilla(djTools ? lista : NADA), faltan = plan ? paraAnalizar(plan) : null
  if (!cuantos) return null
  return (
    <BarraElegidos cuantos={cuantos} ocultos={ocultos} dato={suma.temas ? [faltan ? T.sinGrilla(faltan) : '', minutos(suma.segundos), bytes(suma.bytes)].filter(Boolean).join(' · ') : ''} onSoltar={soltar}>
      {/* con todos ya analizados no se ofrece; el tiempo, cuando se sabe */}
      {djTools && faltan !== 0 && <Boton title={TA.grillaTip} onClick={() => void analizarGrilla({ ids: lista, nombre: TA.elegidos(cuantos) })}>{TA.grilla}{plan && ` · ${tardanza(plan.seconds)}`}</Boton>}
      <Boton variant="ghost" title={T.aPlaylistTip} onClick={(e) => menuDebajo(e.currentTarget, lista, 'barra', 'playlist')}>{T.aPlaylist}</Boton>
      <Boton variant="ghost" title={TC.copiarATip} onClick={() => copiarA({ tipo: 'estos', ids: lista })}>{TC.copiarA}</Boton>
      <Boton variant="ghost" title={T.napiaTip} onClick={() => void mejorarConNapia(lista)}>{T.napia}</Boton>
      <Boton variant="ghost" title={T.masTip} aria-haspopup="menu" onClick={(e) => menuDebajo(e.currentTarget, lista, 'barra')}>{T.mas}</Boton>
    </BarraElegidos>
  )
}
