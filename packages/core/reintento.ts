// Hasta cuándo prueba sola PAILA algo que falló (24/12: un ZIP roto se abría cada media hora para siempre, y lo que quedaba a medias se
// intentaba 292 veces por día diciendo «en un rato»). Una sola regla para todos: lo que se arregla solo (causas.ts: un programa que tiene tomado
// el archivo, el disco lleno o que no responde, la base ocupada) se prueba muchas veces; lo demás, pocas. Después se deja de insistir, se dice y
// queda un botón. No es para siempre: `Senal` avisa cuando se fue lo que frenaba (lo soltaron, hay lugar) y se prueba una vez más. Dejar de
// insistir no suelta lo anotado: sigue abierto y protegido. La usan sin-terminar.ts, inbox.ts (ZIP) e inboxflow.ts. Tests: tests/reintento.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { esPasajera, type Causa } from './causas'
import { pruebaMover } from './safefs'

/** Cuántas veces se prueba lo que se puede arreglar solo: más o menos una hora de lo que quedó a medias (recoverywatch.ts), ocho de la Bandeja. */
export const VECES_PASAJERO = 16
/** Y lo que falla por otra cosa. */
export const VECES_OTRO = 3

/** Ya falló `veces`, la última por `causa`: ¿se deja de probar sola? Un ZIP con contraseña no va a abrir nunca solo. */
export const seRinde = (causa: Causa, veces: number) => veces >= (esPasajera(causa) ? VECES_PASAJERO : causa === 'clave' ? 1 : VECES_OTRO)

/** Cuánto lugar tiene que haber de más para volver a probar: más o menos lo que pesa un tema. */
const LUGAR = 20 * 1024 * 1024
/** Si se probó por la señal y falló igual, cuánto se espera para creerle otra vez: un programa que toma y suelta no la hace probar sin parar. */
const DESCANSO_MS = 30 * 60_000

/** Los bytes libres del disco de `p` (0 si no se puede saber). */
export const libreEn = (p: string) => { try { const s = fs.statfsSync(p); return s.bavail * s.bsize } catch { return 0 } }

/**
 * Se fue lo que frenaba. Se mira barato y sin cambiar nada, y solo vale el cambio: si ya estaba suelto cuando falló, lo que frena es otra cosa y no
 * dice nada. Lo que no se puede saber sin riesgo de colgarse (un disco que no responde) no tiene señal: se prueba al volver el disco o al abrir.
 */
export class Senal {
  private libre: () => boolean
  private antes: boolean
  private desde: number
  /** `e`: con qué falló. `lugares`: carpetas de los discos en los que se escribe. `porSenal`: este intento ya fue por una señal. */
  constructor(causa: Causa, e: unknown, lugares: (string | null)[], porSenal = false) {
    const { path: a, dest: b, syscall } = ((e as Error)?.cause ?? e ?? {}) as NodeJS.ErrnoException & { dest?: string }
    if (causa === 'tomado') {
      const ps = [a, b].filter((p): p is string => !!p)
      const suelto = (p: string) => {
        if (syscall !== 'open') return !fs.existsSync(p) || pruebaMover(p) === 'libre'
        try { fs.closeSync(fs.openSync(p, 'r')); return true } catch { return false }
      }
      this.libre = () => ps.length > 0 && ps.every(suelto)
    } else if (causa === 'sin-lugar') {
      const ds = [...new Set(lugares.filter((p): p is string => !!p).map((p) => path.resolve(p)))]
      const habia = ds.map(libreEn)
      this.libre = () => ds.some((d, i) => libreEn(d) >= habia[i] + LUGAR)
    } else this.libre = () => false
    this.antes = this.libre()
    this.desde = porSenal ? Date.now() + DESCANSO_MS : 0
  }

  /** ¿Recién ahora se fue lo que frenaba? Dice que sí una sola vez. */
  llego(): boolean {
    if (Date.now() < this.desde) return false
    const antes = this.antes
    this.antes = this.libre()
    return this.antes && !antes
  }
}
