// NAPIA: compartir una carpeta en Soulseek (decisión del autor para la 1.1, 13/12/2026: las reglas de Soulseek no admiten
// clientes automáticos que no compartan). De fábrica no se comparte nada hasta que la persona elige una carpeta. Lo comparte el
// servidor de sockseek de la conexión única (servidor.ts) con el parche compartir.patch (desde 3.1.0-napia.5): solo audio, solo
// para leer, con límites. Acá, lo que se decide sin tocar la máquina: qué carpeta se puede elegir (nunca una de trabajo de PAILA,
// la raíz de un disco ni una carpeta de datos de NAPIA o PAILA) y qué se le pasa a sockseek. Tests: tests/napia-compartir.test.ts.
import path from 'node:path'
import { aceptaCompartir, aceptaExcluir, aceptaRegistro } from './config'

export interface Compartir {
  /** La carpeta compartida; null: no se comparte nada (de fábrica). */
  carpeta: string | null
  /** Subidas a la vez (una por persona: lo fija la biblioteca de Soulseek). */
  subidas: number
  /** Velocidad máxima de subida, en KB/s. */
  velocidadKib: number
  /** Mientras NAPIA baja, las subidas esperan (para conexiones lentas). */
  pausarAlBajar: boolean
  /** Seguir compartiendo al prender la compu (NAPIA arranca oculta, en la bandeja de Windows). Apagado de fábrica. */
  alPrender: boolean
}

export const COMPARTIR_FABRICA: Compartir = { carpeta: null, subidas: 2, velocidadKib: 500, pausarAlBajar: false, alPrender: false }

/** Lo guardado, con los límites dentro de lo razonable (lo de fábrica si falta algo). */
export function compartirDe(g: Partial<Compartir> | null | undefined): Compartir {
  const n = (v: unknown, min: number, max: number, def: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : def)
  return {
    carpeta: typeof g?.carpeta === 'string' && g.carpeta ? g.carpeta : null,
    subidas: n(g?.subidas, 1, 10, COMPARTIR_FABRICA.subidas),
    velocidadKib: n(g?.velocidadKib, 50, 100_000, COMPARTIR_FABRICA.velocidadKib),
    pausarAlBajar: g?.pausarAlBajar === true,
    alPrender: g?.alPrender === true,
  }
}

export type NoSePuede = 'raiz' | 'trabajo' | 'datos'

/**
 * ¿Se puede compartir esa carpeta? Nunca la raíz de un disco, nada que pase por una carpeta «PAILA-trabajo» y nada que sea, esté
 * adentro o contenga una carpeta de datos (`datos`: las de NAPIA y PAILA, donde están la cuenta y la base). null: se puede.
 */
export function noSePuedeCompartir(carpeta: string, datos: string[]): NoSePuede | null {
  const full = path.resolve(carpeta)
  const partes = full.split(/[\\/]+/).filter(Boolean)
  if (partes.length < 2) return 'raiz'
  if (partes.some((p) => p.toLowerCase() === 'paila-trabajo')) return 'trabajo'
  const adentro = (a: string, b: string) => { const r = path.relative(b, a); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)) }
  if (datos.some((d) => adentro(full, path.resolve(d)) || adentro(path.resolve(d), full))) return 'datos'
  return null
}

/** Lo que se le pasa al servidor de sockseek (nada si no se comparte, si la carpeta no se puede o si sockseek no sabe compartir).
 * `registro`: donde sockseek anota cada subida terminada (--share-log). `fuera`: el archivo con lo que nunca se comparte
 * (--share-exclude, una ruta por renglón; si sockseek no lo puede leer, no comparte nada). */
export function argsCompartir(c: Compartir, pausa: string, version: string | null, datos: string[], registro?: string, fuera?: string): string[] {
  if (!c.carpeta || !aceptaCompartir(version) || noSePuedeCompartir(c.carpeta, datos)) return []
  return ['--share', c.carpeta, '--upload-slots', String(c.subidas), '--upload-speed-limit-kib', String(c.velocidadKib), '--share-pause-file', pausa,
    ...(registro && aceptaRegistro(version) ? ['--share-log', registro] : []), ...(fuera && aceptaExcluir(version) ? ['--share-exclude', fuera] : [])]
}

/** Los tipos de carpeta de PAILA que nunca se comparten: Inéditos (demos, promos, lo que te pasaron antes de que salga), Producción (samples, stems) y Excluir. */
export const PRIVADAS = ['proyectos', 'produccion', 'excluir'] as const

/** De las reglas de PAILA (carpeta o archivo, relativa a su raíz) y dónde está cada raíz, las rutas que nunca se comparten. */
export function rutasPrivadas(reglas: { raiz: string | null; rel: string; kind: string }[]): string[] {
  return reglas.filter((r) => r.raiz && (PRIVADAS as readonly string[]).includes(r.kind)).map((r) => path.join(r.raiz!, ...r.rel.split('/')))
}

/** Una subida terminada, como la anota sockseek (--share-log): fecha UTC, bytes y el tema; nunca quién se lo bajó. */
export interface Subida { fecha: number; bytes: number; tema: string }

/** Los renglones del registro de subidas (los que no tienen la forma esperada se saltean). */
export function leerSubidas(texto: string): Subida[] {
  const out: Subida[] = []
  for (const l of texto.split(/\r?\n/)) {
    const m = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)\t(\d+)\t(.+)$/.exec(l)
    const fecha = m ? Date.parse(m[1]) : NaN
    if (m && Number.isFinite(fecha)) out.push({ fecha, bytes: Number(m[2]), tema: m[3] })
  }
  return out
}

export const SEMANA_MS = 7 * 24 * 3600_000

/** Cuántos temas se compartieron en los últimos 7 días (y cuántos bytes). */
export function subidasDeLaSemana(subidas: Subida[], ahora: number): { temas: number; bytes: number } {
  const recientes = subidas.filter((s) => s.fecha > ahora - SEMANA_MS && s.fecha <= ahora + 60_000)
  return { temas: recientes.length, bytes: recientes.reduce((a, s) => a + s.bytes, 0) }
}

/** El registro, achicado a lo de los últimos 30 días (para que no crezca sin fin); null si no hace falta achicarlo. */
export function podarSubidas(texto: string, ahora: number): string | null {
  const todas = leerSubidas(texto), quedan = todas.filter((s) => s.fecha > ahora - 30 * 24 * 3600_000)
  if (quedan.length === todas.length && todas.length === texto.split(/\r?\n/).filter(Boolean).length) return null
  return quedan.map((s) => `${new Date(s.fecha).toISOString().replace(/\.\d{3}Z$/, 'Z')}\t${s.bytes}\t${s.tema}\n`).join('')
}
