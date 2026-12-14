// `npm run unir -- rama1 rama2 …`: une varias ramas sobre main y verifica UNA sola vez, sin tocar la carpeta de trabajo de nadie.
// Arma una foto fija de main (scripts/copia-fija.mjs), une ahí las ramas en orden y frena en el primer choque que no sepa
// resolver (los de docs/PENDIENTES.md los resuelve solo: scripts/pendientes-unir.ts). Después corre `npm run verificar` una
// vez sobre el resultado y lo deja en la rama `unir/<fecha>`. No empuja a GitHub; main se avanza solo con --avanzar.
//
//   npm run unir -- r1 r2                une r1 y r2 sobre main, verifica (completo) y deja unir/<fecha> lista para avanzar main
//   npm run unir -- r1 r2 --rapido       con el laboratorio rápido
//   npm run unir -- r1 --sin-verificar   solo une (para saber si chocan): unos segundos
//   npm run unir -- r1 --base otra       sobre otra rama, no main
//   npm run unir -- r1 --avanzar         si todo pasa, avanza main hasta la unión (solo hacia adelante: fast-forward; si main está
//                                        abierta en una carpeta, esa carpeta tiene que estar sin cambios)
//   npm run unir -- r1 --autor "Nombre <mail>"   la firma de los commits de unión (si no: la de git o la del último commit de main)
//   npm run unir -- r1 --de-nuevo        verifica aunque este mismo código ya haya pasado
//
// No repite una verificación (scripts/verificado.mjs): si la unión da exactamente el mismo árbol de archivos que una rama que ya pasó
// `npm run verificar` completa (lo normal cuando main no se movió desde que el ayudante verificó), lo dice y sigue sin verificar.
import { execFileSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { crearCopia, sacarCopia } from './copia-fija.mjs'
import { archivoVerificados, avisoYaPaso, buscarVerificado, claveDe, envClave, leerVerificados, type Clave } from './verificado.mjs'
import { recalcular } from './pendientes'
import { instalarDriver, resolverEnCurso } from './pendientes-unir'
import { duracion, quienSoy } from './turnos.mjs'

type Git = (...a: string[]) => string
const gitEn = (cwd: string): Git => (...a) => execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, timeout: 300_000, stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const intentar = (f: () => string) => { try { return f() } catch { return '' } }
const intentarNulo = <T>(f: () => T | null): T | null => { try { return f() } catch { return null } }

export interface Opciones { ramas: string[]; base: string; rapido: boolean; verificar: boolean; avanzar: boolean; autor: string | null; sinEsperar: boolean; deNuevo: boolean }

/** Los argumentos de la línea de comandos. */
export function leerArgs(args: string[]): Opciones {
  const valor = (n: string) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? null : null }
  const conValor = new Set(['--base', '--autor'].map((n) => args.indexOf(n) + 1).filter((i) => i > 0))
  return {
    ramas: args.filter((a, i) => !a.startsWith('--') && !conValor.has(i)),
    base: valor('--base') ?? 'main', rapido: args.includes('--rapido'), verificar: !args.includes('--sin-verificar'),
    avanzar: args.includes('--avanzar'), autor: valor('--autor'), sinEsperar: args.includes('--sin-esperar'), deNuevo: args.includes('--de-nuevo'),
  }
}

/** La firma de los commits de unión: la pedida, la que tenga git o la del último commit de la base. */
export function firma(git: Git, base: string, pedida: string | null): { nombre: string; mail: string } {
  const m = pedida ? /^(.*?)\s*<(.+)>$/.exec(pedida) : null
  if (m) return { nombre: m[1], mail: m[2] }
  const nombre = intentar(() => git('config', 'user.name')), mail = intentar(() => git('config', 'user.email'))
  if (nombre && mail) return { nombre, mail }
  const [n, e] = git('log', '-1', '--format=%an%n%ae', base).split('\n')
  return { nombre: n, mail: e }
}

/** El nombre de la rama donde queda la unión: unir/2026-12-13-1530 (con -2, -3… si ya existe). */
export function nombreRama(existe: (r: string) => boolean, ahora = new Date()): string {
  const d = (n: number) => String(n).padStart(2, '0')
  const raiz = `unir/${ahora.getFullYear()}-${d(ahora.getMonth() + 1)}-${d(ahora.getDate())}-${d(ahora.getHours())}${d(ahora.getMinutes())}`
  for (let i = 1; ; i++) { const r = i === 1 ? raiz : `${raiz}-${i}`; if (!existe(r)) return r }
}

export type Paso = { rama: string; como: 'unida' | 'ya estaba' | 'unida (PENDIENTES arreglado)' | 'choque'; commits: number; archivos?: string[] }

/** Une una rama en la foto. Si choca solo en PENDIENTES lo resuelve; si choca en otra cosa, deshace esa unión y lo dice. */
export function unirRama(git: Git, dir: string, rama: string, quien: { nombre: string; mail: string }): Paso {
  const commits = Number(git('rev-list', '--count', `HEAD..${rama}`))
  if (!commits) return { rama, como: 'ya estaba', commits }
  const firmado = ['-c', `user.name=${quien.nombre}`, '-c', `user.email=${quien.mail}`]
  try {
    git(...firmado, 'merge', '--no-ff', '--no-edit', rama)
    return { rama, como: 'unida', commits }
  } catch {
    const choques = intentar(() => git('diff', '--name-only', '--diff-filter=U')).split('\n').filter(Boolean)
    if (choques.length === 1 && choques[0] === 'docs/PENDIENTES.md' && resolverEnCurso(dir)?.resuelto) {
      git(...firmado, 'commit', '--no-edit')
      return { rama, como: 'unida (PENDIENTES arreglado)', commits }
    }
    intentar(() => git('merge', '--abort'))
    return { rama, como: 'choque', commits, archivos: choques.length ? choques : ['(git no pudo unir: mirá la rama a mano)'] }
  }
}

/** Si después de unir los números de docs/PENDIENTES.md quedaron viejos (una rama sumó filas sin rehacerlos y unió sin choque),
 *  los rehace en un commit aparte. Devuelve si hizo falta. */
export function numerosAlDia(git: Git, dir: string, quien: { nombre: string; mail: string }): boolean {
  const f = path.join(dir, 'docs', 'PENDIENTES.md')
  if (!fs.existsSync(f)) return false
  const md = fs.readFileSync(f, 'utf8'), nuevo = recalcular(md)
  if (nuevo === md) return false
  fs.writeFileSync(f, nuevo)
  git('add', '--', 'docs/PENDIENTES.md')
  git('-c', `user.name=${quien.nombre}`, '-c', `user.email=${quien.mail}`, 'commit', '-q', '-m', 'Pendientes: los números de la lista, al día después de unir')
  return true
}

/** Avanza `base` hasta `sha` solo hacia adelante y si nadie la movió. Si está abierta en una carpeta, esa carpeta tiene que estar limpia. */
export function avanzar(git: Git, base: string, desde: string, sha: string): string {
  if (git('rev-parse', base) !== desde) return `${base} se movió mientras se unía y verificaba: no la toco. Volvé a correr npm run unir.`
  const lista = git('worktree', 'list', '--porcelain')
  const abierta = lista.split(/\n\n/).find((b) => b.split('\n').includes(`branch refs/heads/${base}`))
  const carpeta = abierta ? /^worktree (.+)$/m.exec(abierta)?.[1] ?? null : null
  if (!carpeta) { git('update-ref', `refs/heads/${base}`, sha, desde); return `${base} avanzó hasta ${sha.slice(0, 8)} (no está abierta en ninguna carpeta).` }
  const enCarpeta = gitEn(carpeta)
  if (enCarpeta('status', '--porcelain', '--untracked-files=no')) return `${base} está abierta en ${carpeta} con cambios sin commitear: no la toco. Avanzala vos: git merge --ff-only ${sha.slice(0, 8)}`
  enCarpeta('merge', '--ff-only', sha)
  return `${base} avanzó hasta ${sha.slice(0, 8)} (en ${carpeta}).`
}

/** Corre verificar en la foto (con --aca: ya es una foto fija), que guarda el resultado con `clave`. Devuelve si pasó. */
function verificar(dir: string, o: Opciones, nombre: string, clave: Clave | null): Promise<boolean> {
  const args = [path.join(dir, 'scripts', 'verificar.mjs'), '--aca', ...(o.rapido ? ['--rapido'] : []), ...(o.sinEsperar ? ['--sin-esperar'] : [])]
  const hijo = spawn(process.execPath, args, { cwd: dir, stdio: 'inherit', env: { ...process.env, PAILA_FOTO: nombre, PAILA_SESION: process.env.PAILA_SESION || quienSoy(), ...envClave(clave) } })
  return new Promise((ok) => hijo.on('close', (c) => ok(c === 0)))
}

async function main() {
  const o = leerArgs(process.argv.slice(2))
  if (!o.ramas.length) { console.log('Uso: npm run unir -- rama1 rama2 … [--rapido] [--sin-verificar] [--avanzar] [--de-nuevo] [--base main]'); process.exitCode = 2; return }
  const repo = process.cwd(), git = gitEn(repo)
  for (const r of [o.base, ...o.ramas]) if (!intentar(() => git('rev-parse', '--verify', '-q', `${r}^{commit}`))) { console.log(`No existe la rama «${r}».`); process.exitCode = 2; return }
  const desde = git('rev-parse', o.base)
  if (instalarDriver(repo)) console.log('Anoté en git el unidor de docs/PENDIENTES.md (sus choques de números se resuelven solos).')
  const foto = crearCopia({ repo, ref: desde })
  const borrar = () => sacarCopia(foto.dir, repo)
  process.on('exit', borrar)
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(s, () => {})
  console.log(`Foto fija de ${o.base} (${desde.slice(0, 8)}) armada en ${duracion(foto.ms)}: ${foto.dir}`)
  const enFoto = gitEn(foto.dir), quien = firma(git, o.base, o.autor)
  const pasos: Paso[] = []
  for (const r of o.ramas) {
    const p = unirRama(enFoto, foto.dir, r, quien)
    pasos.push(p)
    console.log(`  ${r}: ${p.como}${p.commits ? ` (${p.commits} ${p.commits === 1 ? 'commit' : 'commits'})` : ''}${p.archivos ? ` en ${p.archivos.join(', ')}` : ''}`)
    if (p.como === 'choque') break
  }
  const choque = pasos.find((p) => p.como === 'choque')
  if (choque) {
    const antes = pasos.filter((p) => p !== choque).map((p) => p.rama)
    console.log(`\nFrené en ${choque.rama}: choca con ${antes.length ? `${o.base} + ${antes.join(' + ')}` : o.base} en ${choque.archivos!.join(', ')}.\nResolvelo en esa rama (uniéndole ${o.base}${antes.length ? ' y las de antes' : ''}) y volvé a correr npm run unir. No toqué nada más.`)
    process.exitCode = 1
    return
  }
  if (numerosAlDia(enFoto, foto.dir, quien)) console.log('  docs/PENDIENTES.md: números rehechos en un commit aparte (npm run pendientes -- --arreglar)')
  const sha = enFoto('rev-parse', 'HEAD')
  if (sha === desde) { console.log(`\nNo había nada para unir: todas ya estaban en ${o.base}.`); return }
  const rama = nombreRama((r) => !!intentar(() => git('rev-parse', '--verify', '-q', `refs/heads/${r}`)))
  git('branch', rama, sha)
  console.log(`\nLa unión quedó en la rama ${rama} (${sha.slice(0, 8)}).`)
  // si este mismo árbol ya pasó (el ayudante verificó su rama y main no se movió), no se repite
  const clave = o.verificar ? claveDe(foto.dir) : null
  const ya = clave && !o.deNuevo ? intentarNulo(() => buscarVerificado(leerVerificados(archivoVerificados(repo)), { ...clave, modo: o.rapido ? 'rapida' : 'completa' })) : null
  if (ya) console.log(`\n${avisoYaPaso(ya)}`)
  const bien = !o.verificar || !!ya || (await verificar(foto.dir, o, `${sha.slice(0, 8)} (${o.base} + ${o.ramas.join(' + ')})`, clave))
  borrar()
  process.off('exit', borrar)
  if (!bien) { console.log(`\nLa verificación de la unión falló: ${o.base} no se toca. El resultado sigue en ${rama} para mirarlo.`); process.exitCode = 1; return }
  const verif = !o.verificar ? 'Unión hecha (sin verificar)' : ya ? 'Unión verificada (ya había pasado)' : 'Unión verificada'
  if (o.avanzar && o.verificar) { console.log(`\n${verif}. ${avanzar(git, o.base, desde, sha)} No se subió nada a GitHub.`); return }
  if (o.avanzar) console.log(`\n--avanzar no corre sin verificar: ${o.base} queda como estaba.`)
  console.log(`\n${verif}. ${o.base} está lista para avanzar sin choques (fast-forward), en la carpeta que la tiene abierta:\n  git merge --ff-only ${rama}\n(o npm run unir con --avanzar). No se subió nada a GitHub.`)
}

if (process.argv[1] && /unir(-\d+)?\.m?[jt]s$/.test(process.argv[1]) && !/pendientes/.test(process.argv[1])) await main()
