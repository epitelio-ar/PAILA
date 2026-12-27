// «¿Se corrió este archivo?» (scripts/corrido.mjs), una sola ayuda para todos los guiones. Cada guion que la usa se corre acá de
// verdad a través de un enlace a la carpeta del proyecto, con una ayuda espía que usa la de siempre, dice qué contestó y corta antes
// de que el guion haga nada. Y un guion nuevo que vuelva a comparar a mano la ruta con la que lo llamaron, falla.
import { build } from 'esbuild'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { esElCorrido, seLlama } from '../scripts/corrido.mjs'
import { externos } from '../scripts/externos.mjs'

const RAIZ = fs.realpathSync(path.resolve(import.meta.dirname, '..'))
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-corrido-')), enlace = path.join(tmp, 'por-un-enlace')
const cache = path.join(RAIZ, 'node_modules', '.cache', 'paila-run'), armados: string[] = []
const leer = (f: string) => fs.readFileSync(path.join(RAIZ, f), 'utf8')

function archivos(dir: string): string[] {
  return fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`
    if (e.isDirectory()) return ['node_modules', 'out', 'dist', 'recursos'].includes(e.name) ? [] : archivos(rel)
    return /\.(mjs|cjs|js|ts|tsx|mts)$/.test(e.name) && !e.name.endsWith('.d.mts') ? [rel] : []
  })
}
const AYUDA = 'scripts/corrido.mjs'
const guiones = archivos('scripts').filter((f) => f !== AYUDA && /esElCorrido\(/.test(leer(f)))

/** Corre node y devuelve lo que dijo. Nunca más de medio minuto. */
const correr = (...args: string[]) => new Promise<string>((ok) => {
  const p = spawn(process.execPath, args, { cwd: tmp, timeout: 30_000, stdio: ['ignore', 'pipe', 'pipe'] })
  let s = ''
  p.stdout.on('data', (c) => { s += c }); p.stderr.on('data', (c) => { s += c })
  p.on('close', () => ok(s))
})

beforeAll(() => {
  fs.symlinkSync(RAIZ, enlace, 'junction')
  const deSiempre = JSON.stringify(pathToFileURL(path.join(RAIZ, AYUDA)).href)
  fs.writeFileSync(path.join(tmp, 'espia.mjs'), `import * as real from ${deSiempre}
export const seLlama = real.seLlama
export function esElCorrido(propio, nombre) {
  if (!real.esElCorrido(propio, nombre)) return false
  console.log('SE RECONOCE ' + nombre)
  process.exit(0)
}
`)
  // al importar './corrido.mjs' desde un guion, llega la espía
  const espia = JSON.stringify(pathToFileURL(path.join(tmp, 'espia.mjs')).href)
  fs.writeFileSync(path.join(tmp, 'ganchos.mjs'), `import { registerHooks } from 'node:module'
registerHooks({ resolve: (que, ctx, sigue) => (que === './corrido.mjs' ? { url: ${espia}, shortCircuit: true } : sigue(que, ctx)) })
`)
})
afterAll(() => { for (const f of armados) fs.rmSync(f, { force: true }); fs.rmSync(tmp, { recursive: true, force: true }) })

describe('un guion se reconoce por la ruta de verdad', () => {
  it('por un enlace de carpeta es el mismo; otro archivo, o ninguno, no', () => {
    const f = path.join(RAIZ, 'scripts', 'verificar.mjs')
    expect(esElCorrido(f, 'verificar.mjs', path.join(enlace, 'scripts', 'verificar.mjs'))).toBe(true)
    expect(esElCorrido(path.join(enlace, 'scripts', 'verificar.mjs'), 'verificar.mjs', f)).toBe(true)
    expect(esElCorrido(f, 'verificar.mjs', path.join(enlace, 'scripts', 'senas.mjs'))).toBe(false)
    expect(esElCorrido(f, 'verificar.mjs', path.join(tmp, 'no-esta.mjs'))).toBe(false)
    expect(esElCorrido(f, 'verificar.mjs', '')).toBe(false)
  })
  it('en Windows, la letra del disco y las mayúsculas no cambian nada; en los demás, sí', () => {
    const tal = { ruta: (p: string) => p }, propio = 'C:\\Trabajo\\PAILA\\scripts\\senas.mjs', pedido = 'c:\\TRABAJO\\paila\\scripts\\senas.mjs'
    expect(esElCorrido(propio, 'senas.mjs', pedido, { ...tal, windows: true })).toBe(true)
    expect(esElCorrido(propio, 'senas.mjs', 'D:\\Trabajo\\PAILA\\scripts\\senas.mjs', { ...tal, windows: true })).toBe(false)
    expect(esElCorrido('/a/Senas.mjs', 'senas.mjs', '/a/senas.mjs', { ...tal, windows: false })).toBe(false)
  })
  it('armado por run-ts, el archivo es uno solo para todos: se reconoce el que se pidió y no los que importa', () => {
    const armado = path.join(tmp, 'unir-4321.mjs')
    fs.writeFileSync(armado, '')
    expect(['unir.ts', 'turnos.mjs', 'pendientes.ts'].map((n) => esElCorrido(armado, n, armado))).toEqual([true, false, false])
    expect([seLlama('pendientes-unir-12.mjs', 'pendientes.ts'), seLlama('pendientes-unir-12.mjs', 'unir.ts'), seLlama('unir.ts', 'unir.ts'), seLlama('unir-12.mjs', 'unir.mjs')]).toEqual([false, false, true, false])
  })
})

describe('todos los guiones, corridos a través de un enlace', () => {
  it('están los delicados (los que hay: algunos no van al público)', () => {
    for (const n of ['verificar', 'armar-publico', 'barrera-push', 'captura', 'capturas-readme', 'controles', 'notas-version', 'papeles', 'turnos', 'senas'].filter((x) => fs.existsSync(path.join(RAIZ, 'scripts', `${x}.mjs`)))) expect(guiones).toContain(`scripts/${n}.mjs`)
  })
  it('cada uno se reconoce', async () => {
    const dicen: Record<string, string> = {}, cola = [...guiones]
    const uno = async () => {
      for (let g = cola.shift(); g; g = cola.shift()) {
        const nombre = path.basename(g)
        if (!g.endsWith('.ts')) { dicen[g] = await correr('--import', pathToFileURL(path.join(tmp, 'ganchos.mjs')).href, path.join(enlace, g)); continue }
        // un .ts, como lo arma scripts/run-ts.mjs
        const out = path.join(cache, `${nombre.slice(0, -3)}-${process.pid}.mjs`)
        armados.push(out)
        await build({ entryPoints: [path.join(RAIZ, g)], outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'silent', absWorkingDir: RAIZ,
          plugins: [{ name: 'espia', setup: (b) => { b.onResolve({ filter: /^\.\/corrido\.mjs$/ }, () => ({ path: path.join(tmp, 'espia.mjs') })) } }, externos] })
        dicen[g] = await correr('--no-warnings', path.join(enlace, path.relative(RAIZ, out)))
      }
    }
    await Promise.all([uno(), uno(), uno()])
    const mal = guiones.filter((g) => dicen[g].trim() !== `SE RECONOCE ${path.basename(g)}`)
    expect(mal.map((g) => `${g}: ${dicen[g].slice(0, 300) || 'no se reconoció y no dijo nada'}`)).toEqual([])
  }, 120_000)
})

describe('nadie vuelve a comparar a mano', () => {
  it('la ruta con la que se llamó a un guion se mira solo en scripts/corrido.mjs', () => {
    const aMano = /process\.argv\s*(\[\s*1\s*\]|\.at\(\s*1\s*\))|import\.meta\.main|require\.main/
    const todos = ['scripts', 'galeria', 'packages', 'apps'].filter((d) => fs.existsSync(path.join(RAIZ, d))).flatMap(archivos)
    expect(todos.filter((f) => f !== AYUDA && aMano.test(leer(f)))).toEqual([])
  })
  it('cada guion pregunta por sí mismo, con su nombre', () => {
    for (const g of guiones) for (const m of leer(g).matchAll(/esElCorrido\(([^)]*)\)/g)) expect(`${g}: ${m[1]}`).toBe(`${g}: import.meta.filename, '${path.basename(g)}'`)
  })
})
