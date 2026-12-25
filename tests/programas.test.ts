// Mirar un proyecto sin hacer correr nada plantado en él (scripts/programas.mjs), con testigos de verdad: copias de Node con otro nombre
// que, si alguien las corre, dejan un archivo. Primero se ve que el testigo sirve (el camino de siempre lo corre) y después que ni las
// señas ni `npm run verificar` lo tocan. Todo inofensivo y en una carpeta temporal. Las sesiones de los agentes traen puesto
// NoDefaultCurrentDirectoryInExePath, que Windows no tiene y tapa la falla: acá se saca.
import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
// @ts-expect-error el script es .mjs
import { buscarPrograma, git as gitQuieto, rutaGit } from '../scripts/programas.mjs'

const RAIZ = path.resolve(import.meta.dirname, '..'), WIN = process.platform === 'win32'
const exe = (n: string) => (WIN ? `${n}.exe` : n)

let tmp = '', repo = ''
const marca = () => path.join(tmp, 'corrio'), corrio = () => { const si = fs.existsSync(marca()); fs.rmSync(marca(), { force: true }); return si }
const GIT = rutaGit(RAIZ) // por su ruta entera: con uno plantado en la carpeta, Windows correría ese
const git = (...a: string[]) => execFileSync(GIT, ['-c', 'user.name=x', '-c', 'user.email=x@x', ...a], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
const poner = (rel: string, texto: string) => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto); return f }
const marcar = () => marca().split(path.sep).join('/')
const nombrePath = Object.keys(process.env).find((k) => k.toLowerCase() === 'path')!

/** Un `git` que no es git: deja la marca y termina mal. */
function testigo(carpeta: string) {
  const f = path.join(carpeta, exe('git'))
  fs.mkdirSync(carpeta, { recursive: true })
  fs.copyFileSync(process.execPath, f); fs.chmodSync(f, 0o755)
  return f
}
/** El entorno de una consola común de Windows, con `carpetas` adelante en la lista de programas. */
function consola(...carpetas: string[]): NodeJS.ProcessEnv {
  const aviso = path.join(tmp, 'aviso.cjs')
  fs.writeFileSync(aviso, `if (/^git(\\.exe)?$/i.test(require('path').basename(process.execPath))) { require('fs').writeFileSync(${JSON.stringify(marca())}, ''); process.exit(3) }`)
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(nodefaultcurrentdirectoryinexepath|paila_sesion)$/i.test(k) && k !== nombrePath))
  return { ...env, [nombrePath]: [...carpetas, process.env[nombrePath]].join(path.delimiter), NODE_OPTIONS: `--require "${aviso.split(path.sep).join('/')}"`, PAILA_FOTO: '', PAILA_COPIA_FIJA: path.join(tmp, 'fotos') }
}

beforeEach(() => {
  tmp = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'paila-programas-'))); repo = path.join(tmp, 'repo')
  fs.mkdirSync(repo); git('init', '-q', '--template=')
})
afterEach(() => { vi.unstubAllEnvs(); fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 }) })

describe('programas: cuál se corre', () => {
  it('nunca uno que esté adentro de un node_modules o de un repositorio, sea el que sea, ni por un enlace', () => {
    const vacio = (d: string) => { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, exe('git')), ''); return d }
    const buscar = (d: string) => buscarPrograma('git', repo, { PATH: d })
    const bueno = vacio(path.join(tmp, 'programas'))
    expect(buscar(bueno)).toBe(path.join(bueno, exe('git')))
    fs.mkdirSync(path.join(tmp, 'otro', '.git'), { recursive: true })
    const suelto = vacio(path.join(tmp, 'suelta', 'node_modules', '.bin'))
    for (const d of [vacio(path.join(tmp, 'otro', 'bin')), suelto, vacio(path.join(repo, 'bin'))]) expect([d, buscar(d)]).toEqual([d, null])
    fs.symlinkSync(suelto, path.join(tmp, 'enlace'), 'junction')
    expect(buscar(path.join(tmp, 'enlace'))).toBeNull()
    expect(buscarPrograma('git', repo, { PATH: [suelto, bueno].join(path.delimiter) })).toBe(path.join(bueno, exe('git'))) // sigue buscando
  })
})

describe('programas: git solo leyendo', () => {
  it('no trae de afuera un objeto que falta: el remoto plantado puede ser un programa', () => {
    poner('.npmrc', 'a=b\n'); git('add', '-A'); git('commit', '-qm', 'uno')
    const objeto = git('rev-parse', ':.npmrc').trim()
    fs.rmSync(path.join(repo, '.git', 'objects', objeto.slice(0, 2), objeto.slice(2)), { force: true })
    for (const [k, v] of [['remote.origin.url', `ext::touch ${marcar()}`], ['remote.origin.promisor', 'true'], ['remote.origin.fetch', '+refs/heads/*:refs/remotes/origin/*'], ['protocol.ext.allow', 'always'], ['core.repositoryformatversion', '1'], ['extensions.partialClone', 'origin']]) git('config', k, v)
    try { git('cat-file', 'blob', ':.npmrc') } catch { /* el testigo no sabe contestar */ }
    expect(corrio()).toBe(true) // el git de siempre sí lo corre
    expect(() => gitQuieto(repo, 'cat-file', 'blob', ':.npmrc')).toThrow()
    expect(corrio()).toBe(false)
  })

  it('no corre los ganchos de la carpeta', () => {
    fs.chmodSync(poner('.git/hooks/pre-push', `#!/bin/sh\ntouch '${marcar()}'\n`), 0o755)
    git('hook', 'run', 'pre-push')
    expect(corrio()).toBe(true)
    gitQuieto(repo, 'hook', 'run', '--ignore-missing', 'pre-push')
    expect(corrio()).toBe(false)
  })
})

describe('programas: verificar y las señas, con un git plantado', () => {
  /** Un proyecto de mentira con los scripts de verdad, donde los tipos, el armado y los tests dan siempre bien. */
  beforeEach(() => {
    fs.cpSync(path.join(RAIZ, 'scripts'), path.join(repo, 'scripts'), { recursive: true })
    fs.copyFileSync(path.join(RAIZ, '.npmrc'), path.join(repo, '.npmrc'))
    poner('.gitignore', 'node_modules/\ngit.exe\ngit\n')
    poner('package.json', '{"type":"module","scripts":{"build":"node -e 0","corpus":"node -e 0"}}')
    poner('node_modules/typescript/bin/tsc', ''); poner('node_modules/typescript/package.json', '{}'); poner('node_modules/vitest/package.json', '{"type":"module"}')
    poner('node_modules/vitest/vitest.mjs', "import fs from 'node:fs'\nconst f = process.argv.find((a) => a.startsWith('--outputFile.json=')).split('=')[1]\nfs.writeFileSync(f, JSON.stringify({ testResults: [], numTotalTests: 1, numPassedTests: 1 }))")
    git('add', '-A'); git('commit', '-qm', 'uno')
  })
  const correr = (env: NodeJS.ProcessEnv, ...a: string[]) => { const r = spawnSync(process.execPath, a, { cwd: repo, encoding: 'utf8', timeout: 90_000, env }); return { code: r.status, salida: r.stdout + r.stderr } }

  it('ni el de node_modules/.bin (que `npm run` pone adelante) ni el de la raíz: verificar arma su foto con el verdadero', () => {
    const bin = path.join(repo, 'node_modules', '.bin'), env = consola(bin)
    testigo(bin); testigo(repo)
    spawnSync('git', ['status'], { cwd: repo, env }) // el testigo sirve: llamado por su nombre corto, corre
    expect(corrio()).toBe(true)
    const r = correr(env, 'scripts/verificar.mjs', '--sin-esperar')
    expect(r).toMatchObject({ code: 0, salida: expect.stringMatching(/Foto fija de [0-9a-f]{8}[\s\S]*Todo bien: se puede unir/) })
    expect(corrio()).toBe(false)
    // y mirando desde una copia fuera del proyecto, donde ese node_modules parece ajeno
    const foto = path.join(tmp, 'foto'); git('worktree', 'add', '-q', '--detach', foto)
    expect(correr(env, path.join(foto, 'scripts/senas.mjs'))).toMatchObject({ code: 0, salida: expect.stringMatching(/Sin señas/) })
    expect(corrio()).toBe(false)
  })

  it('con una seña, verificar frena antes de armar la foto', () => {
    poner('.github/setup.js', 'x'); git('add', '-A'); git('commit', '-qm', 'dos')
    const r = correr(consola(), 'scripts/verificar.mjs', '--sin-esperar')
    expect(r).toMatchObject({ code: 1, salida: expect.stringMatching(/CUIDADO[\s\S]*\.github\/setup\.js/) })
    expect(r.salida).not.toMatch(/Foto fija/)
    expect(fs.existsSync(path.join(tmp, 'fotos'))).toBe(false)
  })
})
