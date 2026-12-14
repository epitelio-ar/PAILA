// No repetir una verificación que ya pasó (scripts/verificado.mjs): la clave (árbol de git + huellas de lo que está fuera de git),
// cuándo sirve lo guardado (mismo árbol, mismas huellas, sin vencer; una rápida no sirve para pedir completa), que lo que falla no
// se guarde y borre lo de ese árbol, y el caso de todos los días con git de verdad: la unión sin que main se mueva da el mismo árbol
// que la rama que ya se verificó, y el archivo es el mismo desde cualquier copia de trabajo.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import {
  VENCE, anotar, arbolDe, archivoVerificados, avisoYaPaso, buscarVerificado, claveDe, claveDelEnv, envClave, guardarVerificado, huellaLab, leerVerificados,
  type Huellas, type Verificado,
} from '../scripts/verificado.mjs'
// @ts-expect-error el script es .mjs sin tipos
import { entradaDe } from '../scripts/verificar.mjs'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-verificado-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

const H: Huellas = { laboratorio: 'lab1', recursos: 'rec1', node: 'v24.0.0', electron: '43.8.4' }
const AHORA = Date.parse('2026-12-13T15:00:00Z')
const hace = (min: number) => new Date(AHORA - min * 60_000).toISOString()
const e = (x: Partial<Verificado> = {}): Verificado => ({ arbol: 'aaa', modo: 'completa', huellas: H, fecha: hace(30), quien: 'claude/tema (agent-1)', foto: '1234abcd', tests: 2400, resumen: 'Tests rápidos: 2300 pasan', ms: 20 * 60_000, ...x })
const buscar = (xs: Verificado[], q: Partial<{ arbol: string; modo: 'completa' | 'rapida'; huellas: Huellas }> = {}) =>
  buscarVerificado(xs, { arbol: 'aaa', modo: 'completa', huellas: H, ahora: AHORA, ...q })

describe('verificado: cuándo sirve lo que ya pasó', () => {
  it('el mismo árbol con las mismas huellas sirve; otro árbol, no', () => {
    expect(buscar([e()])).toMatchObject({ arbol: 'aaa' })
    expect(buscar([e()], { arbol: 'bbb' })).toBeNull()
    expect(buscar([])).toBeNull()
  })

  it('si cambió el laboratorio, los programas de recursos, Node o Electron, no sirve', () => {
    for (const k of ['laboratorio', 'recursos', 'node', 'electron'] as const) expect(buscar([e()], { huellas: { ...H, [k]: 'otro' } })).toBeNull()
  })

  it('vence a los 3 días', () => {
    expect(buscar([e({ fecha: new Date(AHORA - VENCE + 60_000).toISOString() })])).not.toBeNull()
    expect(buscar([e({ fecha: new Date(AHORA - VENCE - 1).toISOString() })])).toBeNull()
    expect(VENCE).toBe(3 * 24 * 3600_000)
  })

  it('una completa sirve para pedir rápida; una rápida no sirve para pedir completa', () => {
    expect(buscar([e({ modo: 'completa' })], { modo: 'rapida' })).not.toBeNull()
    expect(buscar([e({ modo: 'rapida' })], { modo: 'completa' })).toBeNull()
    expect(buscar([e({ modo: 'rapida' })], { modo: 'rapida' })).not.toBeNull()
  })

  it('de varias que sirven, la más nueva', () => {
    expect(buscar([e({ fecha: hace(90), quien: 'vieja' }), e({ fecha: hace(10), quien: 'nueva' }), e({ fecha: hace(50), quien: 'medio' })])?.quien).toBe('nueva')
  })
})

describe('verificado: qué se guarda', () => {
  it('lo que pasa se suma (y reemplaza la anterior de la misma clave); lo que falla no se suma y borra lo de ese árbol', () => {
    const antes = [e({ fecha: hace(60) }), e({ arbol: 'bbb' })]
    const paso = anotar(antes, { bien: true, entrada: e({ fecha: hace(0), quien: 'otra vez' }), ahora: AHORA })
    expect(paso.filter((x) => x.arbol === 'aaa').map((x) => x.quien)).toEqual(['otra vez'])
    const fallo = anotar(paso, { bien: false, entrada: e({ fecha: hace(0) }), ahora: AHORA })
    expect(fallo.map((x) => x.arbol)).toEqual(['bbb'])
    expect(buscar(fallo)).toBeNull()
  })

  it('una rápida no pisa la completa del mismo árbol', () => {
    const xs = anotar([e()], { bien: true, entrada: e({ modo: 'rapida', fecha: hace(0) }), ahora: AHORA })
    expect(xs.map((x) => x.modo)).toEqual(['completa', 'rapida'])
  })

  it('las vencidas se tiran al guardar', () => {
    const xs = anotar([e({ arbol: 'vieja', fecha: new Date(AHORA - VENCE - 1).toISOString() })], { bien: true, entrada: e({ fecha: hace(0) }), ahora: AHORA })
    expect(xs.map((x) => x.arbol)).toEqual(['aaa'])
  })

  it('se guarda en un archivo y se lee; uno roto o que no existe es lista vacía', () => {
    const f = path.join(tmp, 'verificados.json')
    expect(leerVerificados(f)).toEqual([])
    guardarVerificado(f, { bien: true, entrada: e({ fecha: new Date().toISOString() }) })
    expect(leerVerificados(f)).toHaveLength(1)
    guardarVerificado(f, { bien: false, entrada: e() })
    expect(leerVerificados(f)).toEqual([])
    fs.writeFileSync(f, '{ roto')
    expect(leerVerificados(f)).toEqual([])
  })

  it('lo que arma verificar: cuántos tests, el resumen corto y el modo', () => {
    const pasos = [
      { nombre: 'Tipos', bien: true, ms: 30_000, resumen: '' },
      { nombre: 'Tests rápidos', bien: true, ms: 60_000, total: 2300, resumen: '2300 pasan' },
      { nombre: 'Tests pesados', bien: true, ms: 300_000, total: 100, resumen: '100 pasan' },
      { nombre: 'Laboratorio', bien: true, ms: 600_000, resumen: 'todo cumple lo esperado' },
    ]
    const x = entradaDe(pasos, { clave: { arbol: 'aaa', huellas: H }, rapido: false, ahora: new Date(AHORA), quien: 'yo', foto: 'f' })
    expect(x).toMatchObject({ arbol: 'aaa', modo: 'completa', tests: 2400, ms: 990_000, quien: 'yo', fecha: new Date(AHORA).toISOString() })
    expect(x.resumen).toBe('Tests rápidos: 2300 pasan · Tests pesados: 100 pasan · Laboratorio: todo cumple lo esperado')
    expect(entradaDe(pasos, { clave: { arbol: 'aaa', huellas: H }, rapido: true }).modo).toBe('rapida')
  })

  it('el aviso dice cuándo, quién y cómo forzarla', () => {
    const t = new Date(2026, 11, 13, 14, 32)
    const txt = avisoYaPaso(e({ fecha: t.toISOString() }), new Date(2026, 11, 13, 16, 0))
    expect(txt).toContain('Este mismo código ya pasó la verificación completa a las 14:32, rama claude/tema (agent-1)')
    expect(txt).toContain('--de-nuevo')
    expect(avisoYaPaso(e({ fecha: t.toISOString() }), new Date(2026, 11, 15, 9, 0))).toContain('el 13/12 a las 14:32')
  })

  it('la clave viaja a la verificación de adentro por el entorno', () => {
    const c = { arbol: 'aaa', huellas: H }
    expect(claveDelEnv(envClave(c))).toEqual(c)
    expect(envClave(null)).toEqual({})
    expect(claveDelEnv({})).toBeNull()
  })
})

describe('verificado: la huella del laboratorio', () => {
  it('cambia si se suma o se cambia un archivo; no la mueve _resultados', () => {
    const lab = path.join(tmp, 'lab')
    fs.mkdirSync(path.join(lab, '_resultados'), { recursive: true })
    fs.mkdirSync(path.join(lab, 'Carpeta'), { recursive: true })
    fs.writeFileSync(path.join(lab, 'Carpeta', 'tema.mp3'), 'uno')
    const h0 = huellaLab(lab)
    fs.writeFileSync(path.join(lab, '_resultados', 'ultima-completo.json'), '{}')
    expect(huellaLab(lab)).toBe(h0)
    fs.writeFileSync(path.join(lab, 'Carpeta', 'otro.flac'), 'dos')
    const h1 = huellaLab(lab)
    expect(h1).not.toBe(h0)
    fs.writeFileSync(path.join(lab, 'Carpeta', 'tema.mp3'), 'uno más largo')
    expect(huellaLab(lab)).not.toBe(h1)
    expect(huellaLab(path.join(tmp, 'no-existe'))).toBe('sin laboratorio')
  })
})

describe('verificado: con git de verdad', () => {
  const repo = path.join(tmp, 'repo')
  const git = (cwd: string, ...a: string[]) => execFileSync('git', ['-c', 'core.autocrlf=false', '-c', 'user.name=Prueba', '-c', 'user.email=dj.ejemplo@correo.com', ...a], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
  const poner = (rel: string, t: string) => { fs.mkdirSync(path.dirname(path.join(repo, rel)), { recursive: true }); fs.writeFileSync(path.join(repo, rel), t) }

  it('la unión de una rama sin que main se mueva da el mismo árbol que la rama: lo que el ayudante verificó sirve al unir', () => {
    fs.mkdirSync(repo, { recursive: true })
    git(repo, 'init', '-q', '-b', 'main')
    poner('a.txt', 'a'); poner('.gitignore', 'apps/paila/recursos/ffprobe/\n')
    git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'uno')
    git(repo, 'checkout', '-q', '-b', 'tema')
    poner('b.txt', 'b'); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'tema')
    const deLaRama = arbolDe(repo)
    git(repo, 'checkout', '-q', 'main')
    git(repo, 'merge', '-q', '--no-ff', '--no-edit', 'tema')
    expect(git(repo, 'rev-parse', 'HEAD')).not.toBe(git(repo, 'rev-parse', 'tema')) // otro commit…
    expect(arbolDe(repo)).toBe(deLaRama) // …mismo árbol

    // si main se movió antes de unir, el árbol de la unión es otro: se verifica
    git(repo, 'reset', '-q', '--hard', 'HEAD~1')
    poner('c.txt', 'c'); git(repo, 'add', '.'); git(repo, 'commit', '-q', '-m', 'otra cosa en main')
    git(repo, 'merge', '-q', '--no-ff', '--no-edit', 'tema')
    expect(arbolDe(repo)).not.toBe(deLaRama)
  })

  it('el archivo es el mismo desde cualquier copia de trabajo, y la clave también', () => {
    const otra = path.join(tmp, 'otra-copia')
    git(repo, 'worktree', 'add', '-q', '--detach', otra, 'HEAD')
    // con la ruta larga de cada carpeta: en GitHub Actions la carpeta temporal llega corta (RUNNER~1) por un lado y larga por el otro
    const largo = (f: string) => path.join(fs.realpathSync.native(path.dirname(f)), path.basename(f)).toLowerCase()
    expect(largo(archivoVerificados(otra))).toBe(largo(archivoVerificados(repo)))
    expect(path.basename(archivoVerificados(repo))).toBe('paila-verificados.json')
    const lab = path.join(tmp, 'lab')
    expect(claveDe(otra, { lab })).toEqual(claveDe(repo, { lab }))
    // un programa de recursos (fuera de git) que cambia, cambia la clave aunque el árbol sea el mismo
    const antes = claveDe(repo, { lab })!
    poner('apps/paila/recursos/ffprobe/ffprobe.exe', 'binario')
    const despues = claveDe(repo, { lab })!
    expect(despues.arbol).toBe(antes.arbol)
    expect(despues.huellas.recursos).not.toBe(antes.huellas.recursos)
    git(repo, 'worktree', 'remove', '--force', otra)
  })

  it('sin git no hay clave (y no se guarda nada)', () => {
    const suelta = path.join(tmp, 'suelta')
    fs.mkdirSync(suelta, { recursive: true })
    expect(claveDe(suelta)).toBeNull()
  })
})
