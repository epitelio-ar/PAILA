// Ayuda de tests/ordenar-aplicar.test.tsx: dibuja la pantalla Ordenar de verdad (apps/paila/ui/src/Ordenar.tsx), sin ventana, con una
// lista ya armada, y deja APRETAR su botón «Aplicar N cambios», con la casilla «Borrar definitivo» tildada o no, para mirar con qué
// llama a la app y qué dice después. Como tests/barra-apretar.tsx: los botones se cambian por unos que anotan qué harían, lo que la
// pantalla recuerda (useState) se guarda acá, y los efectos (useEffect) no corren. Las listas de adentro (grupos, cartas, internet)
// no se dibujan: acá se mira solo la franja del botón.
import { vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ApplyOptions, ApplyResult, FilaRevision, RevisionOrdenar, Visto } from '@paila/shared/types'

const visto = vi.hoisted(() => ({
  celdas: [] as unknown[], i: 0,
  botones: [] as { texto: string; apretar: () => unknown; disabled?: boolean; pregunta?: unknown; deshacer?: string }[],
  toasts: [] as { texto: string; tipo?: string }[],
}))
const plano = (x: unknown): string => (Array.isArray(x) ? x.map(plano).join('') : x == null || typeof x === 'boolean' ? '' : typeof x === 'object' ? plano((x as { props?: { children?: unknown } }).props?.children) : String(x))

vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  const useState = (inicial: unknown) => {
    const celdas = visto.celdas, k = visto.i++
    if (!(k in celdas)) celdas[k] = typeof inicial === 'function' ? (inicial as () => unknown)() : inicial
    return [celdas[k], (v: unknown) => { celdas[k] = typeof v === 'function' ? (v as (a: unknown) => unknown)(celdas[k]) : v }]
  }
  return { ...R, useState }
})
vi.mock('../apps/paila/ui/src/Confirmar', () => ({
  // el botón que pregunta antes: apretarlo acá es contestar «Sí» (la pregunta queda anotada, para leerla)
  ConfirmarBoton: (p: { children: unknown; onSi: () => unknown; disabled?: boolean; pregunta?: unknown; deshacer?: string }) => {
    visto.botones.push({ texto: plano(p.children), apretar: p.onSi, disabled: p.disabled, pregunta: p.pregunta, deshacer: p.deshacer })
    return null
  },
}))
vi.mock('@paila/diseno', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  Boton: (p: { children: unknown; onClick?: () => unknown; disabled?: boolean }) => { visto.botones.push({ texto: plano(p.children), apretar: p.onClick ?? (() => {}), disabled: p.disabled }); return null },
}))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (texto: string, tipo?: string) => { visto.toasts.push({ texto, tipo }) }, avisarError: () => {} }))
const nada = () => null
vi.mock('../apps/paila/ui/src/OrdenarGrupos', () => ({ GruposOrdenar: nada }))
vi.mock('../apps/paila/ui/src/OrdenarDecidir', () => ({ ParaDecidir: nada }))
vi.mock('../apps/paila/ui/src/OrdenarInternet', () => ({ BarraInternet: nada, PreguntaInternet: nada }))
vi.mock('../apps/paila/ui/src/OrdenarDiscos', () => ({ DiscosIncompletos: nada }))
vi.mock('../apps/paila/ui/src/OrdenarArbol', () => ({ ComoQueda: nada }))
vi.mock('../apps/paila/ui/src/OrdenarCarpetas', () => ({ EditorCarpetas: nada, PreguntaCarpetas: nada }))

const { default: Ordenar } = await import('../apps/paila/ui/src/Ordenar')

/** Una fila de la lista de Ordenar (core/revision.ts): con número negativo lo que va a la papelera o se mueve. */
export const fila = (id: number, campo: string, mas: Partial<FilaRevision> = {}): FilaRevision => ({ clave: `k${id}`, id, huella: `h${id}`, fileId: Math.abs(id), rel: `A/${Math.abs(id)}.mp3`, campo, antes: 'a', despues: 'b', on: true, ...mas })
/** La lista de Ordenar con esas filas, ya armada y con las preguntas de carpetas e internet contestadas. */
export function revision(grupos: Partial<RevisionOrdenar['grupos']>): RevisionOrdenar {
  const g = { rep: [], nom: [], net: [], tap: [], mov: [], ...grupos }
  const listos = Object.values(g).flat().filter((f) => f.on && !f.error).length
  return { grupos: g, decidir: [], listos, carpetas: 'no', regla: {}, formaHoy: null, internet: { elegido: false, buscando: false }, nuevos: 0 } as unknown as RevisionOrdenar
}

/**
 * Dibuja Ordenar con esa lista. `borrar`: con la casilla «Borrar definitivo» tildada. `contesta`: lo que devuelve la app al aplicar
 * (por defecto, todo bien). Devuelve con qué apretar y qué mirar.
 */
export function montar(o: { rev: RevisionOrdenar; borrar?: boolean; contesta?: (vistos: Visto[], opts?: ApplyOptions) => ApplyResult | string }) {
  // lo que la pantalla recuerda, en el orden en que lo pide: la lista, la fase, la casilla, si está armando…
  const celdas: unknown[] = [o.rev, 'revision', !!o.borrar, false]
  let html = ''
  const onApply = vi.fn(async (vistos: Visto[], opts?: ApplyOptions): Promise<ApplyResult | string> => o.contesta?.(vistos, opts) ?? { batchId: 1, applied: vistos.length, failed: [] })
  ;(globalThis as { window?: unknown }).window = { paila: { armarRevision: async () => o.rev, revision: async () => o.rev } }
  const dibujar = () => {
    visto.celdas = celdas; visto.i = 0; visto.botones = []
    html = renderToStaticMarkup(<Ordenar onApply={onApply} onStaged={() => {}} onGo={() => {}} onPlay={() => {}} />)
    return visto.botones.slice()
  }
  visto.toasts = []
  dibujar()
  return {
    /** Lo que se lee en la pantalla, sin etiquetas. */
    dice: () => html.replace(/<[^>]+>/g, ' ').replaceAll('&#x27;', "'").replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim(),
    botones: () => dibujar().map((b) => b.texto),
    boton: (texto: RegExp) => dibujar().find((b) => texto.test(b.texto)),
    /** Aprieta ese botón (si pregunta antes, contesta que sí), espera a que termine y vuelve a dibujar. */
    async apretar(texto: RegExp) {
      const b = dibujar().find((x) => texto.test(x.texto))
      if (!b) throw new Error(`No hay un botón «${texto}» en Ordenar: ${visto.botones.map((x) => x.texto).join(' · ')}`)
      await b.apretar()
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0))
      dibujar()
    },
    /** Con qué se llamó a Aplicar: los renglones (con su huella) y las opciones, tal cual. */
    aplico: () => onApply.mock.calls.map(([vistos, opts]) => ({ ids: vistos.map((v) => v.id), vistos, opts })),
    toasts: () => visto.toasts.slice(),
  }
}
