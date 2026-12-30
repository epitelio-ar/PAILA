// Qué discos tiene enchufados la compu, para buscar música en la primera pantalla: los de adentro y los de afuera, con su nombre. En Windows
// se le pregunta a PowerShell (como pendrives.ts), que deja afuera las unidades de red y las lectoras vacías. En Mac, los de /Volumes que
// son de afuera. Frena a quien lo llama hasta que contesta: va siempre en un hilo aparte (encontrarworker.ts).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type { DiscoVisto } from '@paila/shared/musica-encontrada'
import { PREGUNTA_WINDOWS, externoEnMac, leerDiscos } from './pendrives'

/** Los discos. Si el sistema no contesta a tiempo, tira el error: «no sé» no es «no hay». */
export function discosEnchufados(tiempo: number): DiscoVisto[] {
  const correr = (exe: string, args: string[]) => execFileSync(exe, args, { encoding: 'utf8', windowsHide: true, timeout: tiempo, stdio: ['ignore', 'pipe', 'ignore'] })
  if (process.platform === 'win32') return leerDiscos(correr('powershell', ['-NoProfile', '-NonInteractive', '-Command', PREGUNTA_WINDOWS]))
  if (process.platform !== 'darwin') return []
  return fs.readdirSync('/Volumes').filter((n) => !n.startsWith('.')).map((n) => path.posix.join('/Volumes', n)).flatMap((ruta) => {
    try { return externoEnMac(correr('diskutil', ['info', '-plist', ruta])) ? [{ ruta, nombre: path.posix.basename(ruta), externo: true }] : [] } catch { return [] }
  })
}
