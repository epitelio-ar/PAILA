// NAPIA, «Elegir cuál» (E185): los dos pedidos de la pantalla. Mirar qué versiones hay de un tema pasa por la misma fila de consultas de «Ver
// qué hay en la red» (red.ts): de a una, con la pausa y el cupo de Soulseek (D208), y lo mirado hace menos de 10 minutos no se vuelve a
// buscar. Elegir una la suma a la tanda, primera en la fila (core/sockseek/versiones.ts): lo que está bajando no se corta.
import type { Tanda } from '@paila/core/sockseek/tanda'
import { dirigirElegidos, idDe, sumarElegida, versionesDe } from '@paila/core/sockseek/versiones'
import type { Candidato } from '@paila/core/sockseek/mirado'
import type { NapiaOptions, TandaEstado, TandaItem, TrackProgress } from '@paila/shared/napia'
import { yaNoSirve } from '@paila/shared/napia-en-curso'
import type { Elegido, ElegirApi } from '@paila/shared/napia-versiones'
import { pedido } from './pedidos'
import { colaDeLaRed } from './red'

/** Lo elegido que después no sirvió (esa persona ya no lo tenía, o era trucho; lo que se cortó, no): no se vuelve a ofrecer mientras NAPIA siga abierta. */
const seFueron = new Set<string>()
type Filas = { artist: string; title: string; elegido?: Elegido | null }[]
/** Con qué opciones se baja una lista de la tanda: con lo elegido a mano, la calidad pedida ya no manda. */
export { elegidaEsOtra, opcionesDeElegida } from '@paila/core/sockseek/versiones'
/** Cómo baja lo elegido (ipc.ts): cada tema derecho a su archivo, sin vueltas ni otra búsqueda. Para las demás listas, nada cambia. */
export const comoSeBaja = (item: TandaItem, filas: Filas) => (item.eleccion ? { dirigir: dirigirElegidos(filas), formas: [], rebuscar: { espera: 0, veces: 0 }, porBusqueda: 1 } : {})
/** Terminó: lo elegido que no sirvió no se ofrece de nuevo. */
export function anotarLasQueNo(filas: Filas, tracks: TrackProgress[]) {
  for (const t of tracks) if (yaNoSirve(t)) { const e = filas.find((f) => f.artist === t.artist && f.title === t.title)?.elegido; if (e) seFueron.add(idDe(e)) }
}

export function registrarElegir(o: { opciones: () => NapiaOptions; tanda: Tanda; cambia: (fn: () => void) => TandaEstado }) {
  // lo que se mostró: se elige de ahí aunque la respuesta ya no valga (si esa persona se fue, se dice después)
  const mostrados = new Map<string, Candidato>()
  const versiones: ElegirApi['versiones'] = async (tema, deNuevo) => {
    const cola = colaDeLaRed(), texto = (tema.artist ? `${tema.artist} - ${tema.title}` : tema.title).trim().slice(0, 200)
    if (!cola) return { error: 'sinRespuesta' }
    const r = await cola.ver(texto, { deNuevo: !!deNuevo })
    if ('error' in r) return r
    const { calidad, notaMinima } = o.opciones(), cands = cola.candidatos(texto)
    for (const c of cands) mostrados.set(idDe(c), c)
    return { versiones: versionesDe(cands, { ...tema, calidad, nota: notaMinima }, seFueron), cuando: r.cuando }
  }
  pedido('napia:versiones', (_e, tema: Parameters<ElegirApi['versiones']>[0], deNuevo?: boolean) => versiones(tema, deNuevo))
  pedido('napia:elegirVersion', (_e, lista: string, tema: Parameters<ElegirApi['elegirVersion']>[1], id: string) => o.cambia(() => {
    const c = mostrados.get(id)
    if (!c || !sumarElegida(o.tanda, lista, tema, c)) throw new Error('elegirVersion') // la pantalla dice que no se pudo elegir
  }))
}
