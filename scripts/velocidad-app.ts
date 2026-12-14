// Lo que el banco de velocidad (scripts/velocidad-banco.ts) hace adentro de la ventana de PAILA, por el puerto de depuración
// (scripts/conducir.ts): anota cada fase del escaneo y del análisis y cada trabajo (con su hora), corre pedidos largos sin que
// se corte la conexión (empiezan en la ventana y se miran cada tanto), espera a que una pantalla quede quieta (nada cambia en
// `main` y no dice "Cargando…") y a que PAILA termine lo que hace sola. Las cuentas de las fases son puras (tests/velocidad-banco.test.ts).
import type { App } from './conducir'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Una fase del escaneo o del análisis, como la mandó PAILA (`scan:status`). */
export interface Fase { t: number; job: string | null; phase: string; running: boolean; probed: number; toProbe: number }
export interface Trabajo { t: number; kind: string; running: boolean; label: string; summary: string | null }

/** Lo que se instala en la ventana una vez (window.__b). */
const AYUDANTE = `(() => {
  if (window.__b) return 1
  const CARGANDO = /contando…|Armando la lista|Cargando…|Calculando…|Leyendo…|Midiendo…|Buscando…|Mirando…|Counting…|Building the list|Loading…|Calculating…|Looking…/i
  const b = { fases: [], jobs: [], res: {} }
  window.paila.onScanStatus((s) => { const u = b.fases[b.fases.length - 1]; if (!u || u.phase !== s.phase || u.job !== s.job || u.running !== s.running) b.fases.push({ t: Date.now(), job: s.job, phase: s.phase, running: s.running, probed: s.probed, toProbe: s.toProbe }) })
  window.paila.onJobs((l) => { for (const j of l) { const u = b.jobs.filter((x) => x.kind === j.kind).pop(); if (!u || u.running !== j.running) b.jobs.push({ t: Date.now(), kind: j.kind, running: j.running, label: j.label, summary: j.summary }) } })
  b.correr = (k, f) => { b.res[k] = null; const t0 = Date.now(); Promise.resolve().then(f).then((r) => { b.res[k] = { ok: true, t0, t1: Date.now(), r } }, (e) => { b.res[k] = { ok: false, t0, t1: Date.now(), error: String((e && e.message) || e) } }); return t0 }
  // quieta: nada cambió adentro de main durante pausa ms (lo de la barra de abajo no cuenta) y no está cargando (un texto
  // "Cargando…" o la ruedita de @paila/diseno). vista: la primera vez que main tuvo algo para leer sin estar cargando (con
  // cambio, después de que algo cambió: al ir a otra pantalla, la de antes no cuenta). Una sonda (un pedido que no hace nada)
  // mira si el proceso principal contesta: si tarda más de 150 ms está trabado haciendo algo para la pantalla (los datos no
  // llegaron todavía) y tampoco está quieta.
  b.quieta = (pausa, tope, cambio) => new Promise((ok) => {
    const t0 = Date.now(); let ultimo = t0, vista = null, sonda = null, mutado = false
    const main = () => document.querySelector('main')
    const obs = new MutationObserver((rs) => { const m = main(); if (!m || rs.some((r) => m.contains(r.target))) { ultimo = Date.now(); mutado = true } })
    obs.observe(document.body, { childList: true, subtree: true, characterData: true })
    const mirar = () => {
      const ahora = Date.now(), m = main(), txt = (m || document.body).innerText || ''
      const cargando = !m || CARGANDO.test(txt) || !!m.querySelector('.cargando, .spinner, [aria-busy="true"]')
      if (sonda == null) { sonda = ahora; window.paila.jobs().finally(() => { sonda = null }) }
      if (cargando || ahora - sonda > 150) ultimo = ahora
      if (!cargando && vista == null && txt.trim().length > 40 && (!cambio || mutado)) vista = ahora
      if (ahora - ultimo >= pausa || ahora - t0 > tope) { obs.disconnect(); ok({ t0, listo: ultimo, vista: vista ?? ultimo, tope: ahora - t0 > tope, letras: txt.length }) } else setTimeout(mirar, 50)
    }
    mirar()
  })
  window.__b = b
  return 1
})()`

export const instalar = (app: App) => app.js<number>(AYUDANTE)

/** La pantalla quieta: cuándo fue el último cambio (hora de la PC, en ms). */
export interface Quieta { t0: number; listo: number; vista: number; tope: boolean; letras: number }
export const quieta = (app: App, pausa = 1000, tope = 50_000) => app.js<Quieta>(`window.__b.quieta(${pausa}, ${tope})`)

/**
 * Va a una pantalla (como el buscador de la app) y espera a que quede quieta 1,5 s: `ms`, hasta el último cambio (con sus datos);
 * `vistaMs`, hasta que mostró algo sin estar cargando; y si llegó al tope.
 */
export async function abrirPantalla(app: App, clave: string) {
  const r = await app.js<Quieta>(`(async () => { const q = window.__b.quieta(1500, 50000, true); window.dispatchEvent(new CustomEvent('paila:ir-a', { detail: ${JSON.stringify(clave)} })); return await q })()`)
  return { ms: r.listo - r.t0, vistaMs: r.vista - r.t0, tope: r.tope, letras: r.letras }
}

/**
 * Corre en la ventana un pedido que puede tardar minutos (aplicar, deshacer, la grilla): empieza ahí y se mira cada 250 ms (un
 * solo pedido por el puerto se corta al minuto). `expr` es una expresión con `window.paila…` que devuelve una promesa; `resumen`,
 * una función (texto) que achica el resultado antes de traerlo. Devuelve el resultado y cuánto tardó medido en la ventana.
 */
export async function largo<T>(app: App, clave: string, expr: string, resumen = '(r) => r', tope = 60 * 60_000): Promise<{ r: T; ms: number }> {
  await app.js(`window.__b.correr(${JSON.stringify(clave)}, () => (${expr}).then(${resumen}))`)
  const t0 = Date.now()
  for (;;) {
    const x = await app.js<{ ok: boolean; t0: number; t1: number; r: T; error?: string } | null>(`window.__b.res[${JSON.stringify(clave)}]`)
    if (x) { if (!x.ok) throw new Error(`${clave}: ${x.error}`); return { r: x.r, ms: x.t1 - x.t0 } }
    if (Date.now() - t0 > tope) throw new Error(`${clave}: no terminó en ${tope / 60_000} min`)
    await espera(250)
  }
}

/** Lo que anotó la ventana: las fases y los trabajos, desde el principio. */
export const anotado = (app: App) => app.js<{ fases: Fase[]; jobs: Trabajo[] }>('({ fases: window.__b.fases, jobs: window.__b.jobs })')

/** ¿PAILA está haciendo algo? (escaneo, análisis o un trabajo de la barra). */
export const ocupada = (app: App) => app.js<{ corre: boolean; job: string | null; fase: string; trabajos: string[] }>(
  'Promise.all([window.paila.getState(), window.paila.jobs()]).then(([s, j]) => ({ corre: s.scan.running, job: s.scan.job, fase: s.scan.phase, trabajos: j.filter((x) => x.running).map((x) => x.kind) }))')

/**
 * Espera a que PAILA termine lo que hace sola (escanear al abrir, seguir el análisis, un trabajo), quieta 3 s seguidos. `antes`:
 * cuánto esperar como mínimo a que algo empiece (el escaneo al abrir arranca un par de segundos después de verse la biblioteca).
 */
export async function esperarCalma(app: App, o: { antes?: number; tope?: number; log?: (m: string) => void } = {}) {
  const t0 = Date.now(), tope = o.tope ?? 30 * 60_000
  let quietos = 0, dicho = ''
  for (;;) {
    const s = await ocupada(app)
    const algo = s.corre || s.trabajos.length > 0
    quietos = algo ? 0 : quietos + 1
    if (quietos >= 3 && Date.now() - t0 >= (o.antes ?? 0)) return Date.now() - t0
    if (Date.now() - t0 > tope) throw new Error(`PAILA sigue ocupada después de ${tope / 60_000} min (${s.fase}; ${s.trabajos.join(', ')})`)
    const que = algo ? `${s.job ?? ''} ${s.fase} ${s.trabajos.join(', ')}`.trim() : ''
    if (que && que !== dicho && o.log) { o.log(`  (PAILA: ${que})`); dicho = que }
    await espera(1000)
  }
}

/** Cuánto duró cada fase entre `t0` y `t1`: de cada cambio al siguiente (la última, hasta que dejó de correr o hasta t1). */
export function duracionFases(fases: Fase[], t0: number, t1: number) {
  const xs = fases.filter((f) => f.t >= t0 && f.t <= t1)
  const out: { job: string | null; fase: string; desde: number; s: number; temas: number }[] = []
  for (let i = 0; i < xs.length; i++) {
    const f = xs[i]
    if (!f.running) continue
    const fin = xs[i + 1]?.t ?? t1
    out.push({ job: f.job, fase: f.phase, desde: f.t, s: Math.round((fin - f.t) / 100) / 10, temas: f.toProbe })
  }
  return out
}

/** Cuánto estuvo corriendo cada tipo de trabajo (escaneo o análisis) entre t0 y t1, según las fases. */
export function porTrabajo(fases: Fase[], t0: number, t1: number) {
  const s: Record<string, number> = {}
  for (const f of duracionFases(fases, t0, t1)) if (f.job) s[f.job] = Math.round(((s[f.job] ?? 0) + f.s) * 10) / 10
  return s
}
