// NAPIA: si algo se rompe al cerrar una lista (un archivo tomado, el disco lleno), la lista igual queda cerrada (E211, 23/12). Antes el
// error se tragaba: la lista seguía «en curso» para siempre, sin mensaje, la tanda no avanzaba y Cortar no la destrababa. Acá se corta
// sockseek si seguía, la lista termina con su problema a la vista, queda en el Historial y en el registro de fallas, y sigue la próxima.
// Cada paso por separado: si uno falla, los demás se hacen igual. Lo llama ipc.ts. Tests: tests/napia-cierre.test.ts.
import { anotarFalla } from '@paila/core/fallas'
import type { Tanda } from '@paila/core/sockseek/tanda'
import type { ResumenLista, TandaItem } from '@paila/shared/napia'
import { causaDe, T } from './ipc.textos'

export interface CierreRoto {
  tanda: Tanda
  item: TandaItem
  /** Corta sockseek, si todavía corría. */
  cortar: () => Promise<unknown> | undefined
  /** La lista deja de estar en marcha; devuelve si la cortaste y si fue «Saltear esta lista». */
  parar: () => { cortada: boolean; saltear: boolean }
  resumen: () => ResumenLista
  anotar: () => void
  /** Cierra el puerto, avisa a la pantalla y sigue con la próxima. */
  seguir: () => void
}

export async function cerrarConError(e: unknown, c: CierreRoto): Promise<void> {
  const paso = async (que: string, fn: () => unknown) => { try { await fn() } catch (x) { anotarFalla(`cerrar una lista de NAPIA: ${que}`, x) } }
  anotarFalla('cerrar una lista de NAPIA', e)
  await paso('cortar sockseek', c.cortar)
  const { cortada, saltear } = c.parar(), problema = { text: T.cierreRoto(causaDe(e)) }
  if (c.item.estado === 'bajando') await paso('terminarla', () => { c.tanda.terminar(c.item.id, { resumen: c.resumen(), cortada, saltear, problema }) })
  else c.item.problema ??= problema.text // ya había terminado: falló algo de lo que se hace después
  if (c.item.estado === 'bajando') c.item.estado = 'frenada'
  await paso('anotarla en el Historial', c.anotar)
  c.seguir()
}
