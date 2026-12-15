// NAPIA: el resumen del registro del flujo de una lista (registro-flujo.ts), para ver dónde se va el tiempo: cuánto tarda cada tema
// desde que se busca hasta que elige una copia, desde que la elige hasta el primer byte (la cola de esa persona) y hasta terminar;
// cuántos intentos fallan y por qué, y lo que hizo NAPIA (otra copia, atascos, vueltas). Puro: recibe los renglones. Lo muestra
// `npm run flujo` (scripts/flujo.ts). Tests: tests/napia-1-1-6.test.ts.
import type { Paso } from './registro-flujo'

export interface TiempoTema { tema: string; buscar?: number; cola?: number; bajar?: number; total?: number; como?: string; copias?: number; intentos: number }
export interface ResumenFlujo {
  duracion: number
  temas: TiempoTema[]
  /** La mediana de cada tramo (ms), de los temas que lo tienen. */
  mediana: { buscar?: number; cola?: number; bajar?: number }
  fallas: Record<string, number>
  napia: Record<string, number>
}

const mediana = (xs: number[]) => { if (!xs.length) return undefined; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)] }

export function resumirFlujo(pasos: Paso[]): ResumenFlujo {
  const por = new Map<string, { busca?: number; elige?: number; byte?: number; fin?: number; como?: string; copias?: number; intentos: number }>()
  const fallas: Record<string, number> = {}, napia: Record<string, number> = {}
  for (const p of pasos) {
    if (!p.tema || !['busca', 'elige', 'primerByte', 'termina', 'falla'].includes(p.que)) { if (p.que !== 'empieza') napia[p.que] = (napia[p.que] ?? 0) + 1; continue }
    const x = por.get(p.tema) ?? { intentos: 0 }
    por.set(p.tema, x)
    if (p.que === 'busca') x.busca ??= p.t
    else if (p.que === 'elige') { x.elige = p.t; x.byte = undefined; x.intentos++; x.copias = typeof p.copias === 'number' ? p.copias : x.copias }
    else if (p.que === 'primerByte') x.byte ??= p.t
    else if (p.que === 'termina') { x.fin = p.t; x.como = String(p.como) }
    else { const e = String(p.error ?? 'otro'); fallas[e] = (fallas[e] ?? 0) + 1 }
  }
  const temas: TiempoTema[] = [...por].map(([tema, x]) => ({
    tema, como: x.como, copias: x.copias, intentos: x.intentos,
    buscar: x.busca != null && x.elige != null ? x.elige - x.busca : undefined,
    cola: x.elige != null && x.byte != null ? x.byte - x.elige : undefined,
    bajar: x.byte != null && x.fin != null ? x.fin - x.byte : undefined,
    total: x.busca != null && x.fin != null ? x.fin - x.busca : undefined,
  }))
  const de = (k: 'buscar' | 'cola' | 'bajar') => mediana(temas.map((t) => t[k]).filter((v): v is number => v != null))
  return { duracion: pasos.length ? pasos[pasos.length - 1].t : 0, temas, mediana: { buscar: de('buscar'), cola: de('cola'), bajar: de('bajar') }, fallas, napia }
}
