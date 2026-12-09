// Discos: se identifican por número de serie, así una letra que cambia (F: → E:) no rompe nada. En Mac, por el número
// propio de cada disco (core/volumes-mac.ts).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { macLabelOf, macMountCandidates, macMountOf, macSerialOf } from './volumes-mac'

const isWin = process.platform === 'win32'
const isMac = process.platform === 'darwin'

/**
 * Raíz del volumen de una ruta: "F:\" en Windows, "/Volumes/SSD" (o "/") en Mac, "/" en el resto. `plataforma`: para probar
 * la Mac desde Windows (tests/mac-simulada.test.ts).
 */
export function mountOf(p: string, plataforma: NodeJS.Platform = process.platform): string {
  if (plataforma === 'darwin') return macMountOf(path.posix.resolve(p))
  if (plataforma === 'win32') return path.win32.parse(path.win32.resolve(p)).root
  return path.posix.parse(path.posix.resolve(p)).root
}

/**
 * ¿Está enchufado el disco de esa ruta? Mirar `path.parse(p).root` no sirve en Mac: ahí la raíz es siempre "/", que existe, y un
 * disco desenchufado parecía enchufado (lo vio el armado de la 1.0.6 en la Mac, 08/12). Se mira dónde está montado.
 */
export function discoPresente(p: string, existe: (abs: string) => boolean = fs.existsSync, plataforma: NodeJS.Platform = process.platform): boolean {
  return existe(mountOf(p, plataforma))
}

/** En Windows, stat().dev es el número de serie del volumen. */
export function serialOf(p: string): string {
  if (isMac) return macSerialOf(mountOf(p))
  const dev = fs.statSync(mountOf(p)).dev
  const hex = dev.toString(16).toUpperCase().padStart(8, '0')
  return isWin ? `${hex.slice(0, 4)}-${hex.slice(4)}` : hex
}

/** Nombre del disco ("SSD EXTERNO"). Si no se puede leer, devuelve ''. */
export function labelOf(p: string): Promise<string> {
  if (isMac) return Promise.resolve(macLabelOf(mountOf(p)))
  if (!isWin) return Promise.resolve('')
  const drive = mountOf(p).replace(/\\$/, '')
  return new Promise((resolve) => {
    execFile('cmd.exe', ['/d', '/c', 'vol', drive], { windowsHide: true, encoding: 'latin1' }, (err, out) => {
      if (err) return resolve('')
      const first = String(out).split(/\r?\n/).find((l) => l.trim()) || ''
      // "El volumen de la unidad F es SSD EXTERNO" / "Volume in drive F is SSD EXTERNO"
      const m = first.match(/\s(?:es|is)\s+(.+)$/)
      resolve(m && !/no tiene etiqueta|has no label/i.test(first) ? m[1].trim() : '')
    })
  })
}

/** Busca dónde está montado hoy un disco conocido. Prueba primero la última ubicación. */
export function findMount(serial: string, lastMount: string): string | null {
  const candidates = isWin
    ? [lastMount, ...'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`)]
    : isMac ? macMountCandidates(lastMount) : [lastMount]
  for (const m of candidates) {
    try {
      if (fs.existsSync(m) && serialOf(m) === serial) return m
    } catch { /* unidad sin disco (lectora vacía, etc.) */ }
  }
  return null
}
