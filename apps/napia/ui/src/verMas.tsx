// Las listas largas de NAPIA: se dibuja una parte y al pie está «Ver los N que siguen», así una lista de 2.000 temas no traba la
// ventana y ningún tema queda sin poder verse. Lo usan Bajando, la lista antes de bajar, un disco o playlist abiertos y lo que faltó.
import { useState } from 'react'
import { num, textos } from '@paila/shared/idioma'

const T = textos({
  ver: { es: (k: number, quedan: number): string => (k < quedan ? `Ver ${num(k)} más (quedan ${num(quedan)})` : k === 1 ? 'Ver el que sigue' : `Ver los ${num(k)} que siguen`), en: (k: number, quedan: number): string => (k < quedan ? `See ${num(k)} more (${num(quedan)} left)` : k === 1 ? 'See the next one' : `See the next ${num(k)}`) },
})

/** De a cuántos se muestran (`paso`) y el botón para seguir (null si ya están todos). */
export function useVerMas(total: number, paso: number) {
  const [tope, setTope] = useState(paso)
  const quedan = total - tope
  return { tope, mas: quedan > 0 ? <p className="ver-mas"><button type="button" className="link" onClick={() => setTope(tope + paso)}>{T.ver(Math.min(paso, quedan), quedan)}</button></p> : null }
}
