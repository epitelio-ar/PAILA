// El registro de uso del modo creador (los tipos y la limpieza en @paila/shared/uso; la pantalla lo mira con @paila/diseno uso.ts):
// cada clic y cada tramo de scroll de PAILA y NAPIA, en `<datos de PAILA>/uso/<día>.jsonl`, solo con el modo creador prendido.
// Un clic suelto (algo con la manito que no es un control, o insistir) va además a los tropiezos, como desde el 14/12 (M28).
// `resumirUso` arma lo que dice `npm run uso`: dónde se insistió, qué se tocó que no era botón, qué hubo que bajar a buscar y dónde
// se fue y se volvió con el scroll sin tocar nada.
import fs from 'node:fs'
import path from 'node:path'
import { creadorActivo } from './creador'
import { anotarTropiezo } from './tropiezos'
import { limpiarUso, type ClicUso, type EventoUso, type ScrollUso } from '@paila/shared/uso'

export const CARPETA_USO = 'uso'
/** Por día, como mucho esto (un día entero de uso con mucho scroll ocupa bastante menos). */
const MAX_DIA = 8 * 1024 * 1024

const dos = (n: number) => String(n).padStart(2, '0')
const dia = (d: Date) => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`

export type Anotado = EventoUso & { hora: string; app: 'PAILA' | 'NAPIA'; version: string }

/** Anota lo que llegó de la pantalla (limpio) si el modo creador está prendido en `datos`. Nunca falla. Devuelve si se anotó. */
export function anotarUso(datos: string, app: 'PAILA' | 'NAPIA', version: string, crudo: unknown, ahora = new Date()): boolean {
  try {
    const e = limpiarUso(crudo)
    if (!e || !creadorActivo(datos)) return false
    if (e.tipo === 'clic' && e.como) anotarTropiezo(datos, { app, tipo: 'clicSuelto', detalle: { pantalla: e.pantalla, elemento: e.elemento, como: e.como } }, version, ahora)
    const dir = path.join(datos, CARPETA_USO)
    fs.mkdirSync(dir, { recursive: true })
    const f = path.join(dir, `${dia(ahora)}.jsonl`)
    try { if (fs.statSync(f).size > MAX_DIA) return false } catch { /* todavía no existe */ }
    fs.appendFileSync(f, `${JSON.stringify({ hora: ahora.toISOString(), app, version, ...e })}\n`)
    return true
  } catch { return false }
}

/** Lo anotado en esos días (`AAAA-MM-DD`; sin días, todo), del más viejo al más nuevo. */
export function leerUso(datos: string, dias?: string[]): Anotado[] {
  const dir = path.join(datos, CARPETA_USO)
  let archivos: string[] = []
  try { archivos = fs.readdirSync(dir).filter((x) => x.endsWith('.jsonl') && (!dias || dias.includes(x.slice(0, -6)))).sort() } catch { return [] }
  return archivos.flatMap((a) => fs.readFileSync(path.join(dir, a), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l) as Anotado] } catch { return [] } }))
}

/** Insistir: el mismo lugar tocado así de seguido cuenta como una racha. */
const RACHA_MS = 2500
/** Dos tramos de scroll en la misma caja, sin un clic en el medio y con menos que esto entre los dos, son una sola ida. */
const JUNTOS_MS = 20_000

export interface ResumenUso {
  clics: number
  scrolls: number
  /** Rachas de clics sobre lo mismo (3 o más seguidos, aunque sea un botón: si respondiera al primero no haría falta). */
  insistio: { app: string; pantalla: string; que: string; veces: number; hora: string }[]
  /** Lo que se tocó y no es un control (tiene la manito, o se insistió). */
  noEsBoton: { app: string; pantalla: string; que: string; veces: number }[]
  /** Lo que se tocó estando más abajo de la primera pantalla: hubo que bajar para encontrarlo. */
  bajoParaTocar: { app: string; pantalla: string; que: string; veces: number; px: number }[]
  /** Fue y volvió con el scroll sin tocar nada en el medio: buscaba algo que no veía (o no estaba). */
  idaYVuelta: { app: string; pantalla: string; donde: string; bajo: number; alto: number; hora: string }[]
  /** Dónde se movió más el scroll (px en total). */
  masScroll: { app: string; pantalla: string; px: number }[]
}

const queDe = (c: ClicUso) => c.control ?? c.elemento

/** El resumen de lo anotado, para encontrar dónde se tocó de más o se scrolleó sin necesidad. */
export function resumirUso(eventos: Anotado[]): ResumenUso {
  const clics = eventos.filter((e): e is Anotado & ClicUso => e.tipo === 'clic')
  const scrolls = eventos.filter((e): e is Anotado & ScrollUso => e.tipo === 'scroll')
  const t = (e: Anotado) => Date.parse(e.hora)
  // rachas: el mismo control (o lo mismo, si no es control) tocado seguido, 3 o más veces
  const insistio: ResumenUso['insistio'] = []
  for (let i = 0; i < clics.length;) {
    let j = i + 1
    while (j < clics.length && clics[j].app === clics[i].app && queDe(clics[j]) === queDe(clics[i]) && t(clics[j]) - t(clics[j - 1]) < RACHA_MS) j++
    if (j - i >= 3) insistio.push({ app: clics[i].app, pantalla: clics[i].pantalla, que: queDe(clics[i]), veces: j - i, hora: clics[i].hora })
    i = j
  }
  const contar = <T extends { veces: number }>(m: Map<string, T>, k: string, nuevo: () => T, sumar?: (x: T) => void) => {
    const x = m.get(k) ?? nuevo(); x.veces++; sumar?.(x); m.set(k, x)
  }
  const noEsBoton = new Map<string, ResumenUso['noEsBoton'][number]>()
  for (const c of clics) if (c.como) contar(noEsBoton, `${c.app}|${c.pantalla}|${c.elemento}`, () => ({ app: c.app, pantalla: c.pantalla, que: c.elemento, veces: 0 }))
  const bajo = new Map<string, ResumenUso['bajoParaTocar'][number]>()
  for (const c of clics) {
    if (c.alto <= 0 || c.bajado <= 0 || c.y <= c.alto) continue
    contar(bajo, `${c.app}|${c.pantalla}|${queDe(c)}`, () => ({ app: c.app, pantalla: c.pantalla, que: queDe(c), veces: 0, px: 0 }), (x) => { x.px = Math.max(x.px, c.y - c.alto) })
  }
  // ida y vuelta: se juntan los tramos seguidos de una misma caja (sin un clic de esa app en el medio)
  const idaYVuelta: ResumenUso['idaYVuelta'] = []
  const abiertos = new Map<string, { s: Anotado & ScrollUso; max: number; fin: number; ultimo: number }>()
  const cerrar = (k: string) => {
    const a = abiertos.get(k); abiertos.delete(k)
    if (!a) return
    const bajo = a.max - a.s.desde
    if (a.s.alto > 0 && bajo > a.s.alto / 2 && a.fin - a.s.desde < a.s.alto / 4) idaYVuelta.push({ app: a.s.app, pantalla: a.s.pantalla, donde: a.s.donde, bajo, alto: a.s.alto, hora: a.s.hora })
  }
  for (const e of eventos) {
    if (e.tipo === 'clic') { for (const k of [...abiertos.keys()]) if (k.startsWith(`${e.app}|`)) cerrar(k); continue }
    const k = `${e.app}|${e.pantalla}|${e.donde}`
    const a = abiertos.get(k)
    if (a && t(e) - a.ultimo < JUNTOS_MS) { a.max = Math.max(a.max, e.max); a.fin = e.fin; a.ultimo = t(e); continue }
    cerrar(k)
    abiertos.set(k, { s: e, max: e.max, fin: e.fin, ultimo: t(e) })
  }
  for (const k of [...abiertos.keys()]) cerrar(k)
  const mas = new Map<string, ResumenUso['masScroll'][number]>()
  for (const s of scrolls) {
    const k = `${s.app}|${s.pantalla}`
    const x = mas.get(k) ?? { app: s.app, pantalla: s.pantalla, px: 0 }
    x.px += s.max - s.min; mas.set(k, x) // lo recorrido en el tramo
  }
  const porVeces = <T extends { veces: number }>(m: Map<string, T>) => [...m.values()].sort((a, b) => b.veces - a.veces)
  return {
    clics: clics.length, scrolls: scrolls.length, insistio, noEsBoton: porVeces(noEsBoton), bajoParaTocar: porVeces(bajo), idaYVuelta,
    masScroll: [...mas.values()].sort((a, b) => b.px - a.px).slice(0, 8),
  }
}
