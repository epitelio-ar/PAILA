// Las unidades conectadas que tienen un export de Rekordbox para las CDJ (la carpeta PIONEER), para ofrecerlas en «Traer tus
// playlists de Rekordbox» con su nombre de verdad (apps/paila/electron/ipc/imports.ts). Solo mira si está el archivo: no lo lee.
import fs from 'node:fs'
import path from 'node:path'
import { labelOf } from './volumes'

/** Cómo se nombra una unidad en «Traer tus playlists»: su nombre de verdad y la letra («SSD EXTERNO (F:)»), o solo la letra. */
export const nombreUnidad = (letra: string, etiqueta: string | null | undefined) => (etiqueta?.trim() ? `${etiqueta.trim()} (${letra}:)` : `${letra}:`)

/**
 * Las unidades conectadas que tienen un export de Rekordbox para las CDJ (la carpeta PIONEER con rekordbox/export.pdb), con su
 * nombre de verdad. Antes decía «Pendrive F:» también para el SSD de la música (nota del autor en la 1.1.0, 14/12): una unidad
 * sin esa carpeta no se ofrece, y la que la tiene se llama como se llama. Solo Windows (las letras); `existe` y `etiqueta`, para los tests.
 */
export async function unidadesConRekordbox(existe: (p: string) => boolean = fs.existsSync, etiqueta: (root: string) => Promise<string> = labelOf,
  letras = 'DEFGHIJKLMNOPQRSTUVWXYZ'): Promise<{ root: string; label: string }[]> {
  const out: { root: string; label: string }[] = []
  for (const l of letras) {
    const root = `${l}:\\`
    let hay = false
    try { hay = existe(path.join(root, 'PIONEER', 'rekordbox', 'export.pdb')) } catch { /* sin disco */ }
    if (!hay) continue
    let nombre = ''
    try { nombre = await etiqueta(root) } catch { /* sin nombre: va la letra */ }
    out.push({ root, label: nombreUnidad(l, nombre) })
  }
  return out
}
