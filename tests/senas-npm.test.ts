// Las señas de lo que corre apenas se usa npm en una carpeta (scripts/senas.mjs), con archivos inventados: un .npmrc que manda a correr un
// programa, un `node` o `git` dejado en la raíz, y los comandos de package.json que npm corre solos.
import { describe, expect, it } from 'vitest'
// @ts-expect-error el script es .mjs
import { clasificar } from '../scripts/senas.mjs'

const nivel = (ruta: string, texto: string | null = '', conocidas?: unknown) => clasificar(ruta, texto, conocidas)?.nivel ?? null

describe('señas: lo que corre con solo usar npm', () => {
  it('un .npmrc que le hace correr un programa a npm es una seña, también disfrazado; los ajustes comunes, no', () => {
    const malos = ['node-options=--require ./x.js', 'a=b\r\n  script-shell = ./x.cmd', '"script-shell"=./x', '"script-\\u0073hell"=./x', 'shell=x', 'git=./x', 'editor=x', 'init-module=./x.js', 'script-${NADA?}shell=x', 'userconfig=./otro', 'globalconfig=./otro', 'prefix=./otra', 'script-shell[]=x']
    expect(malos.filter((t) => nivel('.npmrc', t) !== 'sena')).toEqual([])
    expect(nivel('apps/paila/.npmrc', malos[0])).toBe('sena')
    const buenos = ['# script-shell=x\n; git=x\nsave-exact=true', 'git-tag-version=false', 'strict-allow-scripts=true', '//registry.npmjs.org/:_authToken=${TOKEN}', 'save-prefix=~', 'registry=https://x/?shell=1']
    expect(buenos.map((t) => [t, nivel('.npmrc', t)])).toEqual(buenos.map((t) => [t, 'cambio']))
  })

  it('un node, npm, npx, git o gh en la raíz es una seña; más adentro o con otra terminación, no', () => {
    for (const r of ['node.exe', 'npm.cmd', 'NPX.BAT', 'git.com', 'gh.exe']) expect([r, nivel(r, 'x'), nivel(r, null)]).toEqual([r, 'sena', 'sena'])
    for (const r of ['git.md', 'node.js', 'scripts/node.exe', 'digit.exe', 'gh']) expect([r, nivel(r, 'x')]).toEqual([r, null])
  })

  it('los comandos que npm corre solos se avisan, y anotados quedan resueltos aunque cambie el resto del archivo', () => {
    const pj = (scripts: object, x = {}) => JSON.stringify({ name: 'x', scripts, ...x })
    for (const s of [{ seguridad: 'a', preseguridad: 'b' }, { postinstall: 'b' }, { prepare: 'b' }, { pretest: 'b' }]) expect([s, nivel('package.json', pj(s))]).toEqual([s, 'cambio'])
    expect(nivel('apps/paila/package.json', '\uFEFF' + pj({ postbuild: 'x', build: 'y' }))).toBe('cambio')
    for (const s of [{ build: 'x', test: 'x' }, { preview: 'x', postales: 'x' }]) expect([s, nivel('package.json', pj(s))]).toEqual([s, null]) // un «preview» no corre antes de nada
    for (const t of ['{roto', '[]', '{"scripts":null}']) expect(nivel('package.json', t)).toBeNull()
    expect(nivel('package.json', null)).toBe('sin leer')
    const anotar = /preseguridad ([0-9a-f]{64})/.exec(clasificar('package.json', pj({ seguridad: 'a', preseguridad: 'b' })).porque)![1]
    const conocidas = [{ ruta: 'package.json', huellas: [anotar], que: 'x' }]
    expect(nivel('package.json', pj({ seguridad: 'otro', preseguridad: 'b' }, { version: '2' }), conocidas)).toBeNull()
    expect(nivel('package.json', pj({ seguridad: 'a', preseguridad: 'c' }), conocidas)).toBe('cambio')
  })
})
