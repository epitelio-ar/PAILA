// Ayuda de los tests de Aplicar (tests/barra-aplica-lo-que-dice.test.tsx, tests/aplicar-un-numero.test.tsx y otros): dibuja la tira y
// la ventana de verdad (ChangesBar.tsx), sin ventana de Electron, y deja APRETAR sus botones y tildar su casilla «Borrar para siempre»,
// para mirar con qué números llama a la app y qué dice antes, mientras y al terminar. En Arreglar el botón va al pie de la
// columna (ColumnaArreglar.tsx) y abre esta misma ventana: acá se entra siempre por la tira. Sin ventana no hay clics: cada botón y cada
// casilla que se dibuja queda anotado con lo que haría, y lo que la barra recuerda entre un dibujo y el siguiente (useState) se guarda
// acá. Los efectos (useEffect) no corren: el respaldo y los relojes no entran en estas pruebas. El trabajo en marcha (useJob) lo pone
// esta ayuda como lo pondría la app (electron/ipc/aplicar.ts): con el comprobante que devolvió el Aplicar.
import { vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRecibo } from '@paila/core/aplicar-recibo'
import { avanceEnCero, type ReciboAplicar } from '@paila/shared/aplicar-cuenta'
import type { ApplyOptions, ApplyResult, HistoryEntry, HistoryUndoResult, JobState, PendingChange, Visto } from '@paila/shared/types'

interface BotonVisto { texto: string; apretar: () => unknown; disabled?: boolean; aviso?: unknown; pregunta?: unknown; deshacer?: string }
interface CasillaVista { name?: string; checked?: boolean; cambiar: (e: { target: { checked: boolean } }) => void }
type Jsx = (tipo: unknown, p: Record<string, unknown>, ...mas: unknown[]) => unknown
const { visto, plano, conAnotar } = vi.hoisted(() => {
  const visto = {
    celdas: [] as unknown[], i: 0, job: null as unknown,
    botones: [] as BotonVisto[], casillas: [] as CasillaVista[],
    toasts: [] as { texto: string; tipo?: string }[],
    resultados: [] as { hechos: string; fallados: unknown[]; deshacer?: string }[],
  }
  /** El texto de lo que se dibujaría: los hijos, sin etiquetas. */
  const plano = (x: unknown): string => (Array.isArray(x) ? x.map(plano).join('') : x == null || typeof x === 'boolean' ? '' : typeof x === 'object' ? plano((x as { props?: { children?: unknown } }).props?.children) : String(x))
  /** Anota los botones y las casillas de HTML (los de la casa, `Boton` y `ConfirmarBoton`, van aparte, abajo). */
  const conAnotar = (f: unknown): Jsx => (tipo, p, ...mas) => {
    if (tipo === 'button') visto.botones.push({ texto: plano(p.children), apretar: (p.onClick as () => unknown) ?? (() => {}), disabled: !!p.disabled })
    if (tipo === 'input' && p.type === 'checkbox') visto.casillas.push({ name: p.name as string | undefined, checked: !!p.checked, cambiar: p.onChange as CasillaVista['cambiar'] })
    return (f as Jsx)(tipo, p, ...mas)
  }
  return { visto, plano, conAnotar }
})
vi.mock('react/jsx-dev-runtime', async (orig) => { const R = await orig<Record<string, unknown>>(); return { ...R, jsxDEV: conAnotar(R.jsxDEV) } })
vi.mock('react/jsx-runtime', async (orig) => { const R = await orig<Record<string, unknown>>(); return { ...R, jsx: conAnotar(R.jsx), jsxs: conAnotar(R.jsxs) } })
vi.mock('react', async (orig) => {
  const R = await orig<typeof import('react')>()
  // lo que la barra recuerda (qué está abierto, qué casilla está tildada), por orden de pedido: el mismo en cada dibujo
  const useState = (inicial: unknown) => {
    const celdas = visto.celdas, k = visto.i++
    if (!(k in celdas)) celdas[k] = typeof inicial === 'function' ? (inicial as () => unknown)() : inicial
    return [celdas[k], (v: unknown) => { celdas[k] = typeof v === 'function' ? (v as (a: unknown) => unknown)(celdas[k]) : v }]
  }
  return { ...R, useState }
})
vi.mock('../apps/paila/ui/src/jobs', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useJob: () => visto.job }))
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

/** El comprobante de una respuesta inventada (la de la app ya lo trae): lo que falló, por tema; lo demás, aplicado. */
const reciboDe = (r: ApplyResult, vistos: Visto[]): ReciboAplicar => r.recibo ?? {
  ...armarRecibo(vistos.map((v) => { const f = r.failed.find((x) => x.fileId === v.fileId); return { id: v.id, fileId: v.fileId, rel: v.rel, field: v.field, resultado: f ? 'fallaron' as const : 'aplicados' as const, motivo: f?.error } }), r.batchId),
  ...(r.borrado ? { borrado: r.borrado } : {}), ...(r.sinBorrar ? { sinBorrar: r.sinBorrar, cancelado: true } : {}),
}
const limpio = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ').replace(/ ([.,:])/g, '$1').trim()

/**
 * Dibuja la barra con esa lista y esa pantalla. `contesta`: lo que devuelve la app al aplicar (por defecto, todo bien); recibe los
 * números, las opciones y los renglones tal cual los manda la barra (`vistos`: cada uno con su huella, core/lista-vista.ts).
 */
export function montar(o: { pending: PendingChange[]; enOrdenar?: boolean; sinPropone?: boolean; ultimo?: HistoryEntry | null; job?: JobState | null; /** Lo que contesta la app al deshacer. */ deshace?: HistoryUndoResult; contesta?: (ids: number[], opts: ApplyOptions | undefined, vistos: Visto[]) => ApplyResult | string | Promise<ApplyResult | string> }) {
  const celdas: unknown[] = [], enCurso: Promise<unknown>[] = []
  let pending = o.pending, html = '', job: JobState | null = o.job ?? null, ultimo = o.ultimo ?? null
  let hora = Date.now()
  const contestar = async (vistos: Visto[], opts?: ApplyOptions): Promise<ApplyResult | string> => {
    const startedAt = ++hora, r = (await o.contesta?.(vistos.map((v) => v.id), opts, vistos)) ?? { batchId: 1, applied: vistos.length, failed: [] }
    if (typeof r !== 'string') job = { kind: 'apply', label: 'Aplicando', running: false, startedAt, finishedAt: Date.now(), done: vistos.length, total: vistos.length, errors: 0, problems: [], aplicar: { etapa: 'aplicando', tipos: avanceEnCero(vistos), borrar: !!opts?.borrar, recibo: reciboDe(r, vistos) } } as unknown as JobState
    return r
  }
  const onApply = vi.fn((vistos: Visto[], opts?: ApplyOptions) => { const p = contestar(vistos, opts); enCurso.push(p); return p })
  const onDiscard = vi.fn((_vistos: Visto[]) => {})
  const onUndo = vi.fn(async (_e: HistoryEntry): Promise<HistoryUndoResult | string> => o.deshace ?? 'no se deshace en esta prueba')
  const dibujar = () => {
    visto.celdas = celdas; visto.i = 0; visto.job = job; visto.botones.length = 0; visto.casillas.length = 0; visto.resultados.length = 0
    html = renderToStaticMarkup(<ChangesBar pending={pending} ultimo={ultimo} analyzing={false} enOrdenar={o.enOrdenar} sinPropone={o.sinPropone} onApply={onApply} onDiscard={onDiscard} onUndo={onUndo} onOrdenar={() => {}} />)
  }
  visto.toasts.length = 0
  dibujar()
  const boton = (cual: RegExp, conPregunta = false): BotonVisto | undefined => visto.botones.find((b) => cual.test(b.texto) && (!conPregunta || b.pregunta != null))
  const apretar = async (cual: RegExp, conPregunta = false) => { // `conPregunta`: el que pregunta antes, si otro dice lo mismo
    const b = boton(cual, conPregunta)
    if (!b) throw new Error(`No hay ningún botón ${cual}: están ${JSON.stringify(visto.botones.map((x) => x.texto))}`)
    if (b.disabled) throw new Error(`El botón ${cual} está apagado`)
    // cerrar el comprobante le avisa a la app (window.paila): acá, a esta ayuda. Si la prueba ya puso su ventana, se respeta
    const g = globalThis as { window?: { paila?: object } }, antes = g.window
    g.window = { dispatchEvent: () => true, ...antes, paila: { dismissJob: async () => { job = null }, ...antes?.paila } } as typeof g.window
    try { await b.apretar(); await Promise.all(enCurso); await new Promise((r) => setTimeout(r, 0)) } finally { if (antes) g.window = antes; else delete g.window }
    dibujar()
  }
  const abierta = () => /role="dialog"/.test(html)
  /** Abre la ventana (si está cerrada) y, si se pide, la lista de ese tipo («Nombres y datos», «A la papelera»…). */
  const abrir = async (tipo?: RegExp) => {
    if (!abierta()) await apretar(/(para aplicar|to apply)$/)
    if (tipo) await apretar(new RegExp(`^${tipo.source}\\d`))
  }
  const ventana = () => limpio(abierta() ? html.slice(html.indexOf('role="dialog"')).replace(/^[^>]*>/, '') : '')
  return {
    /** Todo lo que se lee: la tira y, si está abierta, la ventana (sin los botones de la casa). */
    dice: () => limpio(html), ventana, abierta, abrir,
    /** Lo que la tira dice que hay para aplicar: «2 en 2 temas» (los temas, en su ayuda). null si no hay nada. */
    para: (): string | null => {
      const t = limpio(html), m = /([\d.,]+) (?:cambios? para aplicar|changes? to apply)/.exec(t), en = /(?:En|In) ([^.]+)\. (?:Todavía no se hizo|None has)/.exec(html)
      return m && [m[1], en?.[1]].filter(Boolean).join(' en ')
    },
    botones: () => visto.botones.map((b) => b.texto), boton, apretar,
    /** Revisar y apretar Aplicar, como la persona: el botón de la ventana, diga lo que diga. */
    aplicar: async () => { await abrir(); await apretar(/^(Aplicar|Apply) /) },
    /** Sacar todo de la lista, contestando que sí. */
    sacarTodo: async () => { await abrir(); await apretar(/^(Sacar todo de la lista|Take everything off)/); await apretar(/^(Sí, sacarlos|Yes, take them)/) },
    /** Tilda (o destilda) «Borrar para siempre» en la ventana. false si esa casilla no está. */
    tildarBorrar: async (si = true): Promise<boolean> => {
      await abrir()
      const c = visto.casillas.find((x) => x.name === 'borrar-para-siempre')
      if (!c) return false
      c.cambiar({ target: { checked: si } }); dibujar()
      return true
    },
    borrarTildado: () => visto.casillas.find((x) => x.name === 'borrar-para-siempre')?.checked ?? null,
    /** La lista cambió (lo que la app relee después de aplicar o descartar), el trabajo avanzó, o hay algo nuevo en el Historial. */
    poner: (lista: PendingChange[]) => { pending = lista; dibujar() },
    ponerJob: (j: JobState | null) => { job = j; dibujar() },
    ponerUltimo: (e: HistoryEntry | null) => { ultimo = e; dibujar() },
    aplico: () => onApply.mock.calls.map(([vistos, opts]) => ({ ids: vistos.map((v) => v.id), opts })),
    descarto: () => onDiscard.mock.calls.map(([vistos]) => vistos.map((v) => v.id)),
    /** Lo mismo, con cada renglón como lo mandó la barra (número, huella, tema y ruta). */
    aplicoVistos: () => onApply.mock.calls.map(([vistos]) => vistos),
    descartoVistos: () => onDiscard.mock.calls.map(([vistos]) => vistos),
    toasts: () => visto.toasts.map((t) => t.texto),
    /** Los resultados a la vista (lo que se deshizo y lo que no se pudo). */
    resultados: () => [...visto.resultados],
    /** El comprobante del último Aplicar, tal como lo mandó la app. */
    recibo: (): ReciboAplicar | null => job?.aplicar?.recibo ?? null,
    deshizo: () => onUndo.mock.calls.length,
  }
}
