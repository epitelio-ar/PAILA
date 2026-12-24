// Ayuda de los tests de la barra de arriba (tests/barra-aplica-lo-que-dice.test.tsx, tests/barra-con-archivos.test.ts): dibuja
// ChangesBar.tsx de verdad, sin ventana, y deja APRETAR sus botones y tildar su casilla «Borrar definitivo», para mirar con qué
// números llama a la app. Sin ventana no hay clics: los botones (Boton, ConfirmarBoton) se cambian por unos que anotan qué harían, y
// lo que la barra recuerda entre un dibujo y el siguiente (useState) se guarda acá, así apretar algo y volver a dibujar da lo que se
// vería en pantalla. Los efectos (useEffect) no corren: el respaldo y los relojes no entran en estas pruebas.
import { vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactNode } from 'react'
import type { ApplyOptions, ApplyResult, HistoryEntry, PendingChange, Visto } from '@paila/shared/types'

interface BotonVisto { texto: string; apretar: () => unknown; disabled?: boolean; aviso?: ReactNode; pregunta?: ReactNode; deshacer?: string }
const visto = vi.hoisted(() => ({
  celdas: [] as unknown[], i: 0,
  botones: [] as { texto: string; apretar: () => unknown; disabled?: boolean; aviso?: unknown; pregunta?: unknown; deshacer?: string }[],
  toasts: [] as { texto: string; tipo?: string }[],
  resultados: [] as { hechos: string; fallados: unknown[]; deshacer?: string }[],
}))

/** El texto de lo que se dibujaría: los hijos, sin etiquetas. */
const plano = (x: unknown): string => (Array.isArray(x) ? x.map(plano).join('') : x == null || typeof x === 'boolean' ? '' : typeof x === 'object' ? plano((x as { props?: { children?: unknown } }).props?.children) : String(x))

vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  // lo que la barra recuerda (qué casilla está tildada, qué pregunta está abierta), por orden de pedido: el mismo en cada dibujo
  const useState = (inicial: unknown) => {
    const celdas = visto.celdas, k = visto.i++
    if (!(k in celdas)) celdas[k] = typeof inicial === 'function' ? (inicial as () => unknown)() : inicial
    return [celdas[k], (v: unknown) => { celdas[k] = typeof v === 'function' ? (v as (a: unknown) => unknown)(celdas[k]) : v }]
  }
  return { ...R, useState }
})
vi.mock('../apps/paila/ui/src/Confirmar', () => ({
  // el botón que pregunta antes: apretarlo acá es contestar «Sí» (la pregunta y el aviso quedan anotados, para leerlos)
  ConfirmarBoton: (p: { children: unknown; onSi: () => unknown; disabled?: boolean; aviso?: unknown; pregunta?: unknown; deshacer?: string }) => {
    visto.botones.push({ texto: plano(p.children), apretar: p.onSi, disabled: p.disabled, aviso: p.aviso, pregunta: p.pregunta, deshacer: p.deshacer })
    return null
  },
  Resultado: (p: { r: { hechos: string; fallados: unknown[]; deshacer?: string } }) => { visto.resultados.push(p.r); return null },
}))
vi.mock('@paila/diseno', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  Boton: (p: { children: unknown; onClick?: () => unknown; disabled?: boolean }) => { visto.botones.push({ texto: plano(p.children), apretar: p.onClick ?? (() => {}), disabled: p.disabled }); return null },
}))
// cada fila de la lista abierta: su «Dejar como está» queda anotado como un botón más, con la ruta, para apretarlo
vi.mock('../apps/paila/ui/src/ChangesFila', () => ({
  ChangesFila: (p: { p: { rel: string }; onDejar: () => unknown }) => { visto.botones.push({ texto: `Dejar como está · ${p.p.rel}`, apretar: p.onDejar }); return null },
}))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (texto: string, tipo?: string) => { visto.toasts.push({ texto, tipo }) } }))

const { default: ChangesBar } = await import('../apps/paila/ui/src/ChangesBar')

/** Una fila de la lista única, como las manda la app (core/aplicar.ts, paraAplicar): con número negativo lo que va a la papelera o se mueve. */
export const fila = (id: number, field: PendingChange['field'], mas: Partial<PendingChange> = {}): PendingChange => ({ id, fileId: Math.abs(id), rel: `A/${Math.abs(id)}.mp3`, field, before: 'a', after: 'b', ...mas })

/** El primer elemento de ese árbol que cumple (para encontrar la casilla adentro del aviso de un botón). */
function buscar(x: unknown, es: (e: { type?: unknown; props: Record<string, unknown> }) => boolean): { props: Record<string, unknown> } | null {
  if (Array.isArray(x)) { for (const h of x) { const r = buscar(h, es); if (r) return r } return null }
  if (x == null || typeof x !== 'object') return null
  const e = x as { type?: unknown; props?: Record<string, unknown> }
  if (!e.props) return null
  return es({ type: e.type, props: e.props }) ? { props: e.props } : buscar(e.props.children, es)
}

/**
 * Dibuja la barra con esa lista y esa pantalla. `contesta`: lo que devuelve la app al aplicar (por defecto, todo bien); recibe los
 * números, las opciones y los renglones tal cual los manda la barra (`vistos`: cada uno con su huella, core/lista-vista.ts). Devuelve
 * con qué apretar y qué mirar: lo que dice, sus botones, y con qué números y opciones llamó a Aplicar y a Descartar. `listaAbierta`:
 * con la lista de cambios desplegada (cada fila deja apretar su «Dejar como está · ruta»).
 */
export function montar(o: { pending: PendingChange[]; listaAbierta?: boolean; enOrdenar?: boolean; sinPropone?: boolean; ultimo?: HistoryEntry | null; contesta?: (ids: number[], opts: ApplyOptions | undefined, vistos: Visto[]) => ApplyResult | string | Promise<ApplyResult | string> }) {
  const celdas: unknown[] = []
  // «Ver antes de aplicar» ya apretado: es lo tercero que la barra recuerda (después de «ver lo sin tildar» y «ver lo que falló»)
  if (o.listaAbierta) { celdas[0] = false; celdas[1] = false; celdas[2] = true }
  let pending = o.pending, html = ''
  const onApply = vi.fn(async (vistos: Visto[], opts?: ApplyOptions): Promise<ApplyResult | string> => (await o.contesta?.(vistos.map((v) => v.id), opts, vistos)) ?? { batchId: 1, applied: vistos.length, failed: [] })
  const onDiscard = vi.fn((_vistos: Visto[]) => {})
  const onUndo = vi.fn(async (_e: HistoryEntry) => 'no se deshace en esta prueba')
  const dibujar = () => {
    visto.celdas = celdas; visto.i = 0; visto.botones.length = 0; visto.resultados.length = 0
    html = renderToStaticMarkup(<ChangesBar pending={pending} ultimo={o.ultimo ?? null} analyzing={false} enOrdenar={o.enOrdenar} sinPropone={o.sinPropone} onApply={onApply} onDiscard={onDiscard} onUndo={onUndo} />)
  }
  visto.toasts.length = 0
  dibujar()
  const boton = (cual: RegExp): BotonVisto | undefined => visto.botones.find((b) => cual.test(b.texto)) as BotonVisto | undefined
  return {
    /** Lo que se lee en la barra (sin los botones). */
    dice: () => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim(),
    botones: () => visto.botones.map((b) => b.texto),
    boton,
    /** Aprieta ese botón (en los que preguntan antes, contesta que sí) y vuelve a dibujar. */
    apretar: async (cual: RegExp) => {
      const b = boton(cual)
      if (!b) throw new Error(`No hay ningún botón ${cual}: están ${JSON.stringify(visto.botones.map((x) => x.texto))}`)
      if (b.disabled) throw new Error(`El botón ${cual} está apagado`)
      await b.apretar()
      dibujar()
    },
    /** Tilda (o destilda) la casilla «Borrar definitivo» de la pregunta del Aplicar. false si esa casilla no está. */
    tildarBorrar: (si = true): boolean => {
      const casilla = buscar(visto.botones.map((b) => b.aviso), (e) => e.type === 'input' && e.props.type === 'checkbox')
      if (!casilla) return false
      ;(casilla.props.onChange as (e: { target: { checked: boolean } }) => void)({ target: { checked: si } })
      dibujar()
      return true
    },
    /** El texto de la pregunta y del aviso del botón Aplicar (lo que se lee antes de decir que sí). */
    pregunta: (cual: RegExp) => { const b = boton(cual); return `${plano(b?.pregunta)} ${plano(b?.aviso)}` },
    /** La lista cambió (lo que la app relee después de aplicar o descartar). */
    poner: (lista: PendingChange[]) => { pending = lista; dibujar() },
    aplico: () => onApply.mock.calls.map(([vistos, opts]) => ({ ids: vistos.map((v) => v.id), opts })),
    descarto: () => onDiscard.mock.calls.map(([vistos]) => vistos.map((v) => v.id)),
    /** Lo mismo, con cada renglón como lo mandó la barra (número, huella, tema y ruta). */
    aplicoVistos: () => onApply.mock.calls.map(([vistos]) => vistos),
    descartoVistos: () => onDiscard.mock.calls.map(([vistos]) => vistos),
    toasts: () => visto.toasts.map((t) => t.texto),
    resultado: () => visto.resultados.at(-1) ?? null,
    deshizo: () => onUndo.mock.calls.length,
  }
}
