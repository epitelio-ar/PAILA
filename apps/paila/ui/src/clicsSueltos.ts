// «Clics en cosas que no son botones» (M28, el otro lado de la medida de la etapa 6): `npm run recorrido` ya marca lo que parece
// botón y no hace nada; esto mira lo contrario, con personas de verdad: dónde se toca algo que no es un botón, esperando que haga
// algo. Solo con el modo creador prendido (como el resto de los tropiezos, core/tropiezos.ts), y solo dos casos claros:
//  - algo que tiene la manito del mouse (parece tocable) y no es un control;
//  - insistir: dos o más clics sobre lo mismo en 2 segundos (no un doble clic para elegir texto).
// Se anota la pantalla, qué era (etiqueta, clase y el comienzo de su texto) y cuál de los dos casos; nunca nombres de temas largos
// ni rutas (el texto se corta a 40 letras). Lo junta la revisión diaria de tropiezos.

/** Lo que sí es un control: si el clic cae adentro de uno de estos, no se anota. */
const CONTROL = 'button, a[href], input, select, textarea, label, summary, option, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"], [role="slider"], [role="switch"], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
/** Una misma cosa se anota como mucho una vez por minuto. */
const CADA_MS = 60_000
const INSISTE_MS = 2000
/** Menos que esto entre dos clics es un doble clic (elegir una palabra), no insistir. */
const DOBLE_MS = 350

export interface ClicSuelto { pantalla: string; elemento: string; como: 'parece' | 'insiste' }

/** Cómo se describe el elemento tocado: etiqueta, clases y el comienzo de su texto. */
export function describir(el: Element): string {
  const clases = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : ''
  const texto = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
  return `${el.tagName.toLowerCase()}${clases ? `.${clases}` : ''}${texto ? ` «${texto}»` : ''}`
}

/** ¿Este clic hay que anotarlo? (separado del documento para probarlo: tests/clics-sueltos.test.ts) */
export function juzgarClic(o: { esControl: boolean; manito: boolean; mismoQueAntes: boolean; desdeAntes: number }): ClicSuelto['como'] | null {
  if (o.esControl) return null
  if (o.manito) return 'parece'
  if (o.mismoQueAntes && o.desdeAntes > DOBLE_MS && o.desdeAntes < INSISTE_MS) return 'insiste'
  return null
}

/** Empieza a mirar los clics (devuelve cómo dejar de mirar). `anotar` manda al proceso principal; `pantalla` dice dónde está. */
export function mirarClicsSueltos(pantalla: () => string, anotar: (c: ClicSuelto) => void): () => void {
  let ultimo: { el: Element; at: number } | null = null
  const anotados = new Map<string, number>()
  const alClic = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null
    if (!el || e.button !== 0) return
    const ahora = Date.now()
    const como = juzgarClic({
      esControl: !!el.closest(CONTROL),
      manito: getComputedStyle(el).cursor === 'pointer',
      mismoQueAntes: ultimo?.el === el,
      desdeAntes: ultimo ? ahora - ultimo.at : Infinity,
    })
    ultimo = { el, at: ahora }
    if (!como) return
    const c: ClicSuelto = { pantalla: pantalla(), elemento: describir(el), como }
    const clave = `${c.pantalla}|${c.elemento}|${c.como}`
    if (ahora - (anotados.get(clave) ?? 0) < CADA_MS) return
    anotados.set(clave, ahora)
    anotar(c)
  }
  document.addEventListener('click', alClic, true)
  return () => document.removeEventListener('click', alClic, true)
}
