// El avance de un Aplicar, contado por el motor: cuántos cambios de cada tipo ya terminaron, el archivo de ahora y el total (el mismo
// número que muestra la ventana: shared/aplicar-cuenta.ts). Antes el motor solo avisaba «archivo tal de tantos» (la papelera, nada
// hasta terminar; los nombres y las tapas, por archivo aunque tuviera varios cambios) y la pantalla deducía el paso con cuentas. Acá
// cada paso de core/aplicar.ts dice qué renglones terminó y si se hicieron: nada se estima. No decide nada: solo mira y avisa.
// Test: tests/aplicar-avance.test.ts.
import { avanceEnCero, tipoDe, type AvanceTipo, type TipoAplicar } from '@paila/shared/aplicar-cuenta'

export interface Avance { done: number; total: number; current: string; errors: number; tipos?: AvanceTipo[] }
interface Fila { id: number; fileId: number; field?: string }

export class Marcha {
  private tipos: AvanceTipo[]
  private falta = new Map<number, { tipo: TipoAplicar; fileId: number }>()
  private total: number
  private actual = ''
  /** `viejos`: lo que la pantalla mandó y ya no era lo que mostraba. Cuenta en el total (es lo que decía el botón) y ya terminó sin hacerse. */
  constructor(filas: Fila[], viejos: { field?: string; fileId: number }[] = [], private avisar?: (p: Avance) => void) {
    this.tipos = avanceEnCero([...filas, ...viejos])
    this.total = filas.length + viejos.length
    for (const f of filas) this.falta.set(f.id, { tipo: tipoDe(f.field), fileId: f.fileId })
    for (const f of viejos) this.sumar(tipoDe(f.field), false)
  }
  /** El archivo que se está tocando ahora. */
  ahora(rel: string) { this.actual = rel; this.emitir() }
  /** Esos renglones terminaron: se hicieron (`bien`) o no. El que ya había terminado no se cuenta de nuevo. */
  listo(ids: number[], bien: boolean) {
    let hubo = false
    for (const id of ids) {
      const f = this.falta.get(id)
      if (!f) continue
      this.falta.delete(id); hubo = true
      this.sumar(f.tipo, bien)
    }
    if (hubo) this.emitir()
  }
  /** De esos temas, los renglones que faltan (los de un tema que fue a la papelera salen con él). */
  deTemas(fileIds: number[]): number[] { const t = new Set(fileIds); return [...this.falta].filter(([, f]) => t.has(f.fileId)).map(([id]) => id) }
  /**
   * Para los pasos que mueven archivos (ops/run.ts, `onStep`: avisa ANTES de cada uno): cuando empieza el siguiente, el anterior ya
   * terminó, y no se pudo si en el medio subieron los errores. El último lo cierra el paso, con su resultado.
   */
  porArchivo<S extends { src?: string | null }>(idDe: (step: S) => number | undefined) {
    let antes: number | undefined, errores = 0
    return (_done: number, _total: number, step: S, errors: number) => {
      const id = idDe(step)
      if (id !== antes) { if (antes != null) this.listo([antes], errors === errores); antes = id; errores = errors }
      this.ahora(step.src ?? '')
    }
  }
  estado(): Avance {
    const no = this.tipos.reduce((a, t) => a + t.no, 0)
    return { done: this.tipos.reduce((a, t) => a + t.hechos, no), total: this.total, current: this.actual, errors: no, tipos: this.tipos.map((t) => ({ ...t })) }
  }
  private sumar(tipo: TipoAplicar, bien: boolean) { const t = this.tipos.find((x) => x.tipo === tipo); if (t) t[bien ? 'hechos' : 'no']++ }
  private emitir() { this.avisar?.(this.estado()) }
}
