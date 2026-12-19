// El registro de uso, del lado de la pantalla (PAILA y NAPIA, solo con el modo creador; los tipos y la limpieza en
// @paila/shared/uso). Cada clic se anota con lo tocado, el control que lo recibió y cuánto había que bajar para llegar; el scroll,
// por tramos: una caja que se mueve y se queda quieta un segundo es un tramo, con de dónde arrancó, hasta dónde llegó y dónde quedó.
// Con eso, `npm run uso` (core/uso.ts) dice dónde se insistió, qué no era un botón y dónde hubo que bajar o ir y volver.
// Antes era solo «clics sueltos» (M28, 14/12: lo que tiene la manito y no es control, o insistir sobre lo mismo); ese caso sigue
// marcado en `como` y va también a los tropiezos.
import type { ClicUso, EventoUso } from '@paila/shared/uso'

/** Lo que sí es un control: si el clic cae adentro de uno de estos, no es un clic suelto. */
const CONTROL = 'button, a[href], input, select, textarea, label, summary, option, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="menuitem"], [role="option"], [role="slider"], [role="switch"], [contenteditable="true"], [tabindex]:not([tabindex="-1"]), [data-tocable]'
const INSISTE_MS = 2000
/** Menos que esto entre dos clics es un doble clic (elegir una palabra), no insistir. */
const DOBLE_MS = 350
/** Un tramo de scroll termina cuando la caja queda quieta esto. */
const QUIETO_MS = 1000
/** Menos que esto no es un tramo (un roce de la rueda). */
const MINIMO_PX = 24
/** Un scroll que llega más de esto después de la rueda, una tecla o el mouse lo hizo la app (ir arriba al cambiar de sección), no la persona. */
const MANO_MS = 600

/** Cómo se describe un elemento: etiqueta, clases y, si se pide, el comienzo de su texto (40 letras). */
export function describir(el: Element, conTexto = true): string {
  const clases = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3).join('.') : ''
  const texto = conTexto ? (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40) : ''
  return `${el.tagName.toLowerCase()}${clases ? `.${clases}` : ''}${texto ? ` «${texto}»` : ''}`
}

/** ¿Es un clic suelto? (separado del documento para probarlo: tests/uso.test.ts) */
export function juzgarClic(o: { esControl: boolean; manito: boolean; mismoQueAntes: boolean; desdeAntes: number }): ClicUso['como'] | null {
  if (o.esControl) return null
  if (o.manito) return 'parece'
  if (o.mismoQueAntes && o.desdeAntes > DOBLE_MS && o.desdeAntes < INSISTE_MS) return 'insiste'
  return null
}

const cajaDe = (t: EventTarget | null): Element | null => (t instanceof Document ? t.scrollingElement : t instanceof Element ? t : null)

/** Cuánto están bajadas las cajas con scroll que contienen a `el` (y la página). */
function bajadoDe(el: Element): number {
  let n = 0
  for (let p: Element | null = el.parentElement; p; p = p.parentElement) n += p.scrollTop
  return n
}

/** Empieza a mirar (devuelve cómo dejar de mirar). `pantalla` dice dónde está; `anotar` lo manda al proceso principal. */
export function mirarUso(pantalla: () => string, anotar: (e: EventoUso) => void): () => void {
  let ultimo: { el: Element; at: number } | null = null
  const alClic = (e: MouseEvent) => {
    const el = e.target instanceof Element ? e.target : null
    if (!el || e.button !== 0) return
    const ahora = Date.now()
    const control = el.closest(CONTROL)
    const como = juzgarClic({ esControl: !!control, manito: getComputedStyle(el).cursor === 'pointer', mismoQueAntes: ultimo?.el === el, desdeAntes: ultimo ? ahora - ultimo.at : Infinity })
    ultimo = { el, at: ahora }
    const bajado = bajadoDe(el)
    anotar({ tipo: 'clic', pantalla: pantalla(), elemento: describir(el), control: control ? describir(control) : null, ...(como ? { como } : {}),
      bajado, y: Math.round(el.getBoundingClientRect().top + bajado), alto: window.innerHeight })
  }
  // la última posición de cada caja (para saber de dónde arranca el tramo siguiente) y los tramos abiertos
  const quieta = new WeakMap<Element, number>()
  const tramos = new Map<Element, { desde: number; max: number; min: number; inicio: number; pantalla: string; timer: ReturnType<typeof setTimeout> | null }>()
  const cerrar = (caja: Element) => {
    const t = tramos.get(caja)
    if (!t) return
    tramos.delete(caja)
    const fin = caja.scrollTop
    quieta.set(caja, fin)
    if (t.max - t.min < MINIMO_PX) return
    anotar({ tipo: 'scroll', pantalla: t.pantalla, donde: describir(caja, false), desde: Math.round(t.desde), max: Math.round(t.max), min: Math.round(t.min), fin: Math.round(fin),
      rango: Math.round(caja.scrollHeight - caja.clientHeight), alto: Math.round(caja.clientHeight), ms: Date.now() - t.inicio })
  }
  let mano = 0
  const conMano = () => { mano = Date.now() }
  const MANOS = ['wheel', 'keydown', 'pointerdown', 'touchmove'] as const
  const alScroll = (e: Event) => {
    const caja = cajaDe(e.target)
    if (!caja) return
    const y = caja.scrollTop
    let t = tramos.get(caja)
    if (!t && Date.now() - mano > MANO_MS) { quieta.set(caja, y); return }
    if (!t) { const desde = quieta.get(caja) ?? 0; t = { desde, max: Math.max(desde, y), min: Math.min(desde, y), inicio: Date.now(), pantalla: pantalla(), timer: null }; tramos.set(caja, t) }
    t.max = Math.max(t.max, y); t.min = Math.min(t.min, y)
    if (t.timer) clearTimeout(t.timer)
    t.timer = setTimeout(() => cerrar(caja), QUIETO_MS)
  }
  document.addEventListener('click', alClic, true)
  document.addEventListener('scroll', alScroll, { capture: true, passive: true })
  for (const m of MANOS) document.addEventListener(m, conMano, { capture: true, passive: true })
  return () => {
    for (const m of MANOS) document.removeEventListener(m, conMano, true)
    document.removeEventListener('click', alClic, true)
    document.removeEventListener('scroll', alScroll, true)
    for (const [caja, t] of tramos) { if (t.timer) clearTimeout(t.timer); cerrar(caja) }
  }
}
