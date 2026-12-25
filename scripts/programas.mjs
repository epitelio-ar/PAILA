// Mirar un proyecto sin hacer correr nada que esté plantado en él. Windows busca un programa primero en la carpeta donde se está: un
// `git.exe` dejado en la raíz correría en lugar del verdadero. Por eso los programas se llaman por su ruta entera, buscada en el PATH
// y siempre fuera del proyecto, de cualquier otro repositorio y de todo node_modules: `npm run` pone adelante node_modules/.bin, y visto
// desde la foto de `verificar` (en la carpeta temporal) el de la carpeta principal también está «afuera». Y git va sin los ajustes de la
// carpeta que corren programas. Lo usan scripts/senas.mjs, la revisión de seguridad y lo que arma la foto (copia-fija, verificado, turnos).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const WIN = process.platform === 'win32'
const real = (p) => { try { return fs.realpathSync.native(p) } catch { return null } }
const adentro = (p, de) => { const r = path.relative(de, p); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)) }

/** La carpeta del proyecto y las de arriba que también son un repositorio (una copia de trabajo está adentro de la principal). */
function carpetasDelProyecto(raiz) {
  const out = [real(raiz) ?? path.resolve(raiz)]
  for (let d = path.dirname(out[0]); path.dirname(d) !== d; d = path.dirname(d)) if (fs.existsSync(path.join(d, '.git'))) out.push(d)
  return out
}

/** ¿Está fuera del proyecto? Mira también adónde lleva, si es un enlace. */
export function fueraDelProyecto(ruta, raiz) {
  const r = real(ruta)
  return !!r && !carpetasDelProyecto(raiz).some((d) => adentro(r, d) || adentro(path.resolve(ruta), d))
}

/** ¿Está adentro de un node_modules o de un repositorio, sea el que sea? Ahí no vive un programa instalado: alguien lo dejó. */
function prestado(ruta) {
  for (let d = path.dirname(ruta); path.dirname(d) !== d; d = path.dirname(d)) if (path.basename(d).toLowerCase() === 'node_modules' || fs.existsSync(path.join(d, '.git'))) return true
  return false
}

/** La ruta entera de un programa del PATH que está fuera del proyecto y no es prestado (mirando también adónde lleva un enlace), o null. */
export function buscarPrograma(nombre, raiz, env = process.env) {
  const lista = Object.entries(env).find(([k]) => k.toLowerCase() === 'path')?.[1] ?? ''
  for (const d of lista.split(path.delimiter).map((x) => x.replace(/^"|"$/g, ''))) {
    if (!path.isAbsolute(d)) continue // «.» o una carpeta suelta: depende de dónde se esté
    const f = path.join(d, WIN ? `${nombre}.exe` : nombre)
    try { if (fs.statSync(f).isFile() && fueraDelProyecto(f, raiz) && !prestado(f) && !prestado(real(f))) return f } catch { /* no está ahí */ }
  }
  return null
}

/** Ningún programa que se llame de acá en más busca en la carpeta donde está. */
export const entorno = (env = process.env) => ({ ...env, NoDefaultCurrentDirectoryInExePath: '1' })
/** Lo que un repositorio puede tener anotado para que git corra algo al leerlo (vigía de archivos, ganchos, firmas, paginador). */
const QUIETO = ['--no-pager', '-c', 'core.fsmonitor=false', '-c', `core.hooksPath=${WIN ? 'NUL' : '/dev/null'}`, '-c', 'log.showSignature=false']

/** La ruta entera del git de la PC, para los scripts que además escriben (la foto de `verificar`); falla si no está. */
export function rutaGit(raiz) {
  const exe = buscarPrograma('git', raiz)
  if (!exe) throw new Error('no encuentro git (uno adentro de un proyecto no vale)')
  return exe
}

/** Lo que contesta git, solo leyendo; falla si git no está o contesta con error. */
export function git(raiz, ...a) {
  const exe = rutaGit(raiz)
  const env = { ...entorno(), GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1' }
  return execFileSync(exe, [...QUIETO, ...a], { cwd: raiz, env, encoding: 'utf8', timeout: 60_000, maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true })
}
