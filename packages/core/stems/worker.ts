// Proceso de Separar voz: recibe un tema, avisa el avance y contesta cuando terminó (stems/correr.ts). En la app es un proceso
// de Electron aparte con prioridad baja (apps/paila/electron/separar.ts); en los tests, un hilo. El modelo queda cargado
// entre un tema y otro mientras el proceso siga abierto. También corre "Probar la placa de video" (stems/placa.ts), en otro proceso igual.
import { parentPort } from 'node:worker_threads'
import { loadModelo, separarArchivo, type StemsJob, type StemsModel } from './correr'
import { MODELO_DE } from './modelo'
import { probarPlaca, type PlacaIn, type PlacaOut } from './placa'
import { esIdioma, ponerIdioma } from '@paila/shared/idioma'

export type StemsIn = { type: 'separar'; id: number; job: StemsJob } | { type: 'cortar' } | PlacaIn
export type StemsOut = { type: 'avance'; id: number; done: number; total: number } | { type: 'listo'; id: number; seconds: number } | { type: 'error'; id: number; error: string } | PlacaOut

const elegido = process.env.PAILA_IDIOMA_PROCESO
if (esIdioma(elegido)) ponerIdioma(elegido)

let model: { key: string; run: StemsModel } | null = null
let cortar = false

async function handle(m: StemsIn, reply: (r: StemsOut) => void) {
  if (m.type === 'cortar') { cortar = true; return }
  if (m.type === 'placa') return probarPlaca(m, reply)
  cortar = false
  try {
    // un modelo cargado por vez: al cambiar de modelo se suelta el otro (Separar voz y en 4 usan el mismo, SCNet)
    const key = `${MODELO_DE[m.job.modo]}|${m.job.dir}|${m.job.threads}`
    if (model?.key !== key) { const viejo = model; model = null; await viejo?.run.soltar?.(); model = { key, run: await loadModelo(m.job.dir, m.job.modo, m.job.threads) } }
    const r = await separarArchivo(m.job, model.run, { onChunk: (done, total) => reply({ type: 'avance', id: m.id, done, total }), cancelled: () => cortar })
    reply({ type: 'listo', id: m.id, seconds: r.seconds })
  } catch (e) {
    reply({ type: 'error', id: m.id, error: (e as Error).message })
  }
}

// Proceso de Electron (utilityProcess): los mensajes llegan envueltos en `data`.
const electronPort = (process as unknown as { parentPort?: { on(ev: 'message', cb: (e: { data: StemsIn }) => void): void; postMessage(m: unknown): void } }).parentPort

if (parentPort) parentPort.on('message', (m: StemsIn) => void handle(m, (r) => parentPort!.postMessage(r)))
else if (electronPort) electronPort.on('message', (e) => void handle(e.data, (r) => electronPort.postMessage(r)))
else process.on('message', (m: StemsIn) => void handle(m, (r) => process.send?.(r)))
