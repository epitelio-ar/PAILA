// NAPIA: lo que se le da a cada sockseek de la lista continua (continua.ts). Una lista de sockseek (--input-type list) con un
// renglón por CSV: el de los temas de siempre y uno por cada tema que se pide de nuevo, con sus propios usuarios vetados como
// condición de ese renglón ("banned-users=ana,beto"). Probado el 08/12 con el sockseek de verdad en modo simulado
// (--mock-files-dir, sin cuenta ni red): la condición vale solo para ese CSV, y una condición inventada da error. Antes, la otra
// fuente vetaba a los usuarios de todos los truchos para todos los temas de la vuelta.
// Un CSV por reintento (y no `s:"artist=…, title=…"`): un título con coma ("Rebelde, agitador y revolucionario") no se rompe.
// sockseek guarda lo de cada CSV en <trabajo>/<lista>/<nombre del CSV>/: el reparto (carpetas.ts) mira toda la carpeta de trabajo.
// El índice de sockseek saltea lo que dice "bajado" aunque el archivo ya no esté (probado el 08/12): lo trucho se saca del índice
// antes de pedirlo de nuevo (`olvidarEnIndice`). Tests: tests/napia-continua.test.ts.
import fs from 'node:fs'
import path from 'node:path'
import { csvRows } from '../listparse'
import { sockseekCsv, type ExportTrack } from '../listexport'

/** Un tema pedido de nuevo: sus vetados y, según la vuelta (relevo.ts, FORMAS), una preferencia (`pref`: «format=mp3») o solo el título. */
export interface Reintento<R extends ExportTrack = ExportTrack> { fila: R; vetados: string[]; pref?: string; soloTitulo?: boolean }

/**
 * Una lista de sockseek: cada ruta entre comillas y, si hay, sus condiciones y sus condiciones preferidas (sockseek separa cada
 * una con ";"). La preferida del renglón le gana a la de siempre (probado el 08/12 en modo simulado: con --pref-format flac y
 * "format=mp3" en el renglón, bajó el MP3).
 */
export function lineaLista(csv: string, vetados: string[] = [], pref?: string): string {
  const ok = vetados.filter((u) => u && !/[,;"\r\n]/.test(u))
  const cond = ok.length ? `banned-users=${ok.join(',')}` : ''
  return `"${csv.replace(/\\/g, '/')}"${cond || pref ? `    "${cond}"` : ''}${pref ? `    "${pref.replace(/"/g, '')}"` : ''}`
}

/**
 * Escribe la entrada de una corrida en `dir`: `<nombre>.txt` (la lista) y sus CSV (`<nombre>.csv` con los temas de siempre y
 * `<nombre> - reintento N.csv`, uno por tema pedido de nuevo). Los reintentos van primero: arrancan antes. `dirigidos`: los temas
 * que van derecho a un archivo ya mirado (`slsk://…`, mirado.ts), al final. Devuelve la lista.
 */
export function escribirEntrada<R extends ExportTrack>(dir: string, nombre: string, filas: R[], reintentos: Reintento<R>[], dirigidos: string[] = []): string {
  fs.mkdirSync(dir, { recursive: true })
  // lo de una corrida anterior (los reintentos cambian de una a otra)
  for (const f of fs.readdirSync(dir)) if (f.startsWith(`${nombre} - reintento `)) fs.rmSync(path.join(dir, f), { force: true })
  const lineas: string[] = []
  reintentos.forEach((r, i) => {
    const csv = path.join(dir, `${nombre} - reintento ${i + 1}.csv`)
    // solo el título: el CSV sin artista (sockseek busca solo el título; probado el 08/12 en modo simulado)
    fs.writeFileSync(csv, sockseekCsv([r.soloTitulo ? { ...r.fila, artist: '' } : r.fila]))
    lineas.push(lineaLista(csv, r.vetados, r.pref))
  })
  if (filas.length) {
    const csv = path.join(dir, `${nombre}.csv`)
    fs.writeFileSync(csv, sockseekCsv(filas))
    lineas.push(lineaLista(csv))
  }
  for (const e of dirigidos) if (!/["\r\n]/.test(e)) lineas.push(`"${e}"`)
  const lista = path.join(dir, `${nombre}.txt`)
  fs.writeFileSync(lista, lineas.join('\r\n') + '\r\n')
  return lista
}

const cell = (v: string) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

/** Saca esos temas del índice de sockseek (por artista y título), para que los vuelva a buscar. Devuelve cuántos sacó. */
export function olvidarEnIndice(indice: string, temas: { artist: string; title: string }[]): number {
  let text: string
  try { text = fs.readFileSync(indice, 'utf8') } catch { return 0 }
  const rows = csvRows(text).filter((r) => r.some((c) => c !== ''))
  const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase())
  const ar = head.indexOf('artist'), ti = head.indexOf('title')
  if (ti < 0 || !temas.length) return 0
  const k = (a: string, t: string) => `${a}\u0000${t}`.toLowerCase().trim()
  const fuera = new Set(temas.map((t) => k(t.artist, t.title)))
  const quedan = rows.slice(1).filter((r) => !fuera.has(k(ar >= 0 ? r[ar] ?? '' : '', r[ti] ?? '')))
  const n = rows.length - 1 - quedan.length
  if (n) fs.writeFileSync(indice, [rows[0], ...quedan].map((r) => r.map(cell).join(',')).join('\n') + '\n')
  return n
}

/**
 * Antes de pedir un tema sin su artista (solo el título, o un archivo ya mirado): sockseek lo compara con los renglones sin artista del
 * índice, y uno de otro con el mismo título salía «ya estaba» sin estar (26/12). Esos renglones no dicen de quién son: se sacan (el archivo
 * no se toca). false: el índice no se deja escribir, y entonces no hay que pedirlo así.
 */
export function olvidarSinDueno(indice: string, titulos: string[]): boolean {
  try { olvidarEnIndice(indice, titulos.map((title) => ({ artist: '', title }))); return true } catch { return false }
}
