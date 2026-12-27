// La foto fija de `npm run verificar` y `npm run unir` (scripts/copia-fija.mjs), con un repositorio de git de verdad y un
// node_modules de mentira: la foto usa los paquetes de afuera sin copiarlos, los de la familia (@paila/…) son los suyos, lleva
// los programas que no están en git y, sobre todo, al borrarla no se lleva nada de afuera (son enlaces: un error acá borraría el
// node_modules del proyecto).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { carpetaFotos, crearCopia, limpiarViejas, raizModulos, sacarCopia, sinCommitear } from '../scripts/copia-fija.mjs'

const base = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-copia-fija-'))
const repo = path.join(base, 'repo'), fotos = path.join(base, 'fotos')
afterAll(() => fs.rmSync(base, { recursive: true, force: true }))
const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=dj.ejemplo@correo.com', '-c', 'core.autocrlf=false', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const poner = (rel: string, texto = 'x') => { const f = path.join(repo, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto) }
const real = (p: string) => fs.realpathSync(p).toLowerCase()

function armarRepo() {
  poner('.gitignore', 'node_modules/\napps/paila/recursos/ffprobe/\n')
  poner('package.json', '{"name":"familia","workspaces":["apps/*","packages/*"]}')
  poner('packages/core/index.js', 'export const version = 1\n')
  poner('apps/paila/package.json', '{"name":"paila"}')
  poner('apps/paila/recursos/ffprobe/ffprobe.exe', 'programa que se baja aparte')
  poner('node_modules/vitest/package.json', '{"name":"vitest"}')
  poner('node_modules/@types/node/index.d.ts', '// tipos')
  poner('node_modules/.bin/vitest.cmd', '@node "%~dp0\\..\\vitest\\vitest.mjs" %*')
  poner('node_modules/.cache/paila-run/viejo.mjs', 'de la carpeta de siempre')
  poner('node_modules/.package-lock.json', '{}')
  fs.mkdirSync(path.join(repo, 'node_modules', '@paila'), { recursive: true })
  fs.symlinkSync(path.join(repo, 'packages', 'core'), path.join(repo, 'node_modules', '@paila', 'core'), 'junction')
  fs.symlinkSync(path.join(repo, 'apps', 'paila'), path.join(repo, 'node_modules', 'paila'), 'junction')
  git(repo, 'init', '-q', '-b', 'main'); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'base')
}

describe('la foto fija', () => {
  armarRepo()

  it('usa los paquetes de afuera sin copiarlos, los de la familia son los de la foto y lleva los programas que no están en git', () => {
    const f = crearCopia({ repo, carpeta: fotos })
    try {
      expect(path.basename(f.dir)).toMatch(new RegExp(`^paila-fija-${process.pid}-`))
      expect(f.sha).toBe(git(repo, 'rev-parse', 'HEAD').trim())
      expect(real(path.join(f.dir, 'node_modules', 'vitest'))).toBe(real(path.join(repo, 'node_modules', 'vitest')))
      expect(real(path.join(f.dir, 'node_modules', '@types', 'node'))).toBe(real(path.join(repo, 'node_modules', '@types', 'node')))
      expect(real(path.join(f.dir, 'node_modules', '@paila', 'core'))).toBe(real(path.join(f.dir, 'packages', 'core')))
      expect(real(path.join(f.dir, 'node_modules', 'paila'))).toBe(real(path.join(f.dir, 'apps', 'paila')))
      // los grupos son carpetas de la foto: lo que se toque ahí no llega a la de siempre
      expect(fs.lstatSync(path.join(f.dir, 'node_modules', '@paila')).isSymbolicLink()).toBe(false)
      expect(fs.existsSync(path.join(f.dir, 'node_modules', '.cache'))).toBe(false)
      expect(fs.readFileSync(path.join(f.dir, 'apps', 'paila', 'recursos', 'ffprobe', 'ffprobe.exe'), 'utf8')).toBe('programa que se baja aparte')
      expect(raizModulos(f.dir)).toBe(f.dir)
    } finally { sacarCopia(f.dir, repo) }
    expect(fs.existsSync(f.dir)).toBe(false)
    expect(git(repo, 'worktree', 'list')).not.toContain('paila-fija')
  })

  it('al borrarla no se lleva nada de afuera', () => {
    for (const rel of ['node_modules/vitest/package.json', 'node_modules/@types/node/index.d.ts', 'node_modules/.bin/vitest.cmd', 'node_modules/.cache/paila-run/viejo.mjs', 'packages/core/index.js', 'apps/paila/recursos/ffprobe/ffprobe.exe']) {
      expect(fs.existsSync(path.join(repo, rel)), rel).toBe(true)
    }
    expect(real(path.join(repo, 'node_modules', '@paila', 'core'))).toBe(real(path.join(repo, 'packages', 'core')))
  })

  it('lo que no está commiteado no entra, salvo con conCambios; y se avisa', () => {
    poner('packages/core/index.js', 'export const version = 2\n')
    poner('packages/core/nuevo.js', 'export const nuevo = true\n')
    expect(sinCommitear(repo).map((l: string) => l.slice(3)).sort()).toEqual(['packages/core/index.js', 'packages/core/nuevo.js'])
    const sin = crearCopia({ repo, carpeta: fotos })
    const con = crearCopia({ repo, carpeta: fotos, conCambios: true })
    try {
      expect(fs.readFileSync(path.join(sin.dir, 'packages', 'core', 'index.js'), 'utf8')).toContain('version = 1')
      expect(fs.existsSync(path.join(sin.dir, 'packages', 'core', 'nuevo.js'))).toBe(false)
      expect(fs.readFileSync(path.join(con.dir, 'packages', 'core', 'index.js'), 'utf8')).toContain('version = 2')
      expect(fs.existsSync(path.join(con.dir, 'packages', 'core', 'nuevo.js'))).toBe(true)
    } finally { sacarCopia(sin.dir, repo); sacarCopia(con.dir, repo) }
    expect(fs.readFileSync(path.join(repo, 'packages', 'core', 'index.js'), 'utf8')).toContain('version = 2')
  })

  it('la foto de un proceso que ya no existe se limpia sola', () => {
    const vieja = path.join(fotos, 'paila-fija-999999-viejo')
    git(repo, 'worktree', 'add', '-q', '--detach', vieja, 'HEAD')
    fs.mkdirSync(path.join(vieja, 'node_modules'), { recursive: true })
    fs.symlinkSync(path.join(repo, 'node_modules', 'vitest'), path.join(vieja, 'node_modules', 'vitest'), 'junction')
    expect(limpiarViejas(repo)).toBe(1)
    expect(fs.existsSync(vieja)).toBe(false)
    expect(fs.existsSync(path.join(repo, 'node_modules', 'vitest', 'package.json'))).toBe(true)
  })

  it('con la carpeta temporal detrás de un enlace (en Mac, siempre), la foto queda en la ruta de verdad', () => {
    const deVerdad = path.join(base, 'de-verdad'), enlace = path.join(base, 'enlace'), antes = process.env.PAILA_COPIA_FIJA
    fs.mkdirSync(deVerdad); fs.symlinkSync(deVerdad, enlace, 'junction')
    try {
      process.env.PAILA_COPIA_FIJA = enlace
      expect(carpetaFotos()).toBe(fs.realpathSync(deVerdad))
      process.env.PAILA_COPIA_FIJA = path.join(base, 'todavia-no-esta')
      expect(carpetaFotos()).toBe(process.env.PAILA_COPIA_FIJA)
    } finally { if (antes === undefined) delete process.env.PAILA_COPIA_FIJA; else process.env.PAILA_COPIA_FIJA = antes }
  })
})
