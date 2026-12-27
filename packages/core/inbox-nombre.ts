// El artista y el título que dice el nombre de un archivo que llega (Bandeja, core/inbox.ts; NAPIA): salió de inbox.ts para que entre en su tope.
import path from 'node:path'
import { parsePattern } from './tagactions'
import { cleanBase, dropOpenParen, prepName } from './names'

/**
 * "Artista - Título" sacado del nombre del archivo, o null. Sin n.º de tema, prefijos de DJ ni basura de páginas de
 * descarga, y sin lo que quedó cortado al final ("Tekna [www.slider." de un pendrive con nombres cortos → "Tekna").
 */
export function nameGuess(file: string): { artist: string; title: string } | null {
  const b = path.basename(file), ext = path.extname(b)
  const rel = prepName(cleanBase(b.slice(0, b.length - ext.length)) + ext)
  // "Laura Branigan - Self Control - 05 - Spanish Eddie": el disco y el número van antes del título (uso real del 24/10: el disco le ganaba al tema)
  for (const p of ['%n% - %artista% - %titulo%', '%n%. %artista% - %titulo%', '%artista% - %album% - %n% - %titulo%', '%artista% - %titulo%']) {
    try {
      const r = parsePattern(rel, p)
      if (r?.track && !/^\d{1,3}$/.test(r.track)) continue // "Tema - 2004 - Remaster" no es un número de tema
      if (r?.artist && r.title && !/^\d{1,3}$/.test(r.artist.trim())) return { artist: r.artist.replace(/^\d{1,3}\s*[-.)_]\s*/, '').trim(), title: dropOpenParen(r.title.trim()) }
    } catch { /* sigue */ }
  }
  return null
}
