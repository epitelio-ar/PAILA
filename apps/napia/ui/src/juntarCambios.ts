// Los cambios de «Cuánto compartir» (Compartir.tsx) se juntan antes de guardarse (E208, 23/12): cada paso de la flechita de la
// velocidad era un pedido al programa, y con treinta seguidos la ventana quedaba trabada. Acá se espera a que la mano se quede quieta,
// sale un solo pedido con lo último de cada cosa y nunca hay dos a la vez. Mientras tanto la pantalla muestra lo que elegiste
// (`borrador`), no lo que contestó un pedido viejo. La espera es solo para los números: un clic que ya es la elección entera (un nivel, la
// casilla) se guarda en el momento, y al cerrar la ventana sale lo que falte. Sin pantalla: tests/napia-compartir-cambios.test.ts.

/** En qué anda: nada para guardar, juntando o guardando, guardado, o no se pudo. */
export type FaseCambios = 'quieto' | 'guardando' | 'guardado' | 'fallo'

/** Cuánto se espera sin cambios nuevos antes de guardar. */
export const QUIETO_MS = 400

export class JuntaCambios<C extends object, R> {
  private juntos: Partial<C> | null = null
  private enViaje: Partial<C> | null = null
  private reloj: ReturnType<typeof setTimeout> | null = null
  fase: FaseCambios = 'quieto'

  /** `mandar`: guarda y contesta cómo quedó; `alLlegar`: lo que contestó; `alCambiar`: hay que volver a dibujar. */
  constructor(private readonly mandar: (c: Partial<C>) => Promise<R>, private readonly alLlegar: (r: R) => void, private readonly alCambiar: () => void, private readonly espera = QUIETO_MS) {}

  /** Lo que elegiste y todavía no volvió guardado (para mostrarlo). */
  get borrador(): Partial<C> { return { ...this.enViaje, ...this.juntos } as Partial<C> }

  pedir(c: Partial<C>) {
    this.juntos = { ...this.juntos, ...c } as Partial<C>
    this.fase = 'guardando'
    if (this.reloj) clearTimeout(this.reloj)
    this.reloj = setTimeout(() => this.ya(), this.espera)
    this.alCambiar()
  }

  /** Guarda ya lo que haya (al salir de la pantalla no se pierde). Con un pedido en viaje, sale apenas vuelva. */
  ya() {
    if (this.reloj) { clearTimeout(this.reloj); this.reloj = null }
    if (this.enViaje || !this.juntos) return
    const c = this.enViaje = this.juntos
    this.juntos = null
    this.mandar(c).then((r) => { this.enViaje = null; this.alLlegar(r); this.fin('guardado') }, () => { this.enViaje = null; this.fin('fallo') })
  }

  /** La ventana se cierra: sale ya, aunque haya otro pedido en viaje (no queda nadie para esperar la respuesta). */
  soltar() {
    if (this.reloj) { clearTimeout(this.reloj); this.reloj = null }
    const c = this.juntos
    this.juntos = null
    if (c) void this.mandar(c).catch(() => {})
  }

  private fin(f: FaseCambios) {
    this.fase = this.juntos ? 'guardando' : f
    this.alCambiar()
    if (this.juntos && !this.reloj) this.ya()
  }
}

/** El número de una casilla, si se puede guardar: a medio escribir («», «1» de «1500») todavía no. */
export function numeroListo(texto: string, min: number, max: number): number | null {
  const v = texto.trim() === '' ? NaN : Number(texto)
  return Number.isFinite(v) && v >= min && v <= max ? Math.round(v) : null
}
