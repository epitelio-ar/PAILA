// Un doble clic en una fila vale por la fila que se tocó PRIMERO (se prende una vez, en main.tsx). El primer clic puede mover la pantalla
// (abre la ficha, sale un cartel) y entonces el segundo cae en otra cosa: hacías doble clic en un tema y sonaba el de al lado (26/12).
// Acá, si el segundo toque cae afuera de esa fila, no le llega a nadie, y el doble clic se le entrega a la fila, esté donde esté. Si ya no
// está, no pasa nada: nunca vale por otra. No se mete con nada más: dos toques en un botón son dos toques (quitar varios seguidos con la X).
// Qué es una fila lo dice ella misma: el doble clic se pone con `{...alDobleClic(f)}`, que la deja marcada. Test: tests/doble-toque.test.ts.

/** Lo que responde a un toque por sí mismo. */
const CONTROL = 'button, a, input, select, textarea, label, summary, [role="button"], [role="link"], [role="tab"], [role="menuitem"], [role="option"], [role="checkbox"], [role="switch"]'

/** El doble clic de una fila (o de lo que tenga uno): `<div {...alDobleClic(f)}>`. Sin `f`, nada. */
export const alDobleClic = (f: (() => void) | undefined) => (f ? { onDoubleClick: f, 'data-doble': '' } : {})
/** Un botón de adentro de la fila que no se queda con el doble clic: el nombre del tema, que con un clic abre la ficha (TemaFicha). */
export const DEJA_DOBLE = { 'data-doble-pasa': '' }

/** La fila que se tocó (null: ninguna, o un botón de adentro, que se arregla solo). */
function filaDe(x: EventTarget | null): Element | null {
  const el = x as Element | null
  if (typeof el?.closest !== 'function') return null
  const fila = el.closest('[data-doble]'), control = el.closest(CONTROL)
  return fila && (!control || control.contains(fila) || control.hasAttribute('data-doble-pasa')) ? fila : null
}

/** Prende el cuidado (devuelve cómo apagarlo). `donde`: la ventana, para llegar antes que cualquier pantalla. */
export function cuidarDobleToque(donde: EventTarget = window): () => void {
  let primera: Element | null = null
  let tragando = false
  const fuera = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation() }

  const aprieta = (ev: Event) => {
    const e = ev as MouseEvent
    if (!e.isTrusted || e.button !== 0) return
    tragando = false
    // `detail` es la cuenta de clics seguidos en el mismo lugar que lleva el sistema: 1 es un toque nuevo; 2 o más, la continuación
    if (e.detail < 2) { primera = filaDe(e.target); return }
    if (!primera || filaDe(e.target) === primera) return
    tragando = true
    fuera(e)
    // ya, sin esperar a que se suelte: si cayó en una barra de desplazamiento, Chromium nunca avisa que se soltó
    if (e.detail === 2 && primera.isConnected) primera.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: e.view, detail: 2, clientX: e.clientX, clientY: e.clientY }))
  }
  const suelta = (ev: Event) => {
    const e = ev as MouseEvent
    if (!tragando || !e.isTrusted || e.button !== 0) return
    fuera(e)
  }
  // el clic y el doble clic que Chromium arma con ese segundo toque; el que se entrega acá arriba no es `isTrusted` y pasa
  // y si el primero no fue en una fila (un botón que se cerró), el doble clic que cae en una no cuenta: el segundo es un clic suelto
  const traga = (e: Event) => { if (e.isTrusted && (tragando ? (e as MouseEvent).detail > 1 : e.type === 'dblclick' && !primera && filaDe(e.target))) fuera(e) }

  const oyentes: [string, (e: Event) => void][] = [['mousedown', aprieta], ['mouseup', suelta], ['click', traga], ['dblclick', traga]]
  for (const [n, f] of oyentes) donde.addEventListener(n, f, true)
  return () => { for (const [n, f] of oyentes) donde.removeEventListener(n, f, true) }
}
