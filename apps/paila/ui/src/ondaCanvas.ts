// El dibujo de las ondas de Escuchando en canvas, a la resolución real del monitor (devicePixelRatio): la onda de cerca
// (continua, en tres bandas o en una con degradé, cursor fijo al medio) y la de abajo (el tema entero, lo escuchado en color).
// Las cuentas (columnas, qué marcas entran, colores) están en shared/onda-dibujo.ts; los componentes, en GrillaZoom.tsx.
// Fluidez (el autor, 16/12: «los fps de la reproducción estilo Rekordbox siguen bajos»): la onda se pinta UNA vez en un lienzo
// aparte (la de cerca, una tira de varias ventanas; la de abajo, entera en gris y entera en color) y cada cuadro solo la corre o
// la recorta, más la grilla, los cues y el cursor encima. Medido en esta PC: de 6,5 a ~0,5 ms la de cerca y de 6,2 a ~0,4 ms la
// de abajo por cuadro (docs/pruebas/2026-12-18-onda-fluida.md).
import type { OndaFina } from '@paila/shared/onda-fina'
import type { Golpe } from '@paila/shared/grilla'
import { columnas, columnasHechas, degrade, hexRgb, marcasBajo, marcasZoom, type RGB } from '@paila/shared/onda-dibujo'

export const CUE_ROJO = '#e8423a'
export interface Paleta { acento: RGB; crema: RGB; fondo: string }
export interface Cue { t: number; nombre: string; color?: string | null }

/** Los colores del tema (naranja de PAILA y crema), leídos una vez de las variables de diseño. */
export function paleta(el: HTMLElement): Paleta {
  const css = getComputedStyle(el), v = (n: string, d: RGB) => hexRgb(css.getPropertyValue(n)) ?? d
  return { acento: v('--acento', [255, 154, 60]), crema: v('--crema', [246, 234, 211]), fondo: css.getPropertyValue('--fondo').trim() || '#0e1013' }
}
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`
const mezcla = (a: RGB, b: RGB, k: number): RGB => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * k)) as RGB

/** Ajusta el lienzo a los píxeles reales (nítido en pantallas de alta densidad) y devuelve su contexto, el ancho y el alto. */
function preparar(cv: HTMLCanvasElement): { c: CanvasRenderingContext2D; W: number; H: number; dpr: number } | null {
  const dpr = window.devicePixelRatio || 1, W = Math.round(cv.clientWidth * dpr), H = Math.round(cv.clientHeight * dpr)
  if (!W || !H) return null
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H }
  const c = cv.getContext('2d')
  if (!c) return null
  c.clearRect(0, 0, W, H)
  return { c, W, H, dpr }
}

/** Una banda como una sola silueta continua, espejada desde la línea del medio (un solo relleno, sin barras sueltas). */
function silueta(c: CanvasRenderingContext2D, cols: Float32Array, medio: number, mitad: number, x0 = 0, x1 = cols.length) {
  if (x1 <= x0) return
  c.beginPath(); c.moveTo(x0, medio - cols[x0] * mitad)
  for (let x = x0 + 1; x < x1; x++) c.lineTo(x, medio - cols[x] * mitad)
  for (let x = x1 - 1; x >= x0; x--) c.lineTo(x, medio + cols[x] * mitad)
  c.closePath(); c.fill()
}

const triangulo = (c: CanvasRenderingContext2D, x: number, y: number, r: number, abajo: boolean) => {
  c.beginPath(); c.moveTo(x - r, y); c.lineTo(x + r, y); c.lineTo(x, y + (abajo ? r * 1.2 : -r * 1.2)); c.closePath(); c.fill()
}

/** El cursor con su brillo: tres franjas de blanco (el brillo con sombra borrosa costaba más que toda la onda, cuadro a cuadro). */
function cursor(c: CanvasRenderingContext2D, x: number, H: number, dpr: number) {
  c.fillStyle = 'rgba(255,255,255,.1)'; c.fillRect(x - 4 * dpr, 0, 8 * dpr, H)
  c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(x - 2 * dpr, 0, 4 * dpr, H)
  c.fillStyle = '#fff'; c.fillRect(x - dpr, 0, 2 * dpr, H)
}

/** Un lienzo aparte, para pintar una vez y después copiar. */
function lienzoAparte(W: number, H: number): { cv: HTMLCanvasElement; c: CanvasRenderingContext2D } | null {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H
  const c = cv.getContext('2d')
  return c ? { cv, c } : null
}

/** La onda de cerca ya pintada para un tramo de TIRA ventanas: mientras lo que se ve caiga adentro, cada cuadro solo la corre. */
export interface Tira { cv: HTMLCanvasElement; s0: number; ventana: number; W: number; H: number; onda: OndaFina; p: Paleta }
const TIRA = 4

export interface PedidoZoom { t: number; ventana: number; onda: OndaFina | null; gs: Golpe[]; cues: Cue[]; p: Paleta; tira?: Tira | null }

/** Las bandas de la onda de cerca entre t0 y t1, en n columnas (en la tira, o en el lienzo si no hubo dónde). */
function bandas(c: CanvasRenderingContext2D, onda: OndaFina, p: Paleta, t0: number, t1: number, n: number, medio: number, mitad: number) {
  const cols = (d?: Uint8Array) => columnas(d, onda.porSeg, t0, t1, n)
  if (onda.medios && onda.agudos) {
    c.fillStyle = 'rgba(255,255,255,.1)'; silueta(c, cols(onda.total), medio, mitad)
    c.fillStyle = rgba(p.acento, 0.95); silueta(c, cols(onda.graves), medio, mitad)
    c.fillStyle = rgba(mezcla(p.acento, p.crema, 0.55), 0.95); silueta(c, cols(onda.medios).map((v) => v * 0.78), medio, mitad)
    c.fillStyle = rgba(p.crema, 0.98); silueta(c, cols(onda.agudos).map((v) => v * 0.5), medio, mitad)
    return
  }
  // una sola banda: la intensidad pinta cada columna, de naranja oscuro a crema (los golpes fuertes se ven claros)
  const cs = cols(onda.total), oscuro = mezcla(p.acento, [20, 12, 6], 0.55)
  for (let x = 0; x < n; x++) {
    if (cs[x] < 0.004) continue
    const h = cs[x] * mitad
    c.fillStyle = degrade(cs[x], oscuro, p.crema); c.fillRect(x, medio - h, 1, h * 2)
  }
}

/**
 * La onda de cerca: `ventana` segundos alrededor de `t`, con el cursor fijo en el medio y la onda corriendo por abajo. Devuelve la
 * tira pintada, para pasarla en el cuadro siguiente (si cambió el tamaño, el zoom, el tema o salió del tramo, se pinta otra).
 */
export function dibujarZoom(cv: HTMLCanvasElement, q: PedidoZoom): Tira | null {
  const r = preparar(cv)
  if (!r) return q.tira ?? null
  const { c, W, H, dpr } = r, { t, ventana, onda, gs, cues, p } = q
  const t0 = t - ventana / 2, t1 = t + ventana / 2, xDe = (s: number) => ((s - t0) / ventana) * W
  const arriba = 16 * dpr, medio = (H + arriba) / 2, mitad = (H - arriba) / 2 - 2 * dpr
  let tira = q.tira ?? null
  if (onda) {
    const sirve = tira && tira.onda === onda && tira.p === p && tira.ventana === ventana && tira.W === W && tira.H === H && t0 >= tira.s0 && t1 <= tira.s0 + TIRA * ventana
    if (!sirve) {
      // la tira arranca una ventana y media antes: alcanza para ir para adelante (lo normal) y un poco para atrás
      const s0 = t0 - ventana * 1.5, l = lienzoAparte(W * TIRA, H)
      if (l) { bandas(l.c, onda, p, s0, s0 + TIRA * ventana, W * TIRA, medio, mitad); tira = { cv: l.cv, s0, ventana, W, H, onda, p } } else tira = null
    }
    if (tira) c.drawImage(tira.cv, ((t0 - tira.s0) / ventana) * W, 0, W, H, 0, 0, W, H)
    else bandas(c, onda, p, t0, t1, W, medio, mitad)
    // lo que ya sonó, apenas más apagado (el cursor es el presente)
    c.fillStyle = rgba(hexRgb(p.fondo) ?? [14, 16, 19], 0.42); c.fillRect(0, arriba, Math.round(W / 2), H - arriba)
  }
  // la grilla: golpes finos y tenues; el 1 de cada compás más marcado; el número de compás chico arriba, solo cada tanto
  c.font = `${9.5 * dpr}px system-ui, sans-serif` // idioma-ok (tipo de letra)
  c.textBaseline = 'top'
  for (const m of marcasZoom(gs, t0, t1, W / dpr)) {
    const x = Math.round(xDe(m.t))
    if (m.tipo === 'golpe') { c.fillStyle = 'rgba(255,255,255,.13)'; c.fillRect(x, arriba, Math.max(1, dpr), H - arriba); continue }
    c.fillStyle = 'rgba(255,255,255,.42)'; c.fillRect(x, 0, Math.max(1, Math.round(1.5 * dpr)), H)
    if (m.numero != null) { c.fillStyle = 'rgba(255,255,255,.75)'; c.fillText(String(m.numero), x + 4 * dpr, 2 * dpr) }
  }
  // los cues: su color, un triangulito arriba y un palito corto (nada que cruce toda la onda); el nombre abajo, chiquito
  c.textBaseline = 'alphabetic'
  for (const k of cues) {
    if (k.t < t0 - 1 || k.t > t1 + 1) continue
    const x = Math.round(xDe(k.t)), col = k.color ?? CUE_ROJO
    c.fillStyle = col; c.globalAlpha = 0.55; c.fillRect(x, 0, Math.max(1, dpr), H * 0.45); c.globalAlpha = 1
    triangulo(c, x, 0, 5 * dpr, true)
    if (k.nombre) { const w = c.measureText(k.nombre).width; c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(x + 3 * dpr, H - 15 * dpr, w + 8 * dpr, 13 * dpr); c.fillStyle = col; c.fillText(k.nombre, x + 7 * dpr, H - 5 * dpr) }
  }
  cursor(c, Math.round(W / 2), H, dpr)
  triangulo(c, Math.round(W / 2), 0, 5 * dpr, true); triangulo(c, Math.round(W / 2), H, 5 * dpr, false)
  c.fillStyle = 'rgba(255,255,255,.4)'; c.textAlign = 'right'; c.fillText(`${Math.round(ventana)} s`, W - 6 * dpr, H - 5 * dpr); c.textAlign = 'left' // idioma-ok (segundos)
  return tira
}

/** La onda de abajo ya pintada a este tamaño: entera en gris y entera en color (cada cuadro muestra el color hasta lo escuchado). */
export interface CapasBajo { w: number; h: number; onda: OndaFina; gs: Golpe[]; p: Paleta; dur: number; gris: HTMLCanvasElement; color: HTMLCanvasElement }
export interface PedidoBajo { t: number; total: number; onda: OndaFina; gs: Golpe[]; cues: Cue[]; p: Paleta; cols?: CapasBajo }

/** Las columnas del tema entero a este ancho (se arman una vez por ancho y se guardan: el cuadro solo las pinta). */
export function columnasBajo(o: OndaFina, W: number, duracion: number) {
  return { w: W, total: columnas(o.total, o.porSeg, 0, duracion, W), graves: columnas(o.graves, o.porSeg, 0, duracion, W) }
}

/** La onda de abajo, que es también la barra de avance: lo escuchado en color, el resto gris, cues arriba y un compás cada 16 apenas insinuado. */
export function dibujarBajo(cv: HTMLCanvasElement, q: PedidoBajo): PedidoBajo['cols'] {
  const r = preparar(cv)
  if (!r) return q.cols
  const { c, W, H, dpr } = r, { t, total, onda, gs, cues, p } = q
  const dur = total > 0 ? total : onda.total.length / onda.porSeg
  const arriba = (H > 44 * dpr ? 9 : 6) * dpr, medio = (H + arriba) / 2, mitad = (H - arriba) / 2 - dpr, hecho = columnasHechas(t, dur, W)
  let k = q.cols
  if (!k || k.w !== W || k.h !== H || k.onda !== onda || k.gs !== gs || k.p !== p || k.dur !== dur) {
    const cols = columnasBajo(onda, W, dur), gris = lienzoAparte(W, H), color = lienzoAparte(W, H)
    if (!gris || !color) return q.cols
    gris.c.fillStyle = 'rgba(122,130,144,.5)'; silueta(gris.c, cols.total, medio, mitad)
    gris.c.fillStyle = 'rgba(160,168,182,.4)'; silueta(gris.c, cols.graves, medio, mitad)
    color.c.fillStyle = rgba(mezcla(p.acento, [20, 12, 6], 0.25), 0.8); silueta(color.c, cols.total, medio, mitad)
    color.c.fillStyle = rgba(p.acento, 1); silueta(color.c, cols.graves, medio, mitad)
    for (const l of [gris.c, color.c]) { l.fillStyle = 'rgba(255,255,255,.1)'; for (const s of marcasBajo(gs)) l.fillRect(Math.round((s / dur) * W), arriba, Math.max(1, dpr), H - arriba) }
    k = { w: W, h: H, onda, gs, p, dur, gris: gris.cv, color: color.cv }
  }
  c.drawImage(k.gris, 0, 0)
  const x = Math.min(W, Math.max(0, Math.round(hecho)))
  if (x > 0) c.drawImage(k.color, 0, 0, x, H, 0, 0, x, H)
  for (const q2 of cues) { c.fillStyle = q2.color ?? CUE_ROJO; triangulo(c, Math.round((q2.t / dur) * W), 0, 3.5 * dpr, true) }
  cursor(c, Math.min(W - dpr, Math.max(dpr, hecho)), H, dpr)
  return k
}
