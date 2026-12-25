// Lo que quedó a medias de la vez anterior (corte de luz, cuelgue, cierre forzado) o en un disco que se fue: se resuelve al abrir y con la
// app abierta (core/recovery.ts, core/recoverywatch.ts), y los pedidos del aviso de Inicio: «Probar de nuevo», «Dejar para revisar» y «Entendido».
import path from 'node:path'
import { markSeen, recover, report } from '@paila/core/recovery'
import { dejarParaRevisar } from '@paila/core/recovery-cierre'
import { RecoveryWatch } from '@paila/core/recoverywatch'
import type { Library } from '@paila/core/library'
import type { RecoveryReport } from '@paila/shared/types'
import { pedido } from './pedidos'

export interface RecuperacionDeps { lib: Library; rootPath: (id: number) => string | null; ffmpeg: string; userData: string; send: (canal: string, payload: unknown) => void; /** Lo que se dice si mientras tanto se pide otra cosa. */ revisando: string }

/** Llamar al abrir, antes de escanear, analizar o tocar cualquier archivo: toma el candado, así nada más arranca mientras tanto. */
export function registrarRecuperacion({ lib, rootPath, ffmpeg, userData, send, revisando }: RecuperacionDeps) {
  const bootAt = new Date().toISOString()
  const deps = {
    rootPath, ffmpeg, backupDir: path.join(userData, 'resguardo'),
    // carpetas de trabajo de convertir, achicar y recortar silencios: lo que quede ahí al abrir es de una corrida cortada
    workDirs: [path.join(userData, 'shrink'), path.join(userData, 'convert'), path.join(userData, 'recortes')], inboxWork: path.join(userData, 'inbox-zip'),
  }
  const recovering: Promise<RecoveryReport> = lib.ops.run(revisando, () => recover(lib.db, deps))
    .catch((e) => { console.error('No se pudo revisar el diario:', e); return { items: [], pending: 0 } })
  const watch = new RecoveryWatch(lib.db, { ...deps, lock: lib.ops, onResolved: (r, n) => send('recovery:update', { report: r, resolved: n }) })
  void recovering.then(() => watch.start())
  pedido('recovery:get', async () => { await recovering; return report(lib.db, bootAt) })
  pedido('recovery:retry', async () => { await recovering; await watch.deNuevo(); return report(lib.db, bootAt) })
  pedido('recovery:leave', async (_e, id: number) => { await recovering; await lib.ops.run(revisando, () => dejarParaRevisar(lib.db, [id], rootPath)); return report(lib.db, bootAt) })
  pedido('recovery:seen', async (_e, ids: number[]) => { await recovering; markSeen(lib.db, ids); return report(lib.db, bootAt) })
  return { recovering, watch }
}
