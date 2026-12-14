// `npm run unir` (scripts/unir.ts): une ramas en orden, resuelve solo los choques de docs/PENDIENTES.md, frena en el primer
// choque de verdad sin dejar nada a medias, y main se avanza solo hacia adelante y solo si la carpeta que la tiene está limpia.
// Con un repositorio de git de verdad (sin la verificación, que es la prueba grande).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { leerPendientes } from '../scripts/pendientes'
import { avanzar, firma, leerArgs, nombreRama, numerosAlDia, unirRama } from '../scripts/unir'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-unir-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const git = (...a: string[]) => execFileSync('git', ['-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
const yo = { nombre: 'Prueba', mail: 'dj.ejemplo@correo.com' }
const firmado = (...a: string[]) => git('-c', `user.name=${yo.nombre}`, '-c', `user.email=${yo.mail}`, ...a)
const poner = (rel: string, texto: string) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, texto) }
const fila = (id: string) => `| ${id} | falta | trabajo | 13/12 · Prueba | Algo que falta hacer, ${id}. | — |`
const lista = (ids: string[]) => ['# Pendientes', '', `**Hoy: ${ids.length} faltan · 0 a medias · 0 hechos · 0 reglas vigentes · 0 reemplazadas.**`, '',
  `## 3. Trabajo que falta (${ids.length})`, '', '| id | estado | tipo | de dónde viene | qué | prueba |', '|---|---|---|---|---|---|', ...ids.map(fila), ''].join('\n')
function rama(nombre: string, cambios: Record<string, string>) {
  git('checkout', '-q', '-b', nombre, 'main')
  for (const [f, t] of Object.entries(cambios)) poner(f, t)
  git('add', '.'); firmado('commit', '-q', '-m', nombre)
  git('checkout', '-q', 'main')
}

describe('unir: los argumentos, la firma y el nombre', () => {
  it('ramas en orden; --base y --autor llevan valor', () => {
    expect(leerArgs(['a', '--rapido', 'b', '--base', 'otra', '--autor', 'Ana <rosa@correo.com>', 'c'])).toEqual({ ramas: ['a', 'b', 'c'], base: 'otra', rapido: true, verificar: true, avanzar: false, autor: 'Ana <rosa@correo.com>', sinEsperar: false, deNuevo: false })
    expect(leerArgs(['a', '--sin-verificar', '--avanzar'])).toMatchObject({ base: 'main', verificar: false, avanzar: true })
  })
  it('rama unir/fecha-hora, con -2 si ya existe', () => {
    const t = new Date(2026, 11, 13, 9, 5)
    expect(nombreRama(() => false, t)).toBe('unir/2026-12-13-0905')
    expect(nombreRama((r) => r === 'unir/2026-12-13-0905', t)).toBe('unir/2026-12-13-0905-2')
  })
})

describe('unir con git de verdad', () => {
  git('init', '-q', '-b', 'main'); git('config', 'core.autocrlf', 'false')
  poner('docs/PENDIENTES.md', lista(['D1', 'D2'])); poner('src/a.txt', 'uno\n')
  git('add', '.'); firmado('commit', '-q', '-m', 'base')
  rama('r1', { 'docs/PENDIENTES.md': lista(['D1', 'D2', 'D3']), 'src/b.txt': 'de r1\n' })
  rama('r2', { 'docs/PENDIENTES.md': lista(['D1', 'D2', 'D4']), 'src/c.txt': 'de r2\n' })
  rama('r3', { 'src/a.txt': 'cambiado en r3\n' })
  rama('r4', { 'src/a.txt': 'cambiado distinto en r4\n' })
  const g = (...a: string[]) => git(...a)

  it('la firma: la pedida, o la del último commit de la base si git no tiene una', () => {
    expect(firma(g, 'main', 'Ana <rosa@correo.com>')).toEqual({ nombre: 'Ana', mail: 'rosa@correo.com' })
    const f = firma(g, 'main', null)
    expect(f.mail).toMatch(/@/)
  })

  it('une en orden y los choques de PENDIENTES se resuelven solos, con los números al día', () => {
    git('checkout', '-q', '--detach', 'main')
    expect(unirRama(g, dir, 'r1', yo)).toMatchObject({ como: 'unida', commits: 1 })
    expect(unirRama(g, dir, 'r2', yo)).toMatchObject({ como: 'unida (PENDIENTES arreglado)', commits: 1 })
    expect(unirRama(g, dir, 'r1', yo)).toMatchObject({ como: 'ya estaba', commits: 0 })
    const md = fs.readFileSync(path.join(dir, 'docs', 'PENDIENTES.md'), 'utf8')
    expect(leerPendientes(md).map((p) => p.id)).toEqual(['D1', 'D2', 'D3', 'D4'])
    expect(md).toContain('## 3. Trabajo que falta (4)')
    expect(fs.existsSync(path.join(dir, 'src', 'b.txt')) && fs.existsSync(path.join(dir, 'src', 'c.txt'))).toBe(true)
    expect(git('status', '--porcelain')).toBe('')
  })

  it('si una rama sumó filas sin rehacer los números y unió sin choque, se rehacen en un commit aparte', () => {
    expect(numerosAlDia(g, dir, yo)).toBe(false)
    const aca = git('rev-parse', 'HEAD')
    rama('r5', { 'docs/PENDIENTES.md': lista(['D1', 'D2']).replace(fila('D1'), `${fila('D0')}\n${fila('D1')}`) })
    git('checkout', '-q', '--detach', aca)
    expect(unirRama(g, dir, 'r5', yo)).toMatchObject({ como: 'unida' })
    expect(numerosAlDia(g, dir, yo)).toBe(true)
    const md = fs.readFileSync(path.join(dir, 'docs', 'PENDIENTES.md'), 'utf8')
    expect(md).toContain('## 3. Trabajo que falta (5)')
    expect(md).toContain('**Hoy: 5 faltan')
    expect(git('status', '--porcelain')).toBe('')
  })

  it('un choque de verdad frena: dice en qué archivo y no deja la unión a medias', () => {
    expect(unirRama(g, dir, 'r3', yo)).toMatchObject({ como: 'unida' })
    const antes = git('rev-parse', 'HEAD')
    expect(unirRama(g, dir, 'r4', yo)).toMatchObject({ como: 'choque', archivos: ['src/a.txt'] })
    expect(git('rev-parse', 'HEAD')).toBe(antes)
    expect(git('status', '--porcelain')).toBe('')
  })

  it('avanzar main: solo hacia adelante, solo si nadie la movió y solo con su carpeta limpia', () => {
    const unido = git('rev-parse', 'HEAD'), desde = git('rev-parse', 'main')
    git('checkout', '-q', 'main') // main abierta en la carpeta
    poner('src/a.txt', 'cambio sin commitear\n')
    expect(avanzar(g, 'main', desde, unido)).toMatch(/con cambios sin commitear: no la toco/)
    expect(git('rev-parse', 'main')).toBe(desde)
    git('checkout', '--', 'src/a.txt')
    expect(avanzar(g, 'main', 'f'.repeat(40), unido)).toMatch(/se movió/)
    expect(avanzar(g, 'main', desde, unido)).toMatch(/avanzó hasta/)
    expect(git('rev-parse', 'main')).toBe(unido)
    expect(fs.readFileSync(path.join(dir, 'src', 'a.txt'), 'utf8')).toBe('cambiado en r3\n')
  })
})
