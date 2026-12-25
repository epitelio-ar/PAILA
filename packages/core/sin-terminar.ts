// Lo que quedó a medias y no se pudo terminar aunque su disco está: por qué, cuántas veces se probó y si PAILA ya dejó de probar cada rato
// (reintento.ts). Lo anotan recovery.ts y recoverywatch.ts; lo leen también los chequeos (ops/checks.ts) y el vaciado (purge.ts), para no decir
// «en un rato» cuando ya no se prueba. Vive en la memoria, porque lo que falla puede ser justo la base: la anotación sigue abierta en el
// diario, y al abrir PAILA de nuevo se empieza otra vez de cero.
import path from 'node:path'
import type { Causa } from './causas'
import { fraseDe } from './causas'
import type { Db } from './db'
import { Senal, seRinde } from './reintento'

export interface Falla {
  causa: Causa; motivo: string; /** ¿Está su disco ahora? */ presente: () => boolean; veces: number
  /** Ya no se prueba cada rato: recién con la señal, si vuelve el disco, al abrir PAILA o si lo pide la persona. */
  dejada: boolean
  senal: Senal | null; /** Este intento es por la señal. */ despierta: boolean
}

const fallas = new WeakMap<Db, Map<number, Falla>>()
export const fallasDe = (db: Db) => { let m = fallas.get(db); if (!m) fallas.set(db, m = new Map()); return m }

/** Anota que la anotación `id` del diario volvió a fallar con `e`. `carpeta`: la de su disco, para saber si se hizo lugar. */
export function anotarIntento(db: Db, id: number, e: unknown, causa: Causa, presente: () => boolean, carpeta: string | null) {
  const m = fallasDe(db), antes = m.get(id), veces = (antes?.veces ?? 0) + 1, dejada = seRinde(causa, veces)
  const base = db.location()
  const senal = dejada ? new Senal(causa, e, [carpeta, base && path.dirname(base)], antes?.despierta) : null
  m.set(id, { causa, motivo: fraseDe(e, causa), presente, veces, dejada, senal, despierta: false })
}

/** Las que ya no se prueban cada rato. Si se fue su disco, se vuelve a empezar: cuando lo conecten, PAILA lo termina sola, como dice el aviso. */
export function dejadas(db: Db): Set<number> {
  const m = fallasDe(db)
  for (const f of m.values()) if (f.dejada && !f.presente()) Object.assign(f, { veces: 0, dejada: false, senal: null })
  return new Set([...m].filter(([, f]) => f.dejada).map(([id]) => id))
}

/** De las que ya no se prueban, a cuáles se les fue recién lo que las frenaba: se prueban una vez. */
export function despertar(db: Db): Set<number> {
  const m = [...fallasDe(db)].filter(([, f]) => f.dejada && f.presente() && f.senal?.llego())
  for (const [, f] of m) f.despierta = true
  return new Set(m.map(([id]) => id))
}

/** ¿Queda algo que se sigue probando solo? */
export const probando = (db: Db) => [...fallasDe(db).values()].some((f) => !f.dejada && f.presente())

/** ¿Esta anotación ya no se prueba cada rato? */
export const dejada = (db: Db, id: number) => !!fallas.get(db)?.get(id)?.dejada

/** La persona pidió probar de nuevo: vuelve a tener todos sus intentos. */
export const probarOtraVez = (db: Db) => { for (const f of fallasDe(db).values()) Object.assign(f, { veces: 0, dejada: false, senal: null }) }

/** Los motivos por los que la última vez algo no se pudo terminar (sin lo que está en un disco que ya no está). */
export const motivosSinTerminar = (db: Db) => [...new Set([...fallasDe(db).values()].filter((f) => f.presente()).map((f) => f.motivo))]
