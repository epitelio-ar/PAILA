// Lo que el espectrograma de la ficha suma mientras suena ESE mismo tema en el reproductor: una línea vertical que avanza marcando
// dónde va, y el clic en cualquier punto que salta ahí. Si suena otro tema (o ninguno) no hay línea ni clic. Las cuentas: shared/linea-espectro.ts.
import type { MouseEvent } from 'react'
import { spectroPieces } from '@paila/shared/trackinfo'
import { posicionDeLinea, segundoDeClic, type Pedazo } from '@paila/shared/linea-espectro'
import { textos } from '@paila/shared/idioma'
import { saltarSi, useSonando, useSuena } from './sonando'

const T = textos({
  saltar: { es: 'Clic para saltar a ese punto del tema', en: 'Click to jump to that point in the track' },
})

/** La línea que avanza (solo se dibuja si este tema suena); se redibuja unas veces por segundo, por eso es un componente aparte. */
function Linea({ duracion, pedazos }: { duracion: number; pedazos: Pedazo[] | null }) {
  const s = useSonando()
  const l = posicionDeLinea(true, s.segundo, s.total || duracion, pedazos)
  return l == null ? null : <div className={`espectro-sonando${l.dibujado ? '' : ' entre'}`} style={{ left: `${l.fraccion * 100}%` }} />
}

/** Para el contenedor del espectrograma: la clase, el clic y el título, más la línea para poner adentro. */
export function useEspectroSonando(id: number, duracion: number | null) {
  const suena = useSuena(id)
  const pedazos = duracion ? spectroPieces(duracion) : null // un tema largo se dibuja con pedazos repartidos
  const activo = suena && !!duracion
  const alClic = (e: MouseEvent<HTMLElement>) => {
    if (!activo) return
    const r = e.currentTarget.getBoundingClientRect()
    const s = segundoDeClic(e.clientX - r.left, r.width, duracion!, pedazos)
    if (s != null) saltarSi(id, s)
  }
  return { clase: activo ? ' suena' : '', alClic, titulo: activo ? T.saltar : undefined, linea: activo ? <Linea duracion={duracion!} pedazos={pedazos} /> : null }
}
