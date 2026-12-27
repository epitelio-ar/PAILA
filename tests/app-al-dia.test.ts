// El recorrido y las capturas no miran una app armada con código viejo (scripts/app-al-dia.mjs): frenan y dicen qué correr. No cuentan
// los papeles ni las pruebas, y se puede seguir igual a propósito. Con un repositorio de mentira: no abre ni arma nada.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { appVieja, avisoAppVieja, exigirAppAlDia } from '../scripts/app-al-dia.mjs'

const CODIGO = ['apps/paila/package.json', 'apps/paila/electron/main.ts', 'apps/paila/ui/src/App.tsx', 'apps/napia/package.json', 'apps/napia/ui/src/App.tsx', 'packages/core/scan.ts', 'packages/core/viejo.ts']
const OTROS = ['docs/AHORA.md', 'tests/algo.test.ts', 'scripts/recorrido.ts', 'packages/core/README.md', 'packages/core/node_modules/x/index.js']
const ARMADO = ['paila', 'napia'].flatMap((p) => [`apps/${p}/out/main/arranque.js`, `apps/${p}/out/main/main.js`, `apps/${p}/out/renderer/index.html`])
const HORA = 3600, T = Date.now() / 1000 - 48 * HORA
let raiz = ''
const fecha = (rel: string, t: number) => fs.utimesSync(path.join(raiz, rel), t, t)
/** Pone todas las carpetas en una fecha: crear los archivos de la prueba las deja en la de ahora. */
const carpetas = (t: number) => { for (const d of fs.readdirSync(raiz, { recursive: true, withFileTypes: true })) if (d.isDirectory()) fecha(path.relative(raiz, path.join(d.parentPath, d.name)), t) }
beforeEach(() => {
  raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-al-dia-'))
  for (const f of [...CODIGO, ...OTROS, ...ARMADO]) { fs.mkdirSync(path.dirname(path.join(raiz, f)), { recursive: true }); fs.writeFileSync(path.join(raiz, f), '{}') }
  for (const f of [...CODIGO, ...OTROS]) fecha(f, T)
  for (const f of ARMADO) fecha(f, T + HORA)
  carpetas(T)
})
afterEach(() => fs.rmSync(raiz, { recursive: true, force: true }))

const correr = (argv: string[] = [], programas: ('paila' | 'napia')[] = ['paila']) => {
  const dijo: string[] = [], codigos: number[] = []
  exigirAppAlDia('recorrido', programas, { desde: raiz, argv, decir: (t) => dijo.push(t), salir: (n) => { codigos.push(n) } })
  return { dijo: dijo.join('\n'), codigos }
}

describe('la app armada, ¿es del código de ahora?', () => {
  it('al día: no dice nada y sigue', () => {
    expect(appVieja(raiz, ['paila', 'napia'])).toBeNull()
    expect(correr()).toEqual({ dijo: '', codigos: [] })
  })

  it('el código cambió después: frena, y dice desde cuándo, qué cambió y qué correr', () => {
    fecha('packages/core/scan.ts', T + 11 * HORA); fecha('apps/paila/ui/src/App.tsx', T + 2 * HORA)
    const r = correr()
    expect(r.codigos).toEqual([2])
    expect(r.dijo).toContain('packages/core/scan.ts y 1 más')
    expect(r.dijo).toContain('npm run build')
    expect(r.dijo).toContain('npm run recorrido -- --con-app-vieja')
  })

  it('a propósito, sigue igual y lo avisa', () => {
    fecha('packages/core/scan.ts', T + 11 * HORA)
    const r = correr(['--con-app-vieja'])
    expect(r.codigos).toEqual([])
    expect(r.dijo).toMatch(/^Ojo: .*más vieja que el código.*Sigo igual/)
  })

  it('los papeles, las pruebas, los guiones y lo instalado no cuentan', () => {
    for (const f of OTROS) fecha(f, T + 11 * HORA)
    for (const d of ['docs', 'tests', 'scripts', 'packages/core/node_modules']) fecha(d, T + 11 * HORA)
    expect(correr().codigos).toEqual([])
  })

  it('un archivo borrado no deja ninguno más nuevo, pero también frena', () => {
    fs.rmSync(path.join(raiz, 'packages/core/viejo.ts'))
    const v = appVieja(raiz)!
    expect(v.cambios.map((c) => c.ruta)).toEqual(['packages/core'])
    expect(avisoAppVieja(v, 'captura')).toContain('se borró o se movió algo en packages/core')
  })

  it('cada programa mira lo suyo: un cambio de NAPIA no frena una foto de PAILA', () => {
    fecha('apps/napia/ui/src/App.tsx', T + 11 * HORA)
    expect(correr([], ['paila']).codigos).toEqual([])
    const r = correr([], ['paila', 'napia'])
    expect(r.codigos).toEqual([2])
    expect(r.dijo).toContain('La NAPIA armada')
  })

  it('un armado a medias frena siempre, también con --con-app-vieja: no hay qué mirar', () => {
    fs.rmSync(path.join(raiz, 'apps/paila/out/renderer/index.html'))
    expect(correr(['--con-app-vieja'])).toEqual({ dijo: 'PAILA no está armada (o quedó a medio armar). Primero: npm run build', codigos: [2] })
    fs.rmSync(path.join(raiz, 'apps/paila/out'), { recursive: true })
    expect(correr().codigos).toEqual([2])
  })

  it('un armado que se cortó: vale lo más viejo de lo armado', () => {
    fecha('packages/core/scan.ts', T + 2 * HORA); fecha('apps/paila/out/main/main.js', T + 3 * HORA)
    expect(correr().codigos).toEqual([2])
  })
})

describe('los tres comandos lo preguntan antes de abrir nada', () => {
  it.each([['recorrido.ts', /async function main\(\) \{\n\s*exigirAppAlDia\('recorrido'/], ['capturas.ts', /exigirAppAlDia\('capturas'[^]*copiaDeLaBase\('paila-capturas-datos'\)/], ['captura.mjs', /exigirAppAlDia\('captura'[^]*if \(o\.guion\)[^]*capturar\(o\)/]])('%s', (f, orden) => {
    expect(fs.readFileSync(path.join('scripts', f), 'utf8')).toMatch(orden)
  })

  it('captura, corrido de verdad sobre un armado viejo: código 2 y ninguna foto', () => {
    // una copia de los guiones adentro del repositorio de mentira: captura.mjs busca la app desde su propia carpeta
    for (const f of ['captura.mjs', 'app-ruta.mjs', 'matar.mjs', 'corrido.mjs', 'app-al-dia.mjs']) fs.copyFileSync(path.join('scripts', f), path.join(raiz, 'scripts', f))
    fecha('packages/core/scan.ts', T + 11 * HORA)
    const foto = path.join(raiz, 'x.png'), r = spawnSync(process.execPath, [path.join(raiz, 'scripts', 'captura.mjs'), 'Inicio', '--salida', foto, '--datos', path.join(raiz, 'datos')], { encoding: 'utf8', cwd: raiz })
    expect(r.stderr).toContain('npm run captura -- --con-app-vieja')
    expect([r.status, fs.existsSync(foto)]).toEqual([2, false])
  })
})
