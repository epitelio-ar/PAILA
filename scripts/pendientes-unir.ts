// Unir dos versiones de docs/PENDIENTES.md sin pelear por los números: cuando dos ramas suman o mueven filas, git choca en los
// «(n)» de cada sección, en la línea «Hoy: …» y en las filas agregadas al mismo final de tabla. Acá se apartan los números, se
// une con `git merge-file`, se juntan las filas de los dos lados (si una misma fila cambió distinto en los dos, eso sí es un
// choque de verdad y se deja como lo dejaría git) y se recalculan los números con lo mismo que usa tests/pendientes.test.ts.
//
// Se usa de dos maneras:
//   npm run pendientes -- --arreglar     en la carpeta de trabajo: números al día; en medio de un choque, además lo resuelve
//   git, solo, al unir ramas             el «merge driver» `pendientes` (.gitattributes; lo anota en la configuración de git
//                                        `npm run unir`, con `instalarDriver`): scripts/pendientes.ts --unir-git %O %A %B
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { celdas, leerPendientes, recalcular } from './pendientes'

const ARCHIVO = 'docs/PENDIENTES.md'
const HOY_NEUTRO = '**Hoy: —.**'

/** La lista sin sus números (todos los «(n)» en «(0)» y la línea «Hoy» vacía), para que unir no choque por ellos. */
export function neutro(md: string): string {
  return md.split('\n').map((l) => (l.startsWith('## ') ? l.replace(/\(\d+\)(\s*)$/, '(0)$1') : l)).join('\n')
    .replace(/\*\*Hoy: [^*\n]*?\.\*\*/, HOY_NEUTRO)
}

/** `git merge-file` con las tres versiones (marcas de choque con la base en el medio, estilo diff3). */
export function unirConGit(nuestro: string, base: string, suyo: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pendientes-'))
  try {
    const f = (nombre: string, texto: string) => { const x = path.join(dir, nombre); fs.writeFileSync(x, texto); return x }
    const args = ['merge-file', '-p', '--diff3', '-L', 'nuestro', '-L', 'base', '-L', 'suyo', f('nuestro', nuestro), f('base', base), f('suyo', suyo)]
    const r = spawnSync('git', args, { encoding: 'utf8', maxBuffer: 64 << 20, timeout: 60_000 })
    // sale con la cantidad de choques (hasta 127); más que eso es un error de git
    if (r.error || r.status == null || r.status > 127) throw new Error(`git merge-file no anduvo: ${r.error?.message ?? r.stderr}`)
    return r.stdout
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

const filaO = (l: string) => celdas(l)?.[0] ?? null
const soloFilas = (xs: string[]) => xs.every((l) => l.trim() === '' || filaO(l))

/**
 * Un choque de git adentro de una tabla: junta las filas de los dos lados. Por fila (por su id): si cambió de un solo lado, gana
 * ese lado; si cambió igual en los dos, va una vez; si cambió distinto en los dos (o uno la cambió y el otro la sacó), es un
 * choque de verdad: null. Las filas nuevas de los dos lados entran todas (primero las nuestras). Si el choque tiene algo que no
 * es una fila (un título, un párrafo), tampoco se toca: null.
 */
export function juntarFilas(nuestro: string[], base: string[], suyo: string[]): string[] | null {
  if (nuestro.join('\n') === suyo.join('\n')) return nuestro
  if (![nuestro, base, suyo].every(soloFilas)) return null
  const mapa = (xs: string[]) => new Map(xs.filter(filaO).map((l) => [filaO(l)!, l] as const))
  const n = mapa(nuestro), b = mapa(base), s = mapa(suyo)
  const ids = [...n.keys(), ...[...s.keys()].filter((id) => !n.has(id)), ...[...b.keys()].filter((id) => !n.has(id) && !s.has(id))]
  const filas: string[] = []
  for (const id of ids) {
    const vn = n.get(id), vb = b.get(id), vs = s.get(id)
    const queda = vn === vs ? vn : vn === vb ? vs : vs === vb ? vn : null
    if (queda === null) return null
    if (queda !== undefined) filas.push(queda)
  }
  // los renglones en blanco de las puntas (el que separa la tabla de la sección siguiente) quedan como estaban
  const blancosAlFinal = (xs: string[]) => xs.length - (xs.findLastIndex((l) => l.trim() !== '') + 1)
  const blancosAlPrincipio = Math.max(0, nuestro.findIndex((l) => l.trim() !== ''))
  return [...Array(blancosAlPrincipio).fill(''), ...filas, ...Array(Math.max(blancosAlFinal(nuestro), blancosAlFinal(suyo))).fill('')]
}

/** Resuelve todos los choques (marcas de `git merge-file --diff3`) que son solo de filas; null si queda alguno de verdad. */
export function resolverChoques(texto: string): string | null {
  const ls = texto.split('\n'), out: string[] = []
  for (let i = 0; i < ls.length; i++) {
    if (!/^<{7}( |$)/.test(ls[i])) { out.push(ls[i]); continue }
    const partes: string[][] = [[], [], []]
    let k = 0
    for (i++; i < ls.length && !/^>{7}( |$)/.test(ls[i]); i++) {
      if (/^\|{7}( |$)/.test(ls[i])) k = 1
      else if (/^={7}$/.test(ls[i])) k = 2
      else partes[k].push(ls[i])
    }
    const r = juntarFilas(partes[0], partes[1], partes[2])
    if (!r) return null
    out.push(...r)
  }
  return out.join('\n')
}

export interface Union { texto: string; resuelto: boolean; motivo?: string }

/** Une la nuestra y la suya (con la base de las dos) y deja los números al día. Si no se puede, el choque como lo deja git. */
export function unirPendientes(nuestro: string, base: string, suyo: string, unir = unirConGit): Union {
  const junto = resolverChoques(unir(neutro(nuestro), neutro(base), neutro(suyo)))
  const repetidos = junto == null ? [] : [...new Set(leerPendientes(junto).map((p) => p.id).filter((id, i, xs) => xs.indexOf(id) !== i))]
  if (junto != null && !repetidos.length) return { texto: recalcular(junto), resuelto: true }
  const motivo = junto == null ? 'las dos ramas cambiaron distinto la misma fila (o algo que no es una fila)' : `quedarían repetidas: ${repetidos.join(', ')}`
  return { texto: unir(nuestro, base, suyo), resuelto: false, motivo }
}

/** El «merge driver» de git: %O (base), %A (la nuestra, donde queda el resultado) y %B (la suya). 0 = resuelto. */
export function driverGit(base: string, nuestro: string, suyo: string): number {
  const leer = (f: string) => fs.readFileSync(f, 'utf8')
  const r = unirPendientes(leer(nuestro), leer(base), leer(suyo))
  fs.writeFileSync(nuestro, r.texto)
  console.error(r.resuelto ? `[pendientes] ${ARCHIVO}: filas de las dos ramas juntas y números recalculados.` : `[pendientes] ${ARCHIVO}: choque de verdad (${r.motivo}); se resuelve a mano y después npm run pendientes -- --arreglar.`)
  return r.resuelto ? 0 : 1
}

/** Deja el driver anotado en la configuración del repositorio (la comparten todas las copias de trabajo). Devuelve si lo cambió. */
export function instalarDriver(raiz: string): boolean {
  // git lo corre con sh desde la raíz de la copia. Una copia vieja, sin este archivo, une como siempre (con marcas de choque): una
  // pendientes.ts sin --unir-git mostraría la lista, saldría bien y git tomaría la nuestra tal cual, perdiendo la suya.
  const cmd = 'if test -f scripts/pendientes-unir.ts; then node scripts/run-ts.mjs scripts/pendientes.ts --unir-git %O %A %B; else git merge-file -L nuestro -L base -L suyo %A %O %B; fi'
  const git = (...a: string[]) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  let hay = ''
  try { hay = git('config', '--get', 'merge.pendientes.driver') } catch { /* no estaba */ }
  if (hay === cmd) return false
  git('config', 'merge.pendientes.name', 'PAILA: junta las filas de docs/PENDIENTES.md y recalcula sus números')
  git('config', 'merge.pendientes.driver', cmd)
  return true
}

/**
 * Si git está en medio de un choque en la lista, lo resuelve con las tres versiones que guarda git (base, nuestra y suya): si
 * se puede, la escribe y le hace git add. null si no hay choque en curso.
 */
export function resolverEnCurso(raiz: string): Union | null {
  const git = (...a: string[]) => execFileSync('git', a, { cwd: raiz, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] })
  let etapas = ''
  try { etapas = git('ls-files', '-u', '--', ARCHIVO) } catch { /* sin git */ }
  if (!etapas.trim()) return null
  const version = (n: number) => { try { return git('show', `:${n}:${ARCHIVO}`) } catch { return '' } }
  const r = unirPendientes(version(2), version(1), version(3))
  if (r.resuelto) { fs.writeFileSync(path.join(raiz, ...ARCHIVO.split('/')), r.texto); git('add', '--', ARCHIVO) }
  return r
}

/** `npm run pendientes -- --arreglar`. */
export function arreglar(raiz: string): void {
  const f = path.join(raiz, ...ARCHIVO.split('/'))
  const r = resolverEnCurso(raiz)
  if (r && !r.resuelto) { console.log(`No lo puedo resolver solo: ${r.motivo}. Mirá las marcas de choque en ${ARCHIVO}, resolvelas y volvé a correr esto.`); process.exitCode = 1; return }
  if (r) { console.log(`Choque de ${ARCHIVO} resuelto: filas de las dos ramas juntas y números al día (ya está con git add). Seguí con git commit.`); return }
  const md = fs.readFileSync(f, 'utf8')
  if (/^<{7}( |$)/m.test(md)) { console.log(`${ARCHIVO} tiene marcas de choque y git ya no tiene las tres versiones: resolvelas a mano y volvé a correr esto.`); process.exitCode = 1; return }
  const nuevo = recalcular(md)
  const hoy = (t: string) => /\*\*Hoy: ([^*\n]*?)\.\*\*/.exec(t)?.[1] ?? '¿?'
  if (nuevo === md) { console.log(`Los números ya estaban al día: ${hoy(md)}.`); return }
  fs.writeFileSync(f, nuevo)
  const secciones = (t: string) => t.split('\n').filter((l) => /^## .*\(\d+\)\s*$/.test(l))
  const [a, b] = [secciones(md), secciones(nuevo)]
  console.log(`Números arreglados en ${ARCHIVO}:`)
  if (hoy(md) !== hoy(nuevo)) console.log(`  Hoy: ${hoy(md)}  →  ${hoy(nuevo)}`)
  a.forEach((l, i) => { if (l !== b[i]) console.log(`  ${l.slice(3)}  →  ${b[i].slice(3)}`) })
}
