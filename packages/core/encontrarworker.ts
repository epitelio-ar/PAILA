// Hilo que busca música en UN lugar (core/encontrar-musica.ts), o que pregunta qué discos hay (core/encontrar-discos.ts). Uno por disco: si está
// dormido o no contesta, queda parado este hilo y no la ventana ni los otros discos. Manda lo que va encontrando y, al final, todo.
import fs from 'node:fs'
import { parentPort, workerData } from 'node:worker_threads'
import type { DiscoVisto } from '@paila/shared/musica-encontrada'
import { discosEnchufados } from './encontrar-discos'
import { mirarLugar, type ConQueMirar, type Hallazgo, type PedidoMirar } from './encontrar-musica'

export type TareaEncontrar = { que: 'discos'; tiempo: number } | ({ que: 'mirar' } & PedidoMirar)
export type RespuestaEncontrar = { fin: boolean; hallazgos: Hallazgo[] } | { fin: true; discos: DiscoVisto[] } | { fin: true; error: string }

const t = workerData as TareaEncontrar
/** Para pruebas: PAILA_SLOW_WALK=200 hace lento cada paso, como un disco lento (igual que en core/files.ts). */
const lento = Number(process.env.PAILA_SLOW_WALK) || 0
const leer: ConQueMirar['leer'] = lento ? (d) => { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, lento); return fs.readdirSync(d, { withFileTypes: true }) } : undefined
const mandar = (r: RespuestaEncontrar) => parentPort!.postMessage(r)
try {
  if (t.que === 'discos') mandar({ fin: true, discos: discosEnchufados(t.tiempo) })
  else mandar({ fin: true, hallazgos: mirarLugar(t, { leer, parcial: (hallazgos) => mandar({ fin: false, hallazgos }) }) })
} catch (e) { mandar({ fin: true, error: (e as Error).message }) }
