// NAPIA: «Qué compartís y a quién» (nota del autor, 14/12/2026: «estaría bueno poder ver qué comparto y a quiénes»). Solo lectura:
// arma la lista con lo que ya hay: la carpeta y cuántos temas (NAPIA), lo que sockseek anotó de cada subida terminada
// (--share-log: fecha, tamaño y tema, nunca quién) y los renglones «Upload queued / finished» del registro del servidor (el tema,
// no la persona). Lo que sockseek no informa (el usuario, el avance) sale como null y la pantalla dice «no disponible»: nada se
// inventa. Sin reloj: `ahora` entra por parámetro. Tests: tests/napia-compartido-vista.test.ts.
import { leerSubidas, type Subida } from './compartir'

export interface TemaEnCurso {
  tema: string
  /** sockseek no dice quién se lo está bajando: null (no disponible). */
  usuario: null
  /** ni cuánto va: null (no disponible). */
  avance: null
}

export interface VistaCompartido {
  /** Las carpetas compartidas con cuántos temas (null: todavía contando). Hoy es una sola. */
  carpetas: { ruta: string; temas: number | null; existe: boolean }[]
  /** Subidas empezadas que todavía no terminaron (en cola o subiendo; el servidor no distingue). null: el registro del servidor no está. */
  ahora: TemaEnCurso[] | null
  /** Lo que se llevaron hoy (el día de la PC), lo más nuevo primero. */
  hoy: Subida[]
  hoyTotal: { temas: number; bytes: number }
}

/** Los temas que están en cola o subiendo, según el registro del servidor («Upload queued: x» sin su «finished» ni «ended»). */
export function subiendoDe(registro: string): string[] {
  const en: string[] = []
  for (const l of registro.split(/\r?\n/)) {
    const m = /\[soulseek\] (?:Upload (queued|finished): (.+)|Upload of (.+) ended: .*)$/.exec(l)
    if (!m) continue
    if (m[1] === 'queued') { en.push(m[2]); continue }
    const i = en.indexOf(m[2] ?? m[3]) // «finished» o «ended» (cortada o fallida): ya no está
    if (i >= 0) en.splice(i, 1)
  }
  return en
}

const mismoDia = (a: number, b: number) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate() }

/**
 * Arma la vista. `subidas`: el texto de compartir-subidas.log (null: no se pudo leer); `registro`: el de sockseek-servidor.log, solo si el
 * servidor está prendido (null: no hay). `max`: cuántas subidas de hoy se listan (el total cuenta todas).
 */
export function armarVista(o: { carpeta: string | null; temas: number | null; existe: boolean; subidas: string | null; registro: string | null; ahora: number; max?: number }): VistaCompartido {
  const deHoy = leerSubidas(o.subidas ?? '').filter((s) => mismoDia(s.fecha, o.ahora) && s.fecha <= o.ahora + 60_000).sort((a, b) => b.fecha - a.fecha)
  return {
    carpetas: o.carpeta ? [{ ruta: o.carpeta, temas: o.temas, existe: o.existe }] : [],
    ahora: o.registro == null ? null : subiendoDe(o.registro).map((tema) => ({ tema, usuario: null, avance: null })),
    hoy: deHoy.slice(0, o.max ?? 20),
    hoyTotal: { temas: deHoy.length, bytes: deHoy.reduce((a, s) => a + s.bytes, 0) },
  }
}
