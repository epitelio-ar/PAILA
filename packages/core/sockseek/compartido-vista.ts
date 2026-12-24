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
  /** Cuándo lo pidieron (la hora del registro; null si el renglón no la trae). */
  desde: number | null
  /**
   * Lo pidieron hace más de `ESPERA` y no terminó: casi seguro no empezó (quien lo pidió no se pudo conectar o se fue). El servidor no
   * avisa eso: se ve aparte, para no decir «se están bajando de vos» durante horas (el autor, 18/12: «Move Your Body», toda una tarde).
   */
  esperando: boolean
}

/** Pasado este tiempo, un pedido sin terminar ya no cuenta como «subiendo ahora» (un FLAC grande a 50 KB/s tarda ~13 min). */
export const ESPERA = 20 * 60_000

export interface VistaCompartido {
  /** Las carpetas compartidas con cuántos temas (null: todavía contando). Hoy es una sola. */
  carpetas: { ruta: string; temas: number | null; existe: boolean }[]
  /** Subidas empezadas que todavía no terminaron (en cola o subiendo; el servidor no distingue). null: el registro del servidor no está. */
  ahora: TemaEnCurso[] | null
  /** Lo que se llevaron hoy (el día de la PC), lo más nuevo primero. */
  hoy: Subida[]
  hoyTotal: { temas: number; bytes: number }
}

/** La hora local de un renglón del registro («2026-12-17 14:39:44 [info] …»); null si no la trae. */
const horaDe = (l: string): number | null => {
  const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d)/.exec(l)
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : null
}

/** Los temas que están en cola o subiendo, según el registro del servidor («Upload queued: x» sin su «finished» ni «ended»). */
export function pedidosDe(registro: string): { tema: string; desde: number | null }[] {
  const en: { tema: string; desde: number | null }[] = []
  for (const l of registro.split(/\r?\n/)) {
    const m = /\[soulseek\] (?:Upload (queued|finished): (.+)|Upload of (.+) ended: .*)$/.exec(l)
    if (!m) continue
    if (m[1] === 'queued') { en.push({ tema: m[2], desde: horaDe(l) }); continue }
    const i = en.findIndex((x) => x.tema === (m[2] ?? m[3])) // «finished» o «ended» (cortada o fallida): ya no está
    if (i >= 0) en.splice(i, 1)
  }
  return en
}
export const subiendoDe = (registro: string): string[] => pedidosDe(registro).map((x) => x.tema)

/** El principio y el final del día de la PC de `ahora` (se calcula una vez: el registro puede tener 100.000 renglones). */
const diaDe = (ahora: number) => { const d = new Date(ahora); return [new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime()] }

/**
 * Arma la vista. `subidas`: el texto de compartir-subidas.log, o ya leído (null: no se pudo leer); `registro`: el de sockseek-servidor.log, solo si el
 * servidor está prendido (null: no hay; el archivo queda de la vez anterior y no dice nada de ahora). `max`: cuántas subidas de hoy se listan (el total cuenta todas).
 */
export function armarVista(o: { carpeta: string | null; temas: number | null; existe: boolean; subidas: string | Subida[] | null; registro: string | null; ahora: number; max?: number }): VistaCompartido {
  const [desde, hasta] = diaDe(o.ahora)
  const deHoy = (Array.isArray(o.subidas) ? o.subidas : leerSubidas(o.subidas ?? '')).filter((s) => s.fecha >= desde && s.fecha < hasta && s.fecha <= o.ahora + 60_000).sort((a, b) => b.fecha - a.fecha)
  return {
    carpetas: o.carpeta ? [{ ruta: o.carpeta, temas: o.temas, existe: o.existe }] : [],
    ahora: o.registro == null ? null : pedidosDe(o.registro).map(({ tema, desde }) => ({ tema, usuario: null, avance: null, desde, esperando: desde != null && o.ahora - desde > ESPERA })),
    hoy: deHoy.slice(0, o.max ?? 20),
    hoyTotal: { temas: deHoy.length, bytes: deHoy.reduce((a, s) => a + s.bytes, 0) },
  }
}
