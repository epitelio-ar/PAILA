// Registro de fallas del núcleo: lo que un `catch` atrapa y deja pasar (un archivo que no se pudo leer, un ajuste guardado
// que vino roto, una fuente de internet que contestó mal) queda anotado con `anotarFalla(dónde, error)` en vez de perderse.
// El núcleo no sabe dónde se guarda: la app enchufa el destino con `fallasHacia` (apps/paila/electron/diagnostic.ts lo manda
// a `errores.log`, que sale en "Exportar diagnóstico" ya sin datos personales). Los hilos aparte (worker_threads) se lo
// pasan solos al proceso principal. Sin ruido: por cada lugar se anotan hasta 5 fallas distintas por hora y después una
// sola línea que dice cuántas más hubo. No es para lo esperable (un corte de internet, Cancelar, un archivo que no tiene el dato).
import { BroadcastChannel, isMainThread } from 'node:worker_threads'

export type DestinoFallas = (donde: string, msg: string) => void

const CANAL = 'paila-fallas'
/** Cuántas fallas distintas del mismo lugar se anotan por hora. */
export const FALLAS_POR_LUGAR = 5
const HORA = 3_600_000

let destino: DestinoFallas | null = null
let escucha: BroadcastChannel | null = null
let salida: BroadcastChannel | null = null
const vistas = new Map<string, { desde: number; msgs: Set<string>; demas: number }>()

const texto = (err: unknown) => (err instanceof Error
  ? `${err.message}${err.stack ? `\n${err.stack.split('\n').slice(1, 5).join('\n')}` : ''}` : String(err))

function entregar(donde: string, msg: string) {
  if (destino) { destino(donde, msg); return }
  if (isMainThread) return // nadie escucha (un test, un script): no se guarda nada
  salida ??= new BroadcastChannel(CANAL)
  salida.unref()
  salida.postMessage({ donde, msg })
}

/**
 * Anota una falla que se atrapó y se dejó pasar. `donde`: qué se estaba haciendo, en pocas palabras y sin nombres de
 * archivos ("leer BPM y tono del archivo"). Nunca tira: si el registro falla, se pierde la nota y nada más.
 */
export function anotarFalla(donde: string, err: unknown, ahora = Date.now()): void {
  try {
    const msg = texto(err)
    let v = vistas.get(donde)
    if (!v || ahora - v.desde >= HORA) {
      if (v?.demas) entregar(donde, `…y ${v.demas} más en la última hora (no se anotaron una por una)`)
      v = { desde: ahora, msgs: new Set(), demas: 0 }
      vistas.set(donde, v)
    }
    const clave = msg.split('\n')[0]
    if (v.msgs.has(clave)) return
    if (v.msgs.size >= FALLAS_POR_LUGAR) { v.demas++; return }
    v.msgs.add(clave)
    entregar(donde, msg)
  } catch { /* el registro nunca rompe nada */ }
}

/** Cuántas fallas se dejaron de anotar por repetidas en esta hora, por lugar (para el diagnóstico y los tests). */
export function fallasCalladas(): Record<string, number> {
  return Object.fromEntries([...vistas].filter(([, v]) => v.demas > 0).map(([k, v]) => [k, v.demas]))
}

/**
 * Enchufa dónde se guardan las fallas (null lo desenchufa y olvida lo visto). En el proceso principal, además escucha
 * las que mandan los hilos aparte.
 */
export function fallasHacia(d: DestinoFallas | null): void {
  destino = d
  escucha?.close()
  escucha = null
  if (!d) { vistas.clear(); return }
  if (!isMainThread) return
  escucha = new BroadcastChannel(CANAL)
  escucha.onmessage = (e: unknown) => {
    const m = (e as { data?: { donde?: unknown; msg?: unknown } }).data
    if (m && typeof m.donde === 'string' && typeof m.msg === 'string') try { destino?.(m.donde, m.msg) } catch { /* el registro nunca rompe nada */ }
  }
  escucha.unref()
}

/**
 * Lee un ajuste guardado como JSON. Si vino roto, lo anota y devuelve `porDefecto` (antes se devolvía vacío en silencio y
 * el próximo guardado pisaba lo que hubiera).
 */
export function leerJson<T>(donde: string, crudo: string | null | undefined, porDefecto: T): T {
  if (crudo == null || crudo === '') return porDefecto
  try { return JSON.parse(crudo) as T } catch (e) { anotarFalla(donde, e); return porDefecto }
}
