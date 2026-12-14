// El envoltorio común de los pedidos de la pantalla al proceso principal (etapa 7 de la revisión del código, 12/12/2026):
// `cuidar(canal, fn, …)` devuelve el mismo pedido, pero si falla lo avisa con el nombre del canal y mide cuánto dejó ocupado
// el proceso principal. Nunca cambia lo que el pedido devuelve ni sus errores: la pantalla recibe lo mismo que antes.
// `anotarPedidoFallado` y `anotarPedidoLento` son lo que PAILA y NAPIA le enchufan: van al registro de fallas (fallas.ts).
// Acá queda lo que no depende de Electron; el registro en sí está en apps/<programa>/electron/pedidos.ts.
import { anotarFalla } from './fallas'
import { sinConexion } from './online/http'
import { Cancelado } from './online/ritmo'
import { WaitCancelled } from './oplock'
import type { Medida } from './vigia'

export interface Cuidado {
  /** El pedido falló (tiró o su promesa se rechazó). El error le llega igual a la pantalla. */
  falla?: (canal: string, err: unknown) => void
  /** Cada pedido, al contestar: cuánto corrió de una (traba) y el total. */
  medida?: (m: Medida) => void
  reloj?: () => number
}

const ahora = () => performance.now()
/** Un aviso nunca rompe el pedido. */
const sinRomper = (f: () => void) => { try { f() } catch { /* el registro nunca rompe nada */ } }

/**
 * Envuelve un pedido. Barato: dos lecturas del reloj por pedido y nada más si anda bien. El que llama recibe exactamente lo
 * que devuelve `fn` (la misma promesa, sin encadenar): un error que la pantalla espera le sigue llegando tal cual.
 */
export function cuidar<A extends unknown[], R>(canal: string, fn: (...a: A) => R, c: Cuidado): (...a: A) => R {
  const reloj = c.reloj ?? ahora
  return (...a: A): R => {
    const t0 = reloj()
    let r: R
    try { r = fn(...a) } catch (e) {
      const traba = reloj() - t0
      sinRomper(() => c.medida?.({ canal, traba, total: traba }))
      sinRomper(() => c.falla?.(canal, e))
      throw e
    }
    const traba = reloj() - t0
    if (r && typeof (r as { then?: unknown }).then === 'function') {
      const fin = () => sinRomper(() => c.medida?.({ canal, traba, total: reloj() - t0 }))
      ;(r as unknown as Promise<unknown>).then(fin, (e: unknown) => { fin(); sinRomper(() => c.falla?.(canal, e)) })
    } else sinRomper(() => c.medida?.({ canal, traba, total: traba }))
    return r
  }
}

/** Lo esperable no es una falla: la persona apretó Cancelar, o no hay internet. */
const esperable = (err: unknown) => err instanceof Cancelado || err instanceof WaitCancelled || sinConexion(err)

/**
 * Anota en el registro de fallas un pedido que falló, con su canal (`falla: pedido history:undo`). Con el freno del registro:
 * el mismo error una vez por hora y hasta 5 distintos por canal. También entran los avisos que el pedido le tira a la
 * pantalla a propósito («Elegí primero una carpeta»): no hay cómo distinguirlos de una falla sin tocar cada pedido.
 */
export function anotarPedidoFallado(canal: string, err: unknown): void {
  if (!esperable(err)) anotarFalla(`pedido ${canal}`, err)
}

/**
 * Desde cuánto se anota un pedido lento en el registro (ms que dejó ocupado el proceso principal, sin soltarlo). Medio
 * segundo: la ventana se ve clavada sin duda, en cualquier PC. Es más alto que TRABA_MS (150 ms, vigia.ts), que es para
 * quien desarrolla (tropiezos del modo creador): con ese, el registro de una PC lenta se llenaría de renglones.
 */
export const LENTO_MS = 500
/** Los escalones: un mismo canal deja como mucho un renglón por escalón y por hora. */
const ESCALONES = [10_000, 2_000, LENTO_MS]
const enPalabras = (ms: number) => (ms >= 1000 ? `${ms / 1000} s` : `${ms} ms`)

/**
 * Anota solo los lentos (`falla: pedido lento tags:preview` · «dejó la ventana sin respuesta más de 2 s»). Se mira lo que
 * el pedido corrió de una, no el total: el total de un pedido que abre una ventana de elegir carpeta o que espera un
 * trabajo largo es el tiempo de la persona, no una traba.
 */
export function anotarPedidoLento(m: Medida): void {
  if (m.traba < LENTO_MS) return
  const escalon = ESCALONES.find((e) => m.traba >= e) ?? LENTO_MS
  anotarFalla(`pedido lento ${m.canal}`, `dejó la ventana sin respuesta más de ${enPalabras(escalon)}`)
}
