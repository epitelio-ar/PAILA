// Lo último que armó Ordenar (ipc/ordenar.ts), con la marca de la base de después de armar: si nada cambió desde entonces, armar de
// nuevo da lo mismo y entrar otra vez a Ordenar no espera los nombres y las carpetas (6,6 s la segunda vez; banco de velocidad del
// 14/12). La marca la da quien lo usa (core/marca-base.ts, más las carpetas conectadas y el idioma). Tests: tests/velocidad-14-12.test.ts.

export class UltimoArmado<P> {
  private g: { marca: string; at: number; plan: P } | null = null
  /** `vigencia`: a lo sumo cuánto vale (por lo que la base no ve, como un archivo tocado desde afuera sin escanear). */
  constructor(private marca: () => string, private vigencia = 10 * 60_000, private ahora: () => number = Date.now) {}

  /** El plan de lo último armado si nada cambió desde entonces y no venció; null si hay que armar. */
  vigente(): { plan: P } | null {
    return this.g && this.g.marca === this.marca() && this.ahora() - this.g.at < this.vigencia ? { plan: this.g.plan } : null
  }

  /** Recién armado: se anota con la marca de ahora (lo que escribió armar no cuenta como un cambio). */
  anotar(plan: P) { this.g = { marca: this.marca(), at: this.ahora(), plan } }

  /** Una escritura que no cambia lo que se arma (la marca de «ya ordenaste»): si lo armado valía antes, sigue valiendo. */
  sinCambiar(escribir: () => void) {
    const antes = this.marca()
    escribir()
    if (this.g?.marca === antes) this.g.marca = this.marca()
  }
}
