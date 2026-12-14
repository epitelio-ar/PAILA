// El pedido simple de las cajas de búsqueda de PAILA y de NAPIA (core/buscar.ts, core/sockseek/disco.ts y discografia.ts): una
// dirección, un JSON. A MusicBrainz sale por la fila que comparte todo el programa (un pedido por segundo, también si a la vez
// corre una búsqueda larga) y, si contesta «volvé en un segundo», se le hace caso. Lo demás (Deezer) sale ya: lo espera
// alguien mirando la pantalla, y son pocos pedidos. Todos con tiempo límite.
import { Polite, realFetch, type FetchFn } from './http'
import { servicioDe } from './ritmo'

export function pedirJson(ua: () => string, fetchFn: FetchFn = realFetch): (url: string) => Promise<unknown> {
  return async (url) => {
    const s = servicioDe(url)
    const http = s === 'MusicBrainz'
      ? new Polite(s, undefined, fetchFn, ua(), { ciegos: 0 })
      : new Polite(s ?? 'internet', 0, fetchFn, ua(), { ciegos: 0, dichos: 0 })
    const r = await http.get(url)
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    return r.json()
  }
}
