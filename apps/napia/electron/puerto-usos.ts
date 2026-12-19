// NAPIA: el puerto que se le pide abrir al router lo usan la lista que baja (ipc.ts) y compartir (segundo-plano.ts), y es el mismo
// mapeo en el router. Quien termina lo cierra solo si nadie más lo está usando: si no, al terminar una bajada se cerraba el puerto
// de compartir (E39, 18/12/2026: compartiendo con la ventana cerrada nadie le pedía al router que abriera el puerto).
const usos = new Set<string>()

/** Cuánto dura el pedido al router (segundos) y cada cuánto se renueva (ms). */
export const LEASE = 3600, RENOVAR = 20 * 60_000

export const usarPuerto = (quien: string) => { usos.add(quien) }
/** Deja de usarlo; true: nadie más lo usa (quien llama lo cierra). */
export const soltarPuerto = (quien: string) => { usos.delete(quien); return usos.size === 0 }
/** ¿Alguien lo tiene abierto? (la prueba del puerto no lo cierra si lo está usando otro). */
export const puertoEnUso = () => usos.size > 0
