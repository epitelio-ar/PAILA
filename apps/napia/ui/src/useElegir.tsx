// Bajando (NAPIA): qué tema tiene abiertas sus versiones (ElegirCual.tsx) y los botones de los que esperan que elijas. Mientras baja, el
// primero se abre solo, una vez por lista: así se ve que hay algo para decidir sin buscarlo. Los demás, con «Elegir cuál».
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Boton, Icon } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { TandaEstado } from '@paila/shared/napia'
import ElegirCual from './ElegirCual'
import { claveFila } from './grupos'

const T = textos({
  cual: { es: 'Elegir cuál', en: 'Pick which one' },
  cualTip: { es: 'Mirar qué versiones hay y elegir una', en: 'See which versions there are and pick one' },
  seguir: { es: 'Seguir buscando', en: 'Keep looking' },
  seguirTip: { es: 'Ninguna: buscarlo de otra forma', en: 'None of these: search for it another way' },
  cerrar: { es: 'Cerrar', en: 'Close' },
})

type Tema = { artist: string; title: string; renglones?: number[] }
interface Opciones<X extends Tema> {
  /** Los que se pueden elegir ahora, en el orden en que se ven. */
  temas: X[]
  /** De qué lista es cada uno, cuánto dura lo que se pidió y, si en la pantalla se lee distinto, con qué nombre se pidió. */
  deCual: (t: X) => { lista: string; duration: number | null; pedido?: { artist: string; title: string } | null }
  onElegida: (t: TandaEstado) => void
  onOtraForma: (t: X) => void
  /** Una lista que baja: su primero se abre solo. */
  sola?: string | null
}

export function useElegir<X extends Tema>({ temas, deCual, onElegida, onOtraForma, sola }: Opciones<X>) {
  const [abierta, setAbierta] = useState<string | null>(null)
  const sePudo = useRef<string | null>(null), aMano = useRef(false)
  const primera = temas[0] ? claveFila(temas[0]) : null
  useEffect(() => {
    if (!sola || !primera || sePudo.current === sola) return
    sePudo.current = sola; aMano.current = false; setAbierta(primera)
  }, [sola, primera])
  const abrir = (k: string | null) => { aMano.current = true; setAbierta(k) }
  return {
    accion: (t: X): ReactNode => (abierta === claveFila(t)
      ? <><button type="button" className="link" title={T.seguirTip} onClick={() => { abrir(null); onOtraForma(t) }}>{T.seguir}</button>
        <button type="button" className="fila-tema-icono ver" onClick={() => abrir(null)} title={T.cerrar} aria-label={T.cerrar}><Icon name="close" size={14} /></button></>
      : <Boton variant="ghost" title={T.cualTip} aria-expanded={false} onClick={() => abrir(claveFila(t))}>{T.cual}</Boton>),
    panel: (t: X): ReactNode => {
      if (abierta !== claveFila(t)) return null
      const { lista, duration, pedido } = deCual(t), { artist, title } = pedido ?? t, i = temas.indexOf(t), otra = temas[i + 1] ?? temas[i - 1]
      return <ElegirCual lista={lista} tema={{ artist, title, duration, renglones: t.renglones }} alNoPoder={aMano.current ? undefined : () => setAbierta(null)}
        onElegida={(x) => { abrir(otra ? claveFila(otra) : null); onElegida(x) }} />
    },
    abierta,
  }
}
