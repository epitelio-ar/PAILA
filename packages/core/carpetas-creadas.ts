// Las carpetas que crea PAILA al mover, en un solo lugar: se crean de a una y queda dicho cuáles creó ella, en el momento en que las creó
// (nunca deducido después), y se sacan solo si siguen siendo carpetas de verdad y están vacías. La causa que cuida: «no se puede leer» no es
// «no existe». Una carpeta que es un enlace a otro disco, con ese disco desenchufado, parecía una que faltaba: PAILA la tomaba por suya y la
// sacaba (E208). Lo usan el motor (ops/run.ts), Deshacer (restos.ts), Carpetas vacías (emptydirs.ts) y todo lo que saca una carpeta que quedó
// vacía. Tests: tests/mover-sin-restos.test.ts, tests/deshacer-enlaces.test.ts, tests/carpetas-enlaces.test.ts.
import fs from 'node:fs'
import path from 'node:path'

const noExiste = (e: unknown) => ['ENOENT', 'ENOTDIR'].includes((e as NodeJS.ErrnoException).code ?? '')
/** ¿Hay algo con ese nombre? Mira la entrada misma: un enlace a un disco desenchufado está, aunque no se pueda entrar. Ante la duda, está. */
const hay = (p: string) => { try { fs.lstatSync(p); return true } catch (e) { return !noExiste(e) } }

/** ¿El camino a `dir` pasa por algo que está pero no se puede leer (un enlace a un disco desenchufado, un disco que se fue)? */
export function sinEntrada(dir: string): boolean {
  let d = dir
  while (!hay(d) && path.dirname(d) !== d) d = path.dirname(d)
  return !fs.existsSync(d)
}

/**
 * Crea de a una las carpetas que faltan para llegar a `dir` y devuelve las que creó ella, de afuera hacia adentro: es la única lista de lo
 * que después se puede sacar. La que apareció justo en el medio la hizo otro y no entra. Si no puede, no dice nada: el motivo lo da el mover.
 */
export function crearCarpetas(dir: string): string[] {
  const faltan: string[] = [], creadas: string[] = []
  for (let d = dir; !hay(d) && path.dirname(d) !== d; d = path.dirname(d)) faltan.unshift(d)
  for (const d of faltan) try { fs.mkdirSync(d); creadas.push(d) } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') break }
  return creadas
}

/**
 * Saca una carpeta vacía: el único lugar de PAILA que lo hace con las de la música (tests/estilo-archivos.test.ts). 'queda': tiene algo, es
 * un enlace o no se pudo leer (`alFallar` recibe el motivo del sistema). 'noEsta': de verdad no está, con su disco a la vista.
 */
export function sacarVacia(p: string, alFallar?: (e: unknown) => void): 'sacada' | 'noEsta' | 'queda' {
  try {
    if (!fs.lstatSync(p).isDirectory() || fs.readdirSync(p).length) return 'queda'
    fs.rmdirSync(p) // rmdir solo saca una vacía
    return 'sacada'
  } catch (e) { alFallar?.(e); return noExiste(e) && !sinEntrada(path.dirname(p)) ? 'noEsta' : 'queda' }
}
