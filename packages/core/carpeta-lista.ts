// Dónde dejó NAPIA lo que bajó una lista: una carpeta con su nombre, adentro de la suya. El aviso «NAPIA terminó…» lleva ahí, en la
// Bandeja (el autor, 14/12: lo tocaba y no pasaba nada). Si la carpeta no está (ya se pasó todo a la Música), null: toda la Bandeja.
import fs from 'node:fs'
import path from 'node:path'

export function carpetaDeLista(carpeta: string | null, lista: string): string | null {
  if (!carpeta || !lista.trim()) return null
  const d = path.join(carpeta, lista)
  try { return fs.statSync(d).isDirectory() ? d : null } catch { return null }
}
