// NAPIA, los pedidos del Historial: leerlo, sacar una entrada y borrarlo entero (el autor, 15/12: no había cómo; con
// confirmación en la pantalla, y lo bajado no se toca). Lo guarda core/sockseek/tanda.ts; aparte de ipc.ts por su tope de renglones.
// Y cuántas veces NAPIA le sumó una lista terminada: ese número viaja con la tanda (`TandaEstado.historial`) y la pantalla relee el
// historial solo cuando cambia (antes lo releía entero, casi 1 MB, con cada aviso de la tanda: E177, 22/12).
import { historialDeNapia, sacarDelHistorial, sumarAlHistorial, vaciarHistorial } from '@paila/core/sockseek/tanda'
import type { EntradaHistorial } from '@paila/shared/napia'
import { pedido } from './pedidos'

let veces = 0
/** Cuántas veces se le sumó algo al historial desde que abrió NAPIA. */
export const vecesHistorial = () => veces
/** Suma la lista terminada al historial y lo cuenta (si el archivo está tomado, espera al lado: tanda.ts). */
export function sumarContando(archivo: string, e: EntradaHistorial) {
  sumarAlHistorial(archivo, e)
  veces++
}

export function registrarHistorial(archivo: () => string) {
  pedido('napia:historial', () => historialDeNapia(archivo()))
  pedido('napia:sacarDelHistorial', (_e, id: string) => sacarDelHistorial(archivo(), id))
  pedido('napia:vaciarHistorial', () => vaciarHistorial(archivo()))
}
