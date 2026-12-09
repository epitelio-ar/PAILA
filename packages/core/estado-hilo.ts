// Del lado del proceso principal: las cuentas pesadas del estado de la colección (internet, carpetas, nombres y tapas) en un hilo aparte
// (core/estadoworker.ts), para no trabar la ventana. Vale solo el último pedido: si se pide otro, el anterior se corta.
import type { GrupoCuenta } from '@paila/shared/types'
import { Hilo } from './hilo'
import type { EstadoJob } from './estadoworker'

export type Pesadas = { internet: GrupoCuenta; carpetas: GrupoCuenta; nombres: GrupoCuenta; tapas: GrupoCuenta }

export class EstadoHilo extends Hilo<EstadoJob, Pesadas> {
  /** Cuenta internet, carpetas, nombres y tapas; null si otro pedido lo cortó. */
  contar(job: EstadoJob) { return this.correr(job) }
}
