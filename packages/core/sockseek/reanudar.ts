// NAPIA: una cola frenada por la conexión sigue sola (el autor, 08/12; el 05/12 tres colas quedaron frenadas con casi mil temas
// sin bajar cada una y nadie las volvió a arrancar). Si la lista terminó con un problema de conexión (Soulseek no deja entrar, se
// cortó internet, el router trabado, no se conecta con nadie), la tanda queda frenada como siempre, pero vuelve a probar sola al
// rato: 1, 2, 5, 10 y después cada 30 minutos (el castigo de Soulseek por buscar de más dura 30). Lo que no es de conexión (la
// cuenta, la contraseña, "te echaron" porque la misma cuenta está abierta en otro lado) no se reintenta: probar de nuevo sola
// echaría al otro programa. Cortar a mano o arrancar a mano cancela la espera. Puro salvo el reloj. Tests: tests/napia-relevo.test.ts.
import type { ProblemKind } from '@paila/shared/napia'

export const ESPERAS = [60_000, 120_000, 300_000, 600_000, 1_800_000]
const DE_CONEXION: ProblemKind[] = ['caido', 'login', 'noConecta', 'routerTrabado']
export const esDeConexion = (k: ProblemKind | null | undefined) => !!k && DE_CONEXION.includes(k)

export class Reanudar {
  private n = 0
  private timer: ReturnType<typeof setTimeout> | null = null
  constructor(private readonly esperas: number[] = ESPERAS) {}

  /** Terminó una lista. Con un problema de conexión, programa `seguir` y devuelve en cuántos ms; si no, vuelve a cero (null). */
  tras(kind: ProblemKind | null | undefined, seguir: () => void): number | null {
    this.cancelar()
    if (!esDeConexion(kind)) { this.n = 0; return null }
    const ms = this.esperas[Math.min(this.n++, this.esperas.length - 1)]
    this.timer = setTimeout(() => { this.timer = null; seguir() }, ms)
    this.timer.unref?.()
    return ms
  }

  /** Cortaste o arrancaste a mano: ya no sigue sola. */
  cancelar() { if (this.timer) { clearTimeout(this.timer); this.timer = null } }
  get esperando() { return !!this.timer }
}
