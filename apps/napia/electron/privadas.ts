// NAPIA: lo privado de PAILA que nunca se comparte (--share-exclude: la lista compartir-fuera.txt con las carpetas marcadas
// Inéditos, Producción y Excluir). sockseek la lee una sola vez, al prender el servidor: por eso el motor lleva su huella
// (correr.ts, motorDe) y, si en PAILA se marca algo privado con NAPIA prendida, `vigilarPrivadas` lo ve en menos de 30 s
// (con la ventana abierta o en la bandeja), pone la pausa (no se sube nada mientras tanto: lo privado manda) y rearma el
// servidor en cuanto no tenga un trabajo andando (una bajada o una consulta de la red). También recuerda qué lista recibió cada servidor, para que
// «Lo que compartís» (compartidos.ts) muestre lo que sockseek comparte de verdad y no lo de ahora (D215, tercera revisión).
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { appDataDe } from '@paila/shared/appdata'
import { pailaDbCandidates, privadasDePaila } from '@paila/core/sockseek/paila'
import { rutasPrivadas } from '@paila/core/sockseek/compartir'
import { rearmarServidor, servidorSockseek } from './correr'

/** La lista que lee sockseek (--share-exclude). */
export const fuera = () => path.join(app.getPath('userData'), 'compartir-fuera.txt')
export const dbPaila = () => pailaDbCandidates(appDataDe(app), process.env.PORTABLE_EXECUTABLE_DIR, process.env.PAILA_USER_DATA)
/** Las rutas privadas de ahora, de la base de PAILA, ordenadas (otro orden del SELECT no tiene que dar otra huella y un reinicio de
 *  más). null: la base está pero no se pudo leer. */
export const privadas = (): string[] | null => { const r = privadasDePaila(dbPaila()); return r && rutasPrivadas(r).sort() }
/** Lo mismo, pero si la base no se lee (PAILA la tiene tomada un momento) prueba tres veces más antes de darla por perdida. */
export async function privadasConPaciencia(espera = 300): Promise<string[] | null> {
  for (let i = 0; ; i++) {
    const r = privadas()
    if (r || i === 3) return r
    await new Promise((ok) => setTimeout(ok, espera))
  }
}

/** Escribe la lista (`r`: las rutas, o null) y devuelve dónde. Si la base no se pudo leer, la borra: sockseek no encuentra la lista
 *  y no comparte nada. */
export function escribirFuera(r: string[] | null = privadas()): string {
  try { if (r) fs.writeFileSync(fuera(), r.join('\n') + '\n'); else fs.rmSync(fuera(), { force: true }) } catch { /* sin permiso: sockseek no la lee y no comparte nada */ }
  return fuera()
}

/** La huella de un texto de la lista; «sin»: no hay archivo (sockseek no comparte nada). */
export const huellaDe = (texto: string | null) => (texto == null ? 'sin' : crypto.createHash('sha256').update(texto).digest('hex').slice(0, 16))
/** Lo que dice cada huella (las rutas, como las lee sockseek: un renglón por ruta; null: sin archivo). */
const leidas = new Map<string, string[] | null>()
/** Las rutas de un texto como las lee sockseek (ReadAllLines, sin renglones vacíos, sin espacios a los lados). */
export const rutasDe = (texto: string | null) => (texto == null ? null : texto.split(/\r?\n/).map((l) => l.trim()).filter(Boolean))

/** La huella del archivo tal como está ahora (lo que va a leer el próximo servidor), y lo anota para después. */
export function huellaFuera(): string {
  let t: string | null = null
  try { t = fs.readFileSync(fuera(), 'utf8') } catch { /* no está: nada */ }
  const h = huellaDe(t)
  leidas.set(h, rutasDe(t))
  return h
}

/**
 * Lo privado que recibió el servidor prendido. undefined: no hay uno prendido con lista (apagado, o un sockseek que no la
 * entiende): vale lo de ahora. null: lo prendió sin la lista (no se comparte nada).
 */
export function fueraDelServidor(): string[] | null | undefined {
  const m = servidorSockseek().prendido?.motor
  return m?.fuera && leidas.has(m.fuera) ? leidas.get(m.fuera)! : undefined
}

/** Hay privados nuevos que el servidor prendido todavía no tomó: 'pronto' (en la próxima vuelta) o 'al-terminar' (tiene un trabajo andando:
 *  una bajada o una consulta de «Ver qué hay en la red»; no se rearma hasta que termine). */
export type Pendiente = 'pronto' | 'al-terminar' | null
let pendiente = false
export const privadoPendiente = () => pendiente
export const CADA = 30_000

/**
 * Cada `cada` ms (y cuando se llama a lo que devuelve): si el servidor prendido comparte con una lista distinta de la de ahora,
 * pausa las subidas (`pausa`, que mira privadoPendiente) y lo rearma (correr.ts, rearmarServidor). Con un trabajo andando no lo
 * corta: la pausa sigue hasta que termine y la vuelta siguiente lo rearma. Al rearmar se cortan las subidas que estaban en pausa:
 * quien bajaba lo vuelve a pedir y lo encuentra solo si no es privado.
 */
export function vigilarPrivadas(pausa: () => void, cada = CADA): () => Promise<Pendiente> {
  let andando: Promise<Pendiente> | null = null
  const poner = (p: boolean) => { if (pendiente !== p) { pendiente = p; pausa() } }
  const mirar = async (): Promise<Pendiente> => {
    if (!servidorSockseek().prendido?.motor.fuera) { poner(false); return null }
    escribirFuera(await privadasConPaciencia())
    const h = huellaFuera(), p = servidorSockseek().prendido
    if (!p?.motor.fuera || h === p.motor.fuera) { poner(false); return null }
    poner(true)
    await rearmarServidor(h)
    const q = servidorSockseek().prendido
    if (q?.motor.fuera === h) { poner(false); return null }
    return q?.ocupado ? 'al-terminar' : 'pronto'
  }
  const una = () => (andando ??= mirar().catch(() => null).finally(() => { andando = null }))
  const t = setInterval(() => void una(), cada)
  t.unref?.()
  return una
}

/** Si lo de ahora y lo del servidor prendido difieren, cuándo se iguala (para la pantalla; no escribe nada). */
export function pendienteAhora(ahora: string[] | null): Pendiente {
  const p = servidorSockseek().prendido
  if (!p?.motor.fuera) return null
  if (huellaDe(ahora ? ahora.join('\n') + '\n' : null) === p.motor.fuera) return null
  return p.ocupado ? 'al-terminar' : 'pronto'
}
