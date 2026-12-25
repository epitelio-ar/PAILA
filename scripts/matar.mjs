// Matar un programa que abrió uno mismo, con todo lo que abrió él (nunca por nombre: puede haber otras PAILA y NAPIA abiertas en la
// PC). Lo usan scripts/conducir.ts y scripts/captura.mjs: una PAILA que manejó un guion puede haber abierto una NAPIA oculta, que
// si no quedaría corriendo sin que nadie la vea.
import { execFileSync } from 'node:child_process'

/** En Mac y Linux: los hijos de un proceso, y los hijos de los hijos. */
function hijosDe(pid) {
  try {
    const todos = execFileSync('ps', ['-A', '-o', 'pid=,ppid='], { encoding: 'utf8', timeout: 30_000 }).trim().split('\n').map((l) => l.trim().split(/\s+/).map(Number))
    const son = [pid]
    for (const p of son) for (const [hijo, padre] of todos) if (padre === p && !son.includes(hijo)) son.push(hijo)
    return son.slice(1)
  } catch { return [] }
}
const matarEstos = (pids) => { for (const p of pids) try { process.kill(p, 'SIGKILL') } catch { /* ya terminó */ } }

/**
 * Mata los hijos (y los hijos de los hijos) de un proceso: siguen anotados a su nombre aunque él ya haya terminado. `desde`: cuándo se
 * lo abrió (Date.now()). Windows reusa los números: algo más viejo anotado con ese padre es de otro programa y no se toca.
 */
export function matarHijos(pid, desde) {
  if (!pid) return
  if (process.platform !== 'win32') return matarEstos(hijosDe(pid))
  // mira de nuevo después de matar, hasta que no quede ninguno: una sola pasada a veces dejaba viva a la NAPIA (visto el 23/12)
  const ps = `$v = @(${pid}); $desde = [DateTimeOffset]::FromUnixTimeMilliseconds(${Math.floor(desde) - 1000}).LocalDateTime
for ($i = 0; $i -lt 20; $i++) {
  $t = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, CreationDate -ErrorAction SilentlyContinue
  if ($t) {
    $t = @($t | Where-Object { $_.CreationDate -ge $desde -and $_.ProcessId -ne $PID }); $h = @()
    do { $n = @($t | Where-Object { $v -contains $_.ParentProcessId -and $h -notcontains $_.ProcessId } | ForEach-Object { $_.ProcessId }); $h += $n; $v += $n } while ($n.Count)
    if (!$h.Count) { exit 0 }
    Stop-Process -Id $h -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Milliseconds 200
}
exit 1`
  try { execFileSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore', timeout: 30_000, windowsHide: true }) } catch { console.error(`Puede haber quedado algo abierto de lo que abrió el proceso ${pid}.`) }
}

/** Mata un proceso que lanzamos (el objeto de `spawn`, no su número: si ya terminó, el número puede ser de otro) y sus hijos. */
export function matarArbol(hijo, desde) {
  if (process.platform !== 'win32') {
    // en Mac, al terminar el padre los hijos pasan a colgar de otro proceso y ya no se los encuentra: se anotan antes, con él frenado
    // (SIGSTOP es al instante: tampoco mueve nada más)
    const abajo = hijo.pid && hijo.kill('SIGSTOP') ? hijosDe(hijo.pid) : []
    hijo.kill('SIGKILL')
    return matarEstos(abajo)
  }
  // primero el proceso principal, al instante (TerminateProcess, lo mismo que taskkill /F): es el que mueve los archivos.
  // taskkill /T tarda unos 200 ms en armar el árbol, y en ese tiempo Organizar mueve decenas de temas más.
  hijo.kill('SIGKILL')
  matarHijos(hijo.pid, desde)
}
