// NAPIA, los pedidos del Historial: leerlo, sacar una entrada y borrarlo entero (el autor, 15/12: no había cómo; con
// confirmación en la pantalla, y lo bajado no se toca). Lo guarda core/sockseek/tanda.ts; aparte de ipc.ts por su tope de renglones.
import { leerHistorial, sacarDelHistorial, vaciarHistorial } from '@paila/core/sockseek/tanda'
import { pedido } from './pedidos'

export function registrarHistorial(archivo: () => string) {
  pedido('napia:historial', () => leerHistorial(archivo()))
  pedido('napia:sacarDelHistorial', (_e, id: string) => sacarDelHistorial(archivo(), id))
  pedido('napia:vaciarHistorial', () => vaciarHistorial(archivo()))
}
