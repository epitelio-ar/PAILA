// El registro de uso del modo creador (el autor, 16/12: «si registraste mis clics he toqueteado... incluido un scroll innecesario»;
// «¿el modo creador?»): con el modo creador prendido, PAILA y NAPIA anotan cada clic y cada tramo de scroll, para ver después dónde
// se tocó de más y dónde hubo que bajar para encontrar algo. Esto es lo que viaja de la pantalla al proceso principal y cómo se
// limpia al llegar (textos cortos, números enteros y acotados). Lo mira la pantalla: @paila/diseno (uso.ts); lo guarda y lo resume
// @paila/core/uso.ts; `npm run uso` lo muestra.

/** Un clic: dónde, en qué, si era un control y cuánto había que bajar para llegar. */
export interface ClicUso {
  tipo: 'clic'
  /** La sección o pantalla (la de la barra lateral). */
  pantalla: string
  /** Etiqueta, clases y el comienzo del texto de lo tocado (40 letras). */
  elemento: string
  /** El control que lo recibió (el botón, el enlace…), si el clic cayó adentro de uno. */
  control: string | null
  /** Clic suelto: algo con la manito que no es control ('parece'), o insistir sobre lo mismo ('insiste'). */
  como?: 'parece' | 'insiste'
  /** Cuánto estaba bajada la pantalla (px, sumando las cajas con scroll que lo contienen). */
  bajado: number
  /** Dónde estaba lo tocado, desde arriba de todo (px): más que `alto` = no se veía sin bajar. */
  y: number
  /** El alto de la ventana (px). */
  alto: number
}

/** Un tramo de scroll en una caja: de dónde arrancó, hasta dónde llegó (lo más abajo y lo más arriba) y dónde quedó. */
export interface ScrollUso {
  tipo: 'scroll'
  pantalla: string
  /** La caja que se movió (etiqueta y clases, sin texto). */
  donde: string
  desde: number
  max: number
  min: number
  fin: number
  /** Cuánto se puede bajar en esa caja (px). */
  rango: number
  /** El alto visible de la caja (px). */
  alto: number
  /** Cuánto duró el tramo (ms). */
  ms: number
}

export type EventoUso = ClicUso | ScrollUso

const corto = (v: unknown, n: number) => String(v ?? '').replace(/\s+/g, ' ').slice(0, n)
const px = (v: unknown) => { const x = Math.round(Number(v)); return Number.isFinite(x) ? Math.max(-1e6, Math.min(1e7, x)) : 0 }

/** Lo que llega de la pantalla, limpio: solo los campos conocidos, textos cortados y números enteros. null: no es un evento. */
export function limpiarUso(x: unknown): EventoUso | null {
  const e = (x ?? {}) as Record<string, unknown>
  if (e.tipo === 'clic') {
    return { tipo: 'clic', pantalla: corto(e.pantalla, 40), elemento: corto(e.elemento, 120), control: e.control == null ? null : corto(e.control, 120),
      ...(e.como === 'parece' || e.como === 'insiste' ? { como: e.como } : {}), bajado: px(e.bajado), y: px(e.y), alto: px(e.alto) }
  }
  if (e.tipo === 'scroll') {
    return { tipo: 'scroll', pantalla: corto(e.pantalla, 40), donde: corto(e.donde, 80), desde: px(e.desde), max: px(e.max), min: px(e.min), fin: px(e.fin),
      rango: px(e.rango), alto: px(e.alto), ms: px(e.ms) }
  }
  return null
}
