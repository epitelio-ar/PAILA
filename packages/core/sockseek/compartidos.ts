// NAPIA, «Qué se llevan de tu carpeta» (D215, 20/12/2026: el historial completo, qué temas se bajan más y la lista entera de lo que
// se comparte). Solo lectura y sin reloj (`ahora` entra por parámetro). Del registro de subidas que anota sockseek (--share-log:
// fecha, tamaño y tema, nunca quién) arma de una sola pasada el historial en columnas, lo más nuevo primero, y el ranking. Un mismo
// tema con otras mayúsculas en la ruta es el mismo (Windows no las distingue). Los renglones rotos se saltean y se cuentan; los de
// fecha más adelante que el reloj (como en la vista de hoy) se dejan para cuando llegue esa hora. El contrato está en
// @paila/shared/napia-compartidos; lo pide apps/napia/electron/compartidos.ts. Tests: tests/napia-compartidos.test.ts.
import { nombresDeCarpeta, temaLegible, type HistorialCompartido } from '@paila/shared/napia-compartidos'
import type { Subida } from './compartir'

const RENGLON = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\t(\d+)\t(.+)$/
/** Lo que se acepta más adelante que el reloj (el de la vista de hoy). */
export const MARGEN_FUTURO = 60_000

/** Los renglones del registro de subidas, y cuántos no tienen la forma esperada (los vacíos no cuentan como rotos). */
export function leerRegistroSubidas(texto: string): { subidas: Subida[]; rotos: number } {
  const subidas: Subida[] = []
  let rotos = 0
  for (const l of texto.split(/\r?\n/)) {
    if (!l.trim()) continue
    const m = RENGLON.exec(l)
    const fecha = m ? Date.parse(m[1]) : NaN
    if (m && Number.isFinite(fecha)) subidas.push({ fecha, bytes: Number(m[2]), tema: m[3] })
    else rotos++
  }
  return { subidas, rotos }
}

/** `hay`: el registro existe. `subidas` en el orden del archivo (el de las fechas, salvo que el reloj de la PC haya saltado). */
export function historialDe(todas: Subida[], rotos: number, hay: boolean, ahora: number): HistorialCompartido {
  const limite = ahora + MARGEN_FUTURO
  let futuras = 0, proxima: number | null = null
  const subidas: Subida[] = []
  for (const s of todas) {
    if (s.fecha <= limite) subidas.push(s)
    else { futuras++; if (proxima == null || s.fecha < proxima) proxima = s.fecha }
  }
  // lo más nuevo primero; el registro casi siempre ya viene en orden: entonces alcanza con darlo vuelta
  let enOrden = true
  for (let i = 1; i < subidas.length && enOrden; i++) if (subidas[i].fecha < subidas[i - 1].fecha) enOrden = false
  const orden = enOrden ? subidas.reverse() : subidas.sort((a, b) => b.fecha - a.fecha)
  const indice = new Map<string, number>()
  const rutas: string[] = []
  const fecha = new Array<number>(orden.length), bytes = new Array<number>(orden.length), cual = new Array<number>(orden.length)
  const veces: number[] = [], ultima: number[] = []
  let total = 0
  for (let i = 0; i < orden.length; i++) {
    const s = orden[i], clave = s.tema.toLowerCase()
    let k = indice.get(clave)
    if (k === undefined) { k = rutas.length; indice.set(clave, k); rutas.push(s.tema); veces.push(0); ultima.push(s.fecha) }
    veces[k]++
    fecha[i] = s.fecha; bytes[i] = s.bytes; cual[i] = k; total += s.bytes
  }
  // el nombre legible, sin número de pista salvo que dos de la misma carpeta queden iguales («01 - Preludio» y «07 - Preludio»)
  const legibles = rutas.map(temaLegible)
  const porCarpeta = new Map<string, number[]>()
  legibles.forEach((t, k) => { const c = t.donde.toLowerCase(); const v = porCarpeta.get(c); if (v) v.push(k); else porCarpeta.set(c, [k]) })
  for (const ks of porCarpeta.values()) {
    if (ks.length < 2) continue
    const titulos = nombresDeCarpeta(ks.map((k) => rutas[k].split(/[\\/]/).pop() ?? rutas[k]))
    ks.forEach((k, j) => { legibles[k].titulo = titulos[j] })
  }
  // los temas ya están en orden de su última vez (de más nueva a más vieja): ordenar por veces sin romper eso
  const rk = rutas.map((_, k) => k).sort((a, b) => veces[b] - veces[a] || a - b)
  return {
    hay, rotos, futuras, proxima, temas: legibles, fecha, bytes, cual,
    desde: orden.length ? orden[orden.length - 1].fecha : null,
    ranking: { cual: rk, veces: rk.map((k) => veces[k]), ultima: rk.map((k) => ultima[k]) },
    total: { temas: orden.length, bytes: total },
  }
}
