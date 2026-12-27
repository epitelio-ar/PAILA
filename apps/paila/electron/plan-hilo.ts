// El plan de carpetas (core/organizer.ts) calculado en un hilo aparte (core/planworker.ts): con 5.000 temas tarda ~0,7 s y en el
// proceso principal trababa la ventana (Organizar al abrir, Ordenar con cada tilde; medido el 08/12). Si el hilo falla, se
// calcula acá, como antes, y queda anotado en el registro. Lo usan ipc/ordenar.ts e ipc/cleanup.ts.
import path from 'node:path'
import { anotarFalla } from '@paila/core/fallas'
import { Hilo } from '@paila/core/hilo'
import { EjemplosJuntos } from '@paila/core/ejemplos-hilo'
import { marcaBase } from '@paila/core/marca-base'
import type { EjemploCarpeta } from '@paila/core/organizer-ejemplos'
import type { EjemplosJob, PlanJob } from '@paila/core/planworker'
import { movesDeEjemplo } from '@paila/core/revision-armar'
import type { Futuro } from '@paila/core/organizer-futuro'
import { idioma } from '@paila/shared/idioma'
import type { OrganizeOptions, OrganizePlan } from '@paila/shared/types'
import type { Ctx } from './context'

export type PlanEnHilo = (opts: OrganizeOptions, futuro: Futuro, quietos?: Set<number>) => Promise<OrganizePlan>

/** Lo que contesta el hilo; null si falló (se calcula acá, que traba la ventana: por eso se anota). */
const delHilo = <R>(que: string, r: Promise<R | null>) => r.then((x) => { if (x == null) anotarFalla(que, new Error('el hilo se cerró sin contestar')); return x }, (e) => { anotarFalla(que, e); return null })

const raices = (c: Ctx) => Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))

/** Los ejemplos de la pregunta de las carpetas, en el mismo hilo: las tres opciones salen en un solo pedido (core/ejemplos-hilo.ts). */
export function ejemplosEnHilo(c: Ctx): EjemplosJuntos {
  const hilo = new Hilo<EjemplosJob, EjemploCarpeta[][]>(path.join(__dirname, 'plan-worker.js'), false)
  return new EjemplosJuntos(async (ejemplos) => {
    const r = await delHilo('calcular en el hilo los ejemplos de las carpetas', hilo.correr({ file: path.join(c.userData, 'paila.db'), roots: raices(c), idioma: idioma(), ejemplos }))
    return r ?? movesDeEjemplo({ db: c.lib.db, organizer: c.organizer }, ejemplos)
  }, () => `${marcaBase(c.lib.db)}|${Object.keys(raices(c)).join()}`)
}

export function planEnHilo(c: Ctx): PlanEnHilo {
  // sin cortar: cada pedido espera el suyo (Ordenar ya los pone en fila)
  const hilo = new Hilo<PlanJob, OrganizePlan>(path.join(__dirname, 'plan-worker.js'), false)
  return async (opts, futuro, quietos) => {
    const p = await delHilo('calcular en el hilo el plan de carpetas', hilo.correr({ file: path.join(c.userData, 'paila.db'), roots: raices(c), idioma: idioma(), opts, futuro, quietos: quietos && [...quietos] }))
    return p ?? c.organizer.plan(opts, futuro, quietos)
  }
}
