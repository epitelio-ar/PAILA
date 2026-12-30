// Qué propone Arreglar arriba de todo: una sola cosa, la primera que valga (lo que llegó y falta guardar · copias idénticas · nombres y
// tapas · carpetas · lo que suena mal). Es una propuesta, no un diagnóstico: «Ahora no» pasa a la siguiente y no insiste con esa hasta
// que haya algo nuevo; «No me interesa» la saca de las cuentas hasta que la persona la vuelva a pedir. Sin nada, no inventa. Puro: lo
// que se dijo lo guarda la ventana (ui/src/arreglarDicho.ts). Tests: tests/arreglar-propone.test.ts.
import { PARTES_ARREGLAR, type ParteArreglar, type Partes } from './arreglar-partes'

/** Lo que la persona dijo de cada parte. `ahoraNo`: lo que se le había ofrecido esa vez (los renglones, o cuántos eran). */
export interface Dicho { ahoraNo: Partial<Record<ParteArreglar, string[] | number>>; noMeInteresa: ParteArreglar[] }
export const NADA_DICHO: Dicho = { ahoraNo: {}, noMeInteresa: [] }

export interface ParaProponer {
  partes: Partes
  /** Cuántos temas suenan mal (el estado de la colección); null si todavía no se sabe. */
  mal: number | null
  /** Todavía no eligió cómo van sus carpetas: cuántos temas esperan en Recibidos (no hay adónde mandarlos hasta que conteste). */
  sinForma?: number
}

/** Lo que se le ofrecería de esa parte: los renglones que aplica su botón, o cuántos son si no hay renglones que nombrar. */
export function loQueOfrece(p: ParaProponer, parte: ParteArreglar): string[] | number {
  if (parte === 'mal') return p.mal ?? 0
  const claves = p.partes[parte].aplica.map((f) => f.clave)
  return parte === 'llego' && !claves.length ? p.sinForma ?? 0 : claves
}
const cuantos = (x: string[] | number) => (typeof x === 'number' ? x : x.length)
/** ¿Hay algo que la vez del «Ahora no» no estaba? */
function hayNuevo(hoy: string[] | number, antes: string[] | number | undefined): boolean {
  if (antes == null) return true
  if (typeof hoy === 'number' || typeof antes === 'number') return cuantos(hoy) > cuantos(antes)
  const vistas = new Set(antes)
  return hoy.some((k) => !vistas.has(k))
}

export function queProponer(p: ParaProponer, dicho: Dicho = NADA_DICHO): ParteArreglar | null {
  return PARTES_ARREGLAR.find((parte) => {
    const hoy = loQueOfrece(p, parte)
    return cuantos(hoy) > 0 && !dicho.noMeInteresa.includes(parte) && hayNuevo(hoy, dicho.ahoraNo[parte])
  }) ?? null
}
/** ¿Queda algo, aunque ahora no se proponga? (para no decir «está todo al día» cuando solo dijo «Ahora no») */
export const quedaAlgo = (p: ParaProponer, dicho: Dicho = NADA_DICHO): boolean =>
  PARTES_ARREGLAR.some((x) => !dicho.noMeInteresa.includes(x) && (cuantos(loQueOfrece(p, x)) > 0 || (x !== 'mal' && p.partes[x].n > 0)))

export const decirAhoraNo = (d: Dicho, p: ParaProponer, parte: ParteArreglar): Dicho => ({ ...d, ahoraNo: { ...d.ahoraNo, [parte]: loQueOfrece(p, parte) } })
/** «No me interesa», o que vuelva a contar: al volver se olvida también el «Ahora no» de esa parte. */
export function decirNoMeInteresa(d: Dicho, parte: ParteArreglar, si: boolean): Dicho {
  const { [parte]: _, ...ahoraNo } = d.ahoraNo
  return { ahoraNo, noMeInteresa: [...d.noMeInteresa.filter((x) => x !== parte), ...(si ? [parte] : [])] }
}
/** Lo guardado, tal cual o vacío si no se entiende. */
export function leerDicho(json: string | null): Dicho {
  try {
    const d = JSON.parse(json ?? 'null') as Partial<Dicho> | null
    const es = (x: unknown): x is ParteArreglar => PARTES_ARREGLAR.includes(x as ParteArreglar)
    if (!d || typeof d !== 'object') return NADA_DICHO
    const ahoraNo = Object.fromEntries(Object.entries(d.ahoraNo ?? {}).filter(([k, v]) => es(k) && (typeof v === 'number' || (Array.isArray(v) && v.every((x) => typeof x === 'string')))))
    return { ahoraNo, noMeInteresa: Array.isArray(d.noMeInteresa) ? d.noMeInteresa.filter(es) : [] }
  } catch { return NADA_DICHO }
}
