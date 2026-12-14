// Adónde se lleva la música (Llevar): pendrive, celular, reproductores de la compu o servidor. Desde la pasada de diseño del 13/12 (P7)
// los destinos son renglones de la barra lateral, no pestañas adentro de la pantalla; «Otra compu» también es un renglón (va a
// Configuración → Pasar a otra compu). La barra y la pantalla comparten el destino elegido por acá (se recuerda el último).
import { useEffect, useState } from 'react'

export type Destino = 'auto' | 'celular' | 'pc' | 'servidor'
export const DESTINOS: readonly Destino[] = ['auto', 'celular', 'pc', 'servidor']
const ULTIMA = 'paila.llevar.ultima'
const EVENTO = 'paila:llevar-destino'

export const destinoGuardado = (): Destino => {
  try { const t = localStorage.getItem(ULTIMA); return DESTINOS.includes(t as Destino) ? t as Destino : 'auto' } catch { return 'auto' }
}
export function elegirDestino(d: Destino) {
  try { localStorage.setItem(ULTIMA, d) } catch { /* sin almacenamiento: vale hasta cerrar */ }
  window.dispatchEvent(new CustomEvent<Destino>(EVENTO, { detail: d }))
}
export function useDestino(inicial?: Destino): Destino {
  const [d, setD] = useState<Destino>(() => inicial ?? destinoGuardado())
  useEffect(() => {
    const f = (e: Event) => setD((e as CustomEvent<Destino>).detail)
    window.addEventListener(EVENTO, f)
    return () => window.removeEventListener(EVENTO, f)
  }, [])
  return d
}
