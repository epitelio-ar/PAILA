// Lo del sistema que necesita el actualizador y que no depende de Electron: la configuración que viaja en el package.json de la
// app y quién firmó un instalador. La usan PAILA y NAPIA (apps/paila/electron/updates.ts, apps/napia/electron/actualizar.ts).
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface ConfigActualizaciones { activas?: boolean; feed?: string }

/** La configuración que viaja en el package.json de la app (`appPath` = app.getAppPath(): la misma para PAILA y NAPIA, es un solo instalador). */
export function configActualizaciones(appPath: string): ConfigActualizaciones {
  try { return (JSON.parse(fs.readFileSync(path.join(appPath, 'package.json'), 'utf8')) as { pailaActualizaciones?: ConfigActualizaciones }).pailaActualizaciones ?? {} } catch { return {} }
}

/** Quién firmó un .exe (null = sin firma válida). Con PowerShell, como hace Windows. */
export function firmante(file: string): Promise<string | null> {
  const ps = `$s = Get-AuthenticodeSignature -LiteralPath '${file.replace(/'/g, "''")}'; if ($s.Status -eq 'Valid') { $s.SignerCertificate.Subject }`
  return new Promise((res) => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, timeout: 30_000 }, (e, out) => res(e ? null : out.trim() || null)))
}
