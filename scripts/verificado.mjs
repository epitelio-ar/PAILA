// Lo que ya pasó la verificación, para no repetirla: `npm run verificar` y `npm run unir` guardan cada verificación que terminó
// con «Todo bien» por el ÁRBOL de git (el contenido exacto de los archivos commiteados: `git rev-parse <commit>^{tree}`), y antes de
// verificar miran si ese mismo árbol ya pasó. El caso típico: un ayudante verifica su rama y después el autor la une sin que
// main se haya movido; el commit de unión es otro, pero el árbol es idéntico, así que no se vuelve a correr (~15–35 min menos).
//
// La clave es el árbol más lo que puede cambiar sin que cambie el árbol (las «huellas»): los archivos del laboratorio
// (C:\PAILA-laboratorio, sin _resultados), los programas que se bajan aparte (apps/*/recursos fuera de git), la versión de Node y
// la del Electron instalado. package-lock.json y los esperados del laboratorio (tests/corpus.json) ya están en el árbol. Además vence
// a los 3 días. Una completa sirve para pedir completa o rápida; una rápida, solo para rápida. Lo que falla no se guarda, y borra lo
// guardado de ese árbol. Se fuerza con --de-nuevo.
//
// El archivo es uno solo para todas las copias de trabajo (worktrees) del repositorio: <git common dir>/paila-verificados.json.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { rutaGit } from './programas.mjs'
import { carpetaLab, duracion } from './turnos.mjs'

export const VENCE = 3 * 24 * 3600_000
const MAX = 300
const git = (cwd, ...a) => execFileSync(rutaGit(cwd), a, { cwd, encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const RECURSOS = ['apps/paila/recursos', 'apps/napia/recursos']

/** El archivo compartido por todas las copias de trabajo del repositorio de `repo`. */
export function archivoVerificados(repo) {
  return path.join(path.resolve(repo, git(repo, 'rev-parse', '--git-common-dir')), 'paila-verificados.json')
}

/** El árbol de git de un commit (por defecto HEAD). */
export const arbolDe = (repo, ref = 'HEAD') => git(repo, 'rev-parse', `${ref}^{tree}`)

const sha = (texto) => crypto.createHash('sha1').update(texto).digest('hex').slice(0, 16)

/** Renglones «ruta|bytes|fecha» de todo lo que hay en `raiz` (siguiendo enlaces), menos las carpetas de `fuera`. */
function listar(raiz, rel = '', fuera = new Set(), out = []) {
  let hijos
  try { hijos = fs.readdirSync(path.join(raiz, rel)) } catch { return out }
  for (const h of hijos.sort()) {
    const r = rel ? `${rel}/${h}` : h
    if (fuera.has(r)) continue
    let st
    try { st = fs.statSync(path.join(raiz, r)) } catch { continue }
    if (st.isDirectory()) listar(raiz, r, fuera, out)
    else out.push(`${r}|${st.size}|${Math.round(st.mtimeMs)}`)
  }
  return out
}

/** Huella del laboratorio: qué archivos hay, su tamaño y su fecha (sin _resultados, que cambia en cada corrida). */
export function huellaLab(lab = carpetaLab()) {
  if (!fs.existsSync(lab)) return 'sin laboratorio'
  return sha(listar(lab, '', new Set(['_resultados'])).join('\n'))
}

/** Huella de los programas de apps/*\/recursos que no están en git (ffprobe, mpv, modelos), como los ve la copia `dir`. */
export function huellaRecursos(dir) {
  let lista = []
  try { lista = git(dir, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory', '--', ...RECURSOS).split('\n').filter(Boolean) } catch { return 'sin git' }
  const renglones = []
  for (const rel of lista.map((r) => r.replace(/[\\/]$/, '')).sort()) {
    let st
    try { st = fs.statSync(path.join(dir, rel)) } catch { continue }
    if (st.isDirectory()) renglones.push(...listar(path.join(dir, rel)).map((x) => `${rel}/${x}`))
    else renglones.push(`${rel}|${st.size}|${Math.round(st.mtimeMs)}`)
  }
  return sha(renglones.join('\n'))
}

/** Todo lo que puede cambiar sin que cambie el árbol, visto desde la copia `dir`. */
export function huellas(dir, { lab = carpetaLab() } = {}) {
  let electron = ''
  try { electron = fs.readFileSync(path.join(dir, 'node_modules', 'electron', 'dist', 'version'), 'utf8').trim() } catch { /* sin Electron bajado */ }
  return { laboratorio: huellaLab(lab), recursos: huellaRecursos(dir), node: process.version, electron }
}

/** La clave de lo que se verifica en la copia `dir`: su árbol de git y las huellas de lo que está fuera de git. null sin git. */
export function claveDe(dir, opts) {
  try { return { arbol: arbolDe(dir), huellas: huellas(dir, opts) } } catch { return null }
}
/** Lo que se le pasa a la verificación de adentro (la de la foto) para que guarde su resultado con esa clave. */
export const envClave = (clave) => (clave ? { PAILA_VERIFICAR_ARBOL: clave.arbol, PAILA_VERIFICAR_HUELLAS: JSON.stringify(clave.huellas) } : {})
/** La clave que le pasaron (envClave), o null. */
export function claveDelEnv(env = process.env) {
  if (!env.PAILA_VERIFICAR_ARBOL) return null
  try { return { arbol: env.PAILA_VERIFICAR_ARBOL, huellas: JSON.parse(env.PAILA_VERIFICAR_HUELLAS ?? '{}') } } catch { return null }
}

/** Lo guardado: [{ arbol, modo, huellas, fecha, quien, foto, tests, resumen, ms }]. */
export function leerVerificados(archivo) {
  try { const x = JSON.parse(fs.readFileSync(archivo, 'utf8')); return Array.isArray(x) ? x : [] } catch { return [] }
}

const mismasHuellas = (a = {}, b = {}) => {
  const ks = new Set([...Object.keys(a), ...Object.keys(b)])
  return [...ks].every((k) => a[k] === b[k])
}

/**
 * ¿Ya pasó este árbol? Devuelve la verificación guardada que sirve, o null. `modo`: 'completa' | 'rapida'. Sirve si es el mismo
 * árbol con las mismas huellas, no venció, y es completa (o rápida, si se pide rápida). La más nueva primero.
 */
export function buscarVerificado(entradas, { arbol, modo, huellas: h, ahora = Date.now(), vence = VENCE }) {
  const sirve = (e) => e.arbol === arbol && mismasHuellas(e.huellas, h) && ahora - Date.parse(e.fecha) < vence && ahora >= Date.parse(e.fecha) - 60_000
    && (e.modo === 'completa' || e.modo === modo)
  return entradas.filter(sirve).sort((a, b) => Date.parse(b.fecha) - Date.parse(a.fecha))[0] ?? null
}

/** Lo que queda guardado después de una verificación: si pasó, se suma; si falló, se borra lo de ese árbol. Sin vencidas y con tope. */
export function anotar(entradas, { bien, entrada, ahora = Date.now(), vence = VENCE }) {
  const vigentes = entradas.filter((e) => ahora - Date.parse(e.fecha) < vence)
  if (!bien) return vigentes.filter((e) => e.arbol !== entrada.arbol)
  return [...vigentes.filter((e) => !(e.arbol === entrada.arbol && e.modo === entrada.modo && mismasHuellas(e.huellas, entrada.huellas))), entrada].slice(-MAX)
}

/** Guarda el resultado de una verificación (escritura de una vez: archivo temporal y renombrar). */
export function guardarVerificado(archivo, { bien, entrada, ahora = Date.now() }) {
  const nuevo = anotar(leerVerificados(archivo), { bien, entrada, ahora })
  const tmp = `${archivo}.${process.pid}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(nuevo, null, 1) + '\n')
  fs.renameSync(tmp, archivo)
}

const hhmm = (d) => d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false })

/** «Este mismo código ya pasó la verificación completa a las 14:32 (claude/x)…». */
export function avisoYaPaso(e, ahora = new Date()) {
  const d = new Date(e.fecha)
  const cuando = d.toDateString() === ahora.toDateString() ? `a las ${hhmm(d)}` : `el ${d.getDate()}/${d.getMonth() + 1} a las ${hhmm(d)}`
  const tests = `${e.tests ? `, ${e.tests} tests` : ''}${e.ms ? `; tardó ${duracion(e.ms)}` : ''}`
  return `Este mismo código ya pasó la verificación ${e.modo === 'completa' ? 'completa' : 'rápida'} ${cuando}, rama ${e.quien}${e.foto ? ` (foto ${e.foto})` : ''}${tests}.\n` +
    `${e.resumen ? `  ${e.resumen}\n` : ''}No la repito. Para correrla igual: --de-nuevo.`
}
