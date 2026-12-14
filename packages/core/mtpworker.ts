// Hilo del puente del celular (core/mtp-hilo.ts): acá vive el `MtpBridge` (el PowerShell que habla con el Shell de Windows), para que
// lo que espera a Windows (arrancar PowerShell, listar, copiar) no deje parada la ventana. Recibe pedidos y contesta cada uno.
import { parentPort, workerData } from 'node:worker_threads'
import { ponerIdioma } from '@paila/shared/idioma'
import { MtpBridge } from './mtp'
import type { MtpJob } from './mtp-hilo'

export interface MtpMensaje { id: number; op: 'devices' | 'copy' | 'stat' | 'close'; args: unknown[] }
export type MtpRespuesta = { id: number; ok: true; data: unknown } | { id: number; ok: false; error: string }

ponerIdioma((workerData as MtpJob).idioma)
const puente = new MtpBridge()
parentPort!.on('message', (m: MtpMensaje) => {
  if (m.op === 'close') { puente.close(); return }
  const f = puente[m.op] as (...a: unknown[]) => Promise<unknown>
  f.apply(puente, m.args).then(
    (data) => parentPort!.postMessage({ id: m.id, ok: true, data } satisfies MtpRespuesta),
    (e: Error) => parentPort!.postMessage({ id: m.id, ok: false, error: e.message } satisfies MtpRespuesta),
  )
})
