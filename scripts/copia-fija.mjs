// La foto fija de un commit para verificar o unir sin que nadie la cambie mientras corre: un worktree de git aparte (en %TEMP%,
// o en `PAILA_COPIA_FIJA`), fuera del repositorio. No se reinstala nada: su node_modules es una carpeta propia con un enlace
// (junction) a cada paquete del node_modules de siempre, salvo los de la familia (@paila/…, paila, napia), que apuntan a los de la
// foto. Lo que no está en git y hace falta para probar (ffprobe, mpv, Beat This!, sockseek, en apps/*/recursos) también se enlaza.
// Al terminar se sueltan los enlaces (nunca se borra lo que hay del otro lado) y se borra la foto. Lo usan `npm run verificar` y
// `npm run unir`. Las fotos de un proceso que ya no existe se limpian solas al armar la siguiente.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { rutaGit } from './programas.mjs'
import { vivo } from './turnos.mjs'

const git = (cwd, ...a) => execFileSync(rutaGit(cwd), a, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 300_000, stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd()
const real = (p) => { try { return fs.realpathSync(p) } catch { return null } }
const igual = (a, b) => (process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b)
const dentro = (p, carpeta) => { const r = path.relative(carpeta, p); return igual(p, carpeta) || (!!r && !r.startsWith('..') && !path.isAbsolute(r)) }
const enlazar = (enlace, destino) => fs.symlinkSync(destino, enlace, 'junction')
/** Saca un enlace sin tocar lo de adentro (en Windows un junction se saca como carpeta). */
const soltar = (p) => { try { fs.unlinkSync(p) } catch { fs.rmdirSync(p) } }
const esEnlace = (p) => { try { return fs.lstatSync(p).isSymbolicLink() } catch { return false } }

/** Dónde se arman las fotos: la ruta de verdad. En Mac la carpeta temporal es un enlace (/var → /private/var), y un guion corrido por un enlace no se reconoce como el que se corrió: la verificación de adentro no hacía nada y salía «bien» (26/12). */
export const carpetaFotos = () => { const d = process.env.PAILA_COPIA_FIJA || os.tmpdir(); return real(d) ?? d }
const NOMBRE = /^paila-fija-(\d+)-/
/** Lo que cada copia arma de nuevo y no se comparte (cachés de esbuild, vite y vitest). */
const PROPIOS = new Set(['.cache', '.vite', '.vite-temp'])
/** Lo que no va a git y hace falta para probar (los programas que se bajan aparte). */
const RECURSOS = ['apps/paila/recursos', 'apps/napia/recursos']

/** La carpeta cuyos node_modules usa una copia de trabajo: la primera hacia arriba que tenga node_modules/vitest. */
export function raizModulos(desde) {
  for (let d = path.resolve(desde); ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, 'node_modules', 'vitest', 'package.json'))) return d
    if (path.dirname(d) === d) return null
  }
}

/** Lo que hay sin commitear en una copia de trabajo (renglones de `git status --porcelain`), para avisar que no entra. */
export const sinCommitear = (repo) => git(repo, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean)

/**
 * Arma el node_modules de la foto `destino` con enlaces al de `origen`. Los paquetes del mismo repositorio (los enlaces de npm
 * workspaces: @paila/core, paila, napia…) apuntan a la foto, no al origen. Los grupos (@types, @electron…) son carpetas de la foto
 * con un enlace por paquete, así lo que la foto toque ahí (scripts/enlaces-paquetes.mjs) no llega al origen. Devuelve cuántos.
 */
export function enlazarModulos(origen, destino) {
  const nmO = path.join(origen, 'node_modules'), nmD = path.join(destino, 'node_modules')
  const raizO = real(origen), modulosO = real(nmO)
  const deLaFoto = (r) => (r && dentro(r, raizO) && !dentro(r, modulosO) ? path.join(destino, path.relative(raizO, r)) : null)
  let n = 0
  const uno = (o, d) => { const r = real(o); if (!r) return; enlazar(d, deLaFoto(r) ?? r); n++ }
  fs.mkdirSync(nmD, { recursive: true })
  for (const e of fs.readdirSync(nmO, { withFileTypes: true })) {
    if (PROPIOS.has(e.name)) continue
    const o = path.join(nmO, e.name), d = path.join(nmD, e.name)
    if (e.isFile()) { fs.copyFileSync(o, d); continue }
    if (e.name.startsWith('@') && e.isDirectory()) {
      fs.mkdirSync(d, { recursive: true })
      for (const h of fs.readdirSync(o)) uno(path.join(o, h), path.join(d, h))
      continue
    }
    uno(o, d)
  }
  return n
}

/** Enlaza en la foto lo que está fuera de git en apps/*\/recursos (ffprobe, mpv, modelos, sockseek), del primer origen que lo tenga. */
export function enlazarRecursos(origenes, destino) {
  let n = 0
  for (const o of origenes) {
    let lista = []
    try { lista = git(o, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '--', ...RECURSOS).split('\n').filter(Boolean) } catch { continue }
    for (const rel of lista) {
      const de = path.join(o, rel), a = path.join(destino, rel)
      if (fs.existsSync(a) || !fs.existsSync(de)) continue
      fs.mkdirSync(path.dirname(a), { recursive: true })
      if (rel.endsWith('/')) enlazar(a.replace(/[\\/]$/, ''), real(de))
      else { try { fs.linkSync(de, a) } catch { fs.copyFileSync(de, a) } } // un archivo: vínculo duro (mismo disco) o copia
      n++
    }
  }
  return n
}

/** Suelta todos los enlaces que puso la foto (node_modules y recursos): después se puede borrar sin tocar nada de afuera. */
export function soltarEnlaces(dir) {
  const revisar = (carpeta, hondo) => {
    let hijos = []
    try { hijos = fs.readdirSync(carpeta) } catch { return }
    for (const h of hijos) {
      const p = path.join(carpeta, h)
      if (esEnlace(p)) soltar(p)
      else if (hondo > 0) revisar(p, hondo - 1)
    }
  }
  revisar(path.join(dir, 'node_modules'), 1)
  for (const r of RECURSOS) revisar(path.join(dir, ...r.split('/')), 2)
}

/** Pasa a la foto lo que no está commiteado en `repo` (cambios y archivos nuevos), para `--con-cambios`. */
function pasarCambios(repo, dir) {
  const diff = execFileSync(rutaGit(repo), ['diff', 'HEAD', '--binary'], { cwd: repo, maxBuffer: 512 << 20, stdio: ['ignore', 'pipe', 'pipe'] })
  if (diff.length) execFileSync(rutaGit(repo), ['apply', '--binary', '--whitespace=nowarn', '-'], { cwd: dir, input: diff, stdio: ['pipe', 'ignore', 'pipe'] })
  for (const f of git(repo, 'ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(Boolean)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    fs.copyFileSync(path.join(repo, f), path.join(dir, f))
  }
}

/** Saca una foto: suelta sus enlaces, la saca de la lista de git y borra la carpeta. */
export function sacarCopia(dir, repo) {
  if (!fs.existsSync(dir)) { try { git(repo, 'worktree', 'prune') } catch { /* nada */ } return }
  soltarEnlaces(dir)
  try { git(repo, 'worktree', 'remove', '--force', '--force', dir) } catch { /* se borra abajo */ }
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  try { git(repo, 'worktree', 'prune') } catch { /* nada */ }
}

/** Las fotos de procesos que ya no existen (una verificación cortada de golpe): se sacan. Devuelve cuántas. */
export function limpiarViejas(repo) {
  let lista = ''
  try { lista = git(repo, 'worktree', 'list', '--porcelain') } catch { return 0 }
  let n = 0
  for (const m of lista.matchAll(/^worktree (.+)$/gm)) {
    const dir = path.normalize(m[1]), pid = Number(NOMBRE.exec(path.basename(dir))?.[1])
    if (!pid || vivo(pid) !== false) continue
    sacarCopia(dir, repo); n++
  }
  return n
}

/**
 * Arma la foto de `ref` (un commit, una rama) del repositorio de `repo`, lista para correr tests, armar y el laboratorio. Con
 * `conCambios`, suma lo que no está commiteado en `repo` (solo con ref HEAD). Devuelve { dir, sha, ms, enlaces }.
 */
export function crearCopia({ repo, ref = 'HEAD', conCambios = false, carpeta = carpetaFotos() } = {}) {
  const t0 = Date.now()
  limpiarViejas(repo)
  const modulos = raizModulos(repo)
  if (!modulos) throw new Error(`No encuentro node_modules desde ${repo}. Primero: npm install`)
  fs.mkdirSync(carpeta, { recursive: true })
  const dir = path.join(carpeta, `paila-fija-${process.pid}-${Date.now().toString(36)}`)
  git(repo, 'worktree', 'add', '--detach', dir, ref)
  try {
    const enlaces = enlazarModulos(modulos, dir) + enlazarRecursos([repo, modulos].filter((x, i, xs) => xs.indexOf(x) === i), dir)
    if (conCambios) pasarCambios(repo, dir)
    return { dir, sha: git(dir, 'rev-parse', 'HEAD'), ms: Date.now() - t0, enlaces }
  } catch (e) {
    sacarCopia(dir, repo)
    throw e
  }
}
