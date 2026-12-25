// Lo que rodea a cada operación que escribe o mueve archivos (el `withPaused` de main.ts, ya con el candado de operaciones tomado):
// pausa el análisis, hace que suelten los temas los dos que los tienen abiertos por su cuenta (mpv con «Alta fidelidad» y el ffmpeg del
// sonido del scratch), espera a que terminen las lecturas en curso y, termine bien o mal la operación, deja todo como estaba.
// Está aparte de main.ts para poder probarlo sin Electron (tests/tramo-enchufe.test.ts).
import type { Ctx } from './context'

export interface AnalisisEnPausa {
  /** Pausa el análisis hasta llamar a lo que devuelve (libraryjob.ts `hold`). */
  hold(): () => void
  /** Se cumple cuando los temas que ya se estaban leyendo terminaron y soltaron sus archivos (con tope: libraryjob.ts `idle`). */
  idle(): Promise<unknown>
}

/** Corre `fn` con los archivos sueltos. Si alguno de los que tienen que soltar falla, la operación sigue igual. */
export async function conTodoSuelto<T>(c: Pick<Ctx, 'soltarReproductor' | 'soltarTramo'>, analisis: AnalisisEnPausa, fn: () => T | Promise<T>): Promise<T> {
  const release = analisis.hold()
  const volver = await c.soltarReproductor?.().catch(() => null) // bit perfect: mpv suelta el tema que suena y lo retoma
  const tramos = await c.soltarTramo?.().catch(() => null) // el sonido del scratch: ffmpeg suelta el tema y no saca más hasta el final
  try { await analisis.idle(); return await fn() } finally { release(); tramos?.(); await volver?.().catch(() => null) }
}
