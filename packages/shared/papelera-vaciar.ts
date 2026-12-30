// La cuenta de «Vaciar papelera» (E154): lo que hay, separado por de dónde vino, y qué se pierde con lo elegido (archivos sin otra
// copia segura en tu música, renglones del Historial que ya no se van a poder deshacer, respaldos). Qué queda tildado: ante la duda,
// nada que no tenga otra copia. Pura: la usan la pantalla, Espacio y «Cómo está tu colección» (`librePapelera`) y los tests; lo de
// cada carpeta lo pone core/papelera-pierde.ts.
import type { DetallePapelera, OrigenPapelera, TrashFolder, TrashUsage } from './types'

/** El orden en que se muestran: primero lo que más duele perder. */
export const ORIGENES: readonly OrigenPapelera[] = ['reemplazos', 'deshechos', 'aMano', 'desconocido', 'repetidos', 'resto']

export interface ParteVaciar {
  origen: OrigenPapelera; keys: string[]; archivos: number; bytes: number; sinOtraCopia: number
  /** De los sin otra copia, los que tienen otra del mismo grupo de Duplicados que no es seguro que sea la misma grabación. */
  otraVersion: number
  /** Renglones del Historial que dejan de poder deshacerse, y cuántos archivos tienen. */
  renglones: number; deshacen: number
  /** En «Lo demás»: qué hay (lo que no es música, comprimidos, respaldos…). */
  detalles: DetallePapelera[]
}
export interface CuentaVaciar {
  /** Solo las partes que tienen algo, en el orden de `ORIGENES`. */
  partes: ParteVaciar[]
  /** Lo elegido: las carpetas que se borran y lo que eso pierde. */
  keys: string[]; archivos: number; bytes: number; sinOtraCopia: number; renglones: number; deshacen: number
  /** Respaldos que se borran: los cambios de tags que guardaban ya no vuelven el archivo idéntico a como era. */
  respaldos: number
  /** Sin otra copia, por parte (solo lo elegido y solo las que tienen alguno). */
  sinCopiaPor: { origen: OrigenPapelera; n: number }[]
}

/** Si la carpeta no trae el dato, ante la duda: lo que no se sabe qué es va aparte (y sin otra copia), salvo lo que seguro no es música. */
export function origenDe(f: TrashFolder): OrigenPapelera {
  if (f.origen) return f.origen
  return f.kind === 'limpieza' || f.kind === 'comprimido' || f.kind === 'respaldo' ? 'resto' : 'desconocido'
}
const sinCopiaDe = (f: TrashFolder) => Math.min(f.sinOtraCopia ?? (origenDe(f) === 'resto' ? 0 : f.files), f.files)

/** Arma las partes con `folders` (las tandas que entran) y suma lo que se pierde con las `elegidas`. */
export function cuentaVaciar(folders: readonly TrashFolder[], elegidas: ReadonlySet<OrigenPapelera>): CuentaVaciar {
  const cambiosDe = new Map<OrigenPapelera, Set<string>>()
  const partes = new Map<OrigenPapelera, ParteVaciar>()
  const usadas = folders.filter((f) => f.files > 0)
  for (const f of usadas) {
    const o = origenDe(f)
    const p = partes.get(o) ?? { origen: o, keys: [], archivos: 0, bytes: 0, sinOtraCopia: 0, otraVersion: 0, renglones: 0, deshacen: 0, detalles: [] }
    p.keys.push(f.key); p.archivos += f.files; p.bytes += f.bytes; p.sinOtraCopia += sinCopiaDe(f); p.otraVersion += Math.min(f.otraVersion ?? 0, sinCopiaDe(f)); p.deshacen += f.deshacen ?? 0
    if (f.detalle && !p.detalles.includes(f.detalle)) p.detalles.push(f.detalle)
    const c = cambiosDe.get(o) ?? new Set<string>()
    for (const k of f.cambios ?? []) c.add(k)
    cambiosDe.set(o, c); partes.set(o, p)
  }
  for (const [o, c] of cambiosDe) partes.get(o)!.renglones = c.size
  const lista = ORIGENES.map((o) => partes.get(o)).filter((p): p is ParteVaciar => !!p)
  const elegidas_ = lista.filter((p) => elegidas.has(p.origen))
  const todos = new Set<string>()
  for (const p of elegidas_) for (const k of cambiosDe.get(p.origen) ?? []) todos.add(k)
  const suma = (k: 'archivos' | 'bytes' | 'sinOtraCopia' | 'deshacen') => elegidas_.reduce((s, p) => s + p[k], 0)
  const keys = elegidas_.flatMap((p) => p.keys), dentro = new Set(keys)
  return {
    partes: lista, keys, archivos: suma('archivos'), bytes: suma('bytes'), sinOtraCopia: suma('sinOtraCopia'), renglones: todos.size, deshacen: suma('deshacen'),
    respaldos: usadas.filter((f) => dentro.has(f.key) && (f.detalle === 'respaldo' || f.kind === 'respaldo')).length,
    sinCopiaPor: elegidas_.filter((p) => p.sinOtraCopia > 0).map((p) => ({ origen: p.origen, n: p.sinOtraCopia })),
  }
}

/** Lo que la persona tildó o destildó, con lo que la parte tenía en ese momento (sus carpetas). */
export type Decisiones = ReadonlyMap<OrigenPapelera, { si: boolean; firma: string }>
export const firmaDe = (p: Pick<ParteVaciar, 'keys'>) => [...p.keys].sort().join('\n')

/**
 * Qué está tildado ahora. Sin decisión: solo lo que no pierde nada sin otra copia (si todo es así, vaciar sigue siendo un paso).
 * Tildado a mano: sigue tildado mientras la parte tenga lo mismo que cuando lo tildó; si cambió (otro filtro de días, la papelera
 * cambió) y ahora tiene algo sin otra copia, vuelve a quedar sin tildar. Destildado a mano: queda destildado.
 */
export function elegidasAhora(partes: readonly ParteVaciar[], dec: Decisiones = new Map()): Set<OrigenPapelera> {
  const out = new Set<OrigenPapelera>()
  for (const p of partes) {
    const d = dec.get(p.origen)
    if (!d ? p.sinOtraCopia === 0 : d.si && (d.firma === firmaDe(p) || p.sinOtraCopia === 0)) out.add(p.origen)
  }
  return out
}
/** ¿La papelera sigue como estaba en pantalla? Si no, el panel no ofrece borrar hasta mirarla de nuevo (lo nuevo no se borra a ciegas). */
export const mismaPapelera = (antes: TrashUsage, ahora: TrashUsage) => {
  const firma = (u: TrashUsage) => JSON.stringify(u.folders.map((f) => [f.key, f.files, f.origen, f.sinOtraCopia]))
  return firma(antes) === firma(ahora)
}
/**
 * Qué ofrece el panel. `vista`: la papelera como estaba al mostrarlo; `ahora`: como está. Si cambió, no ofrece borrar (hasta mirarla
 * de nuevo); si no, borra solo carpetas de lo que estaba en pantalla, aunque la cuenta traiga otra cosa.
 */
export function panelVaciar(vista: TrashUsage, ahora: TrashUsage, cuenta: Pick<CuentaVaciar, 'keys'>): { cambio: boolean; borrar: string[] | null } {
  const cambio = !mismaPapelera(vista, ahora)
  const enPantalla = new Set(vista.folders.map((f) => f.key))
  const keys = cuenta.keys.filter((k) => enPantalla.has(k))
  return { cambio, borrar: cambio || keys.length === 0 ? null : keys }
}
export const elegidasDeEntrada = (partes: readonly ParteVaciar[]) => elegidasAhora(partes)

/** Lo que se libera vaciando sin perder nada (lo que el panel trae tildado de entrada) y cuántos archivos no tienen otra copia. */
export interface LibrePapelera { bytes: number; files: number; sinCopia: number }
/** Para el Inicio (E176): la misma cuenta que el panel de vaciar al abrirse, sobre toda la papelera. */
export function librePapelera(u: Pick<TrashUsage, 'folders'>): LibrePapelera {
  const partes = cuentaVaciar(u.folders, new Set()).partes
  const c = cuentaVaciar(u.folders, elegidasDeEntrada(partes))
  return { bytes: c.bytes, files: c.archivos, sinCopia: partes.reduce((s, p) => s + p.sinOtraCopia, 0) }
}
/** Por debajo de esta parte de lo que ocupa, lo que se borra sin perder nada es «casi nada»: no se promete lugar ni se invita a vaciar. */
export const CASI_NADA = 0.05
/** Cómo está la papelera para el Inicio: todo se borra sin perder nada, una mezcla, o casi nada se puede borrar sin perder. */
export const comoEsta = (l: LibrePapelera, ocupa: number): 'todo' | 'mezcla' | 'casiNada' =>
  l.sinCopia === 0 ? 'todo' : l.bytes < ocupa * CASI_NADA ? 'casiNada' : 'mezcla'
