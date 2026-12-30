// Cómo llega una persona a cada pantalla con el marco nuevo (apps/paila/ui/src/marco.ts): qué se toca, en orden. Lo usan los guiones que
// abren la app y recorren las pantallas; así, si algo cambia de lugar, se corrige acá y no en cada uno.
import type { App } from './conducir'
import { ARREGLAR, AVANZADAS, DETALLE, HERRAMIENTAS, HERRAMIENTAS_A_MANO, PUERTA, SOLO_DJ } from '../apps/paila/ui/src/marco'
import type { PageKey } from '../apps/paila/ui/src/nav'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Lo que se toca en Arreglar para abrir una de sus pantallas: su puerta, el enlace al detalle que está adentro de una, o el del pie. */
function enArreglar(page: PageKey): string[] {
  if (page === 'arreglar') return []
  const partes = (Object.keys(PUERTA) as (keyof typeof PUERTA)[]).filter((p) => p !== 'llego')
  const puerta = partes.find((p) => PUERTA[p] === page), detalle = partes.find((p) => DETALLE[p].includes(page))
  return puerta ? [`[data-puerta="${puerta}"]`] : [...(detalle ? [`[data-puerta="${detalle}"]`] : []), `[data-ir="${page}"]`]
}
/** Las pantallas a las que se llega tocando, en el orden del menú. «Guardar lo que llegó» no: está solo si llegó algo. */
export const PANTALLAS_DEL_MENU: PageKey[] = ['home', 'library', 'escuchando', 'inbox', ...ARREGLAR.filter((p) => p !== 'guardar'), ...HERRAMIENTAS_A_MANO, 'herramientas', ...HERRAMIENTAS, 'history', 'trash', 'settings']

/** Lo que hay que tocar, uno detrás del otro, para abrir una pantalla. */
export function camino(page: PageKey): string[] {
  if (page === 'home') return ['.solapa[data-solapa="inicio"]']
  if (page === 'inbox') return ['.solapa[data-solapa="bandeja"]']
  if (ARREGLAR.includes(page)) return ['.solapa[data-solapa="arreglar"]', ...enArreglar(page)]
  if (HERRAMIENTAS.includes(page) || AVANZADAS.includes(page)) return ['.side [data-page="herramientas"]', `.herr[data-herramienta="${page}"]`]
  return [`.side [data-page="${page}"]`]
}

/** Va a una pantalla tocando. Devuelve los clics que hicieron falta, o `null` si algo no estaba (lo de DJ, con la Vista de DJ apagada). */
export async function irTocando(app: App, page: PageKey, pausa = 500): Promise<number | null> {
  let clics = 0
  for (const sel of camino(page)) {
    let hay = false
    for (let i = 0; i < 10 && !hay; i++) {
      hay = await app.js<boolean>(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); if (!b) return false; b.scrollIntoView({ block: 'nearest' }); b.click(); return true })()`)
      if (!hay) await espera(200)
    }
    if (!hay) return null
    clics++; await espera(pausa)
  }
  return clics
}
export const soloConDj = (page: PageKey) => SOLO_DJ.has(page)

/** La pantalla abierta, leída del marco: la de Arreglar (App.tsx la anota en el <main>), el renglón del costado o la solapa. */
export const MARCADA = `(document.querySelector('main[data-pantalla]')?.dataset.pantalla
  ?? document.querySelector('.side .on[data-page]')?.dataset.page ?? { inicio: 'home', bandeja: 'inbox', musica: 'library' }[document.querySelector('.solapa.on')?.dataset.solapa] ?? null)`
