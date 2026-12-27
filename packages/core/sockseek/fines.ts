// Cómo terminó cada lista de NAPIA, guardado para que dure (E211, 25/12). PAILA lo usa para anotar lo que no se consiguió, así que no
// puede perderse. Hasta la 1.1.14 vivía en la memoria de NAPIA y en para-paila.json, que es otra cosa: en qué anda NAPIA ahora, rehecho
// entero cada 2 s (enlace.ts). Si ese archivo no se dejaba leer o guardar justo al terminar una lista y NAPIA se cerraba, el fin se perdía.
// Ahora cada fin va a `fines.json` de los datos de NAPIA, como los demás datos que tienen que durar (datos/archivo-cuidado.ts: si está
// tomado, espera al lado y se prueba de nuevo, también la próxima vez que abra NAPIA). para-paila.json los sigue llevando, copiados de
// acá, para una PAILA de antes. Lo escribe apps/napia/electron/enlace.ts y lo lee apps/paila/electron/enlacenapia.ts.
// Tests: tests/napia-fines.test.ts.
import path from 'node:path'
import { archivoCuidado, verSiSeDeja, type Definicion } from '../datos/archivo-cuidado'
import type { EntradaHistorial } from '@paila/shared/napia'
import { noConseguidosDe } from '@paila/shared/napia-en-curso'
import { contarTemas } from '@paila/shared/napia-cuantos'
import { MAX_FINES, cuantosSinConseguir, finesDe, nadieLosTenia, type EnlaceNapia, type FinLista } from './enlace'

export const ARCHIVO_FINES = 'fines.json'

/**
 * El fin de una lista, de su entrada del Historial. `noConseguidos` es solo lo que nadie tenía: PAILA lo anota «No está en Soulseek». Lo
 * que falló al bajar sí está, y lo que llegó y no sirvió (trucho, otra versión, no era música) también: se encontró y se apartó.
 */
export const finDe = (e: EntradaHistorial): Omit<FinLista, 'hora'> => ({
  lista: e.lista, entrada: e.id, bajados: e.bajados + (e.deAntes?.length ?? 0), ...(e.deAntes?.length ? { deAntes: e.deAntes.length, ...(e.porCorte ? { porCorte: true } : {}) } : {}), cortada: e.cortada || !!e.frenada, ...(e.paraEscuchar?.length ? { paraEscuchar: e.paraEscuchar.length } : {}),
  sinConseguir: noConseguidosDe(e), noConseguidos: e.faltan.filter((f) => f.estado === 'noEncontrado').map((f) => ({ artist: f.artist, title: f.title })),
})

/**
 * Lo que dice el aviso de PAILA cuando terminó una lista, o varias juntas. Una sola lleva sus números. Con varias se cuentan TEMAS, con la
 * suma de siempre (shared/napia-cuantos.ts) sobre sus entradas del Historial: la vuelta automática es otra lista con el mismo nombre, y
 * hasta el 26/12 un tema que faltaba en la lista y en sus vueltas se decía varias veces. El fin que no trae su entrada (una NAPIA de antes),
 * o que ya no está en el Historial, suma sus números. Lo que ya estaba en la carpeta y nunca se había avisado también es bajado, y se dice cuánto es (`deAntes`). `nadie`: de los que faltan, los que nadie tenía.
 */
export function contarFines(fines: FinLista[], historial: () => EntradaHistorial[]): { bajados: number; deAntes: number; porCorte: boolean; paraEscuchar: number; sinConseguir: number; nadie: number } {
  const ids = new Set(fines.flatMap((f) => f.entrada ?? [])), suyas = fines.length > 1 && ids.size ? historial().filter((e) => ids.has(e.id)) : []
  const estan = new Set(suyas.map((e) => e.id)), c = contarTemas(suyas), sueltos = fines.filter((f) => !f.entrada || !estan.has(f.entrada))
  const suma = (desde: number, cuantos: (f: FinLista) => number | undefined) => sueltos.reduce((n, f) => n + (cuantos(f) || 0), desde)
  return {
    bajados: suma(c.bajados, (f) => f.bajados), deAntes: suma([...c.deAntes.values()].flat().length, (f) => f.deAntes), porCorte: fines.every((f) => !f.deAntes || !!f.porCorte),
    paraEscuchar: suma(c.paraEscuchar, (f) => f.paraEscuchar), sinConseguir: suma(c.noConseguidos, cuantosSinConseguir),
    nadie: suma([...c.pendientes.values()].flat().filter((t) => t.estado === 'noEncontrado').length, (f) => nadieLosTenia(f).length),
  }
}

/**
 * ¿Esa entrada del Historial (la última) quedó sin su fin? Se guarda primero el Historial y después el fin: si la PC se apaga justo en el
 * medio, el Historial dice que llegaron 2 y a PAILA no se le avisó nunca. Las entradas de una NAPIA de antes no lo dicen (`conFin`).
 */
export const faltaSuFin = (fines: FinLista[], e: EntradaHistorial | undefined): boolean =>
  !!e?.conFin && !fines.some((f) => f.entrada === e.id) && Date.parse(e.fin) >= (fines.at(-1)?.hora ?? 0)

const esFin = (f: unknown): f is FinLista => !!f && typeof (f as FinLista).hora === 'number'
/** Se reconocen por su hora (cada fin lleva una más nueva que el de antes): sumar dos veces el mismo no cambia nada. */
const FINES: Definicion<FinLista[], { suma: FinLista[] }> = {
  que: 'avisos', vacio: () => [], valido: Array.isArray,
  aplicar: (hay, { suma }) => {
    const nuevos = suma.filter((f) => esFin(f) && !hay.some((x) => x?.hora === f.hora))
    return nuevos.length ? [...hay.filter(esFin), ...nuevos].sort((a, b) => a.hora - b.hora).slice(-MAX_FINES) : hay
  },
}

/** Los fines de esta NAPIA: `leer` trae también los que esperan para guardarse; `sabido` es false mientras el archivo no se dejó leer ni una vez. */
export function finesGuardados(carpetaDatos: string) {
  const a = archivoCuidado(path.join(carpetaDatos, ARCHIVO_FINES), FINES)
  return { leer: (): FinLista[] => a.leer().filter(esFin), sumar: (fines: FinLista[]) => { if (fines.length) a.cambiar({ suma: fines }) }, get sabido() { return a.sabido } }
}

/**
 * Todos los fines que PAILA puede ver, del más viejo al más nuevo: los guardados (con los que esperan al lado) de la primera carpeta de
 * datos de NAPIA que los tenga, más los del enlace (una NAPIA de antes los deja solo ahí). null: hay y ahora no se dejan leer; no se sabe,
 * se mira en la vuelta siguiente (PAILA anota los fines por su hora: uno viejo que apareciera después de uno más nuevo ya no se anotaría).
 */
export function todosLosFines(carpetas: string[], e: EnlaceNapia | null): FinLista[] | null {
  const porHora = new Map(finesDe(e).map((f) => [f.hora, f]))
  for (const d of carpetas) {
    const r = verSiSeDeja(path.join(d, ARCHIVO_FINES), FINES)
    if (r === null) return null
    if (r === undefined) continue
    for (const f of r.filter(esFin)) porHora.set(f.hora, f)
    break
  }
  return [...porHora.values()].sort((a, b) => a.hora - b.hora)
}
