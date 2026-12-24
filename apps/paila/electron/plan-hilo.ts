// El plan de carpetas (core/organizer.ts) calculado en un hilo aparte (core/planworker.ts): con 5.000 temas tarda ~0,7 s y en el
// proceso principal trababa la ventana (Organizar al abrir, Ordenar con cada tilde; medido el 08/12). Si el hilo falla, se
// calcula acá, como antes. Lo usan ipc/ordenar.ts e ipc/cleanup.ts.
import path from 'node:path'
import { Hilo } from '@paila/core/hilo'
import type { PlanJob } from '@paila/core/planworker'
import type { Futuro } from '@paila/core/organizer-futuro'
import { idioma } from '@paila/shared/idioma'
import type { OrganizeOptions, OrganizePlan } from '@paila/shared/types'
import type { Ctx } from './context'

export type PlanEnHilo = (opts: OrganizeOptions, futuro: Futuro, quietos?: Set<number>) => Promise<OrganizePlan>

export function planEnHilo(c: Ctx): PlanEnHilo {
  // sin cortar: cada pedido espera el suyo (Ordenar ya los pone en fila)
  const hilo = new Hilo<PlanJob, OrganizePlan>(path.join(__dirname, 'plan-worker.js'), false)
  return async (opts, futuro, quietos) => {
    const roots = Object.fromEntries(c.lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    const p = await hilo.correr({ file: path.join(c.userData, 'paila.db'), roots, idioma: idioma(), opts, futuro, quietos: quietos && [...quietos] }).catch(() => null)
    return p ?? c.organizer.plan(opts, futuro, quietos)
  }
}
