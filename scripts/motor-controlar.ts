// Corrida supervisada del motor único (scripts/motor-corrida.ts): el control que se hace después de cada paso, sobre la copia de
// la base y la copia de la Música. Solo lee.
import fs from 'node:fs'
import path from 'node:path'
import { count, datos, open, unknownFiles, type Antes } from './corte-base'

/** Lo que tiene que valer después de cada paso: cada tema una vez y donde la base dice, nada de más, playlists intactas, diario vacío. */
export function controlar(lib: ReturnType<typeof open>['lib'], root: string, antes: Antes, original: boolean): string[] {
  const bad: string[] = []
  const now = new Map((lib.db.prepare('SELECT id, rel_path AS rel, trashed_at AS trashed FROM files').all() as { id: number; rel: string; trashed: string | null }[]).map((f) => [f.id, f]))
  for (const f of antes.files) {
    const n = now.get(f.id)
    if (!n) { bad.push(`falta el tema ${f.id} (${f.rel})`); continue }
    if (n.trashed && !original) continue // en la papelera: lo controla su registro
    if (!fs.existsSync(path.join(root, ...n.rel.split('/')))) bad.push(`la base dice ${n.rel} y ahí no hay archivo`)
    if (original && (n.rel !== f.rel || n.trashed)) bad.push(`${f.rel} no volvió a su lugar (está en ${n.trashed ? 'la papelera' : n.rel})`)
  }
  const before = new Set(antes.unknown)
  for (const rel of unknownFiles(lib, root)) if (!before.has(rel)) bad.push(`archivo que la base no conoce: ${rel}`)
  const pl = count(lib, 'SELECT COUNT(*) AS n FROM playlist_items')
  if (pl !== antes.playlistItems) bad.push(`lugares en playlists: ${antes.playlistItems} → ${pl}`)
  const op = count(lib, 'SELECT COUNT(*) AS n FROM op_journal WHERE recovered_at IS NULL')
  if (op) bad.push(`${op} anotaciones del diario sin resolver`)
  // lo que quedó de una copia cortada afuera (pendrive, celular, programas): ninguna copia temporal suelta
  const salidas = datos && path.join(datos, 'salidas')
  if (fs.existsSync(salidas)) for (const f of fs.readdirSync(salidas, { recursive: true }) as string[]) if (/\.paila-tmp/.test(f)) bad.push(`copia temporal suelta: ${f}`)
  return bad
}
