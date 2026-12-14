// Unir dos ramas que tocaron docs/PENDIENTES.md (scripts/pendientes-unir.ts): las filas de los dos lados se juntan, los números
// se recalculan y un choque de verdad (la misma fila cambiada distinto) se deja como lo deja git. Al final, con un repositorio
// de git de verdad: el «merge driver» y `npm run pendientes -- --arreglar` en medio de un choque.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { leerPendientes } from '../scripts/pendientes'
import { arreglar, driverGit, juntarFilas, neutro, unirPendientes } from '../scripts/pendientes-unir'

const fila = (id: string, estado: string, que: string) => `| ${id} | ${estado} | ${estado === 'hecho' ? '—' : 'trabajo'} | 13/12 · Prueba | ${que} | ${estado === 'hecho' ? '`tests/x.test.ts`' : '—'} |`
const CAB = '| id | estado | tipo | de dónde viene | qué | prueba |\n|---|---|---|---|---|---|'
function lista(falta: string[], hecho: string[], hoy = '2 faltan · 0 a medias · 2 hechos · 0 reglas vigentes · 0 reemplazadas') {
  return ['# Pendientes', '', `**Hoy: ${hoy}.**`, '', `## 3. Trabajo que falta (${falta.length})`, '', 'Sin empezar.', '', CAB, ...falta, '',
    `## 6. Hecho, con su prueba (${hecho.length})`, '', CAB, ...hecho, ''].join('\n')
}
const A = fila('D1', 'falta', 'Proponer el número de pista desde internet.'), B = fila('D2', 'falta', 'Cortar un tema solo en el panel.')
const H1 = fila('D3', 'hecho', 'El aviso de temas nuevos para ordenar.'), H2 = fila('D4', 'hecho', 'Descartar lo que no aplicaste.')
const BASE = lista([A, B], [H1, H2])

describe('unir PENDIENTES: lo que se resuelve solo', () => {
  it('las dos ramas suman filas al final de la misma tabla: entran todas y los números se rehacen', () => {
    const nuestra = lista([A, B], [H1, H2, fila('D5', 'hecho', 'Una cosa hecha en la rama nuestra.')], '2 faltan · 0 a medias · 3 hechos · 0 reglas vigentes · 0 reemplazadas')
    const suya = lista([A, B, fila('D6', 'falta', 'Algo nuevo que anotó la otra rama.')], [H1, H2, fila('D7', 'hecho', 'Una cosa hecha en la otra rama.')], '3 faltan · 0 a medias · 3 hechos · 0 reglas vigentes · 0 reemplazadas')
    const r = unirPendientes(nuestra, BASE, suya)
    expect(r.resuelto).toBe(true)
    expect(leerPendientes(r.texto).map((p) => p.id)).toEqual(['D1', 'D2', 'D6', 'D3', 'D4', 'D5', 'D7'])
    expect(r.texto).toContain('**Hoy: 3 faltan · 0 a medias · 4 hechos · 0 reglas vigentes · 0 reemplazadas.**')
    expect(r.texto).toContain('## 3. Trabajo que falta (3)')
    expect(r.texto).toContain('## 6. Hecho, con su prueba (4)')
    expect(r.texto).not.toMatch(/^[<=>|]{7}/m)
  })
  it('una rama pasa una fila a «hecho» (la mueve de tabla) y la otra suma una hecha: se juntan', () => {
    const D1h = fila('D1', 'hecho', 'Proponer el número de pista desde internet.')
    const nuestra = lista([B], [H1, H2, D1h]), suya = lista([A, B], [H1, H2, fila('D8', 'hecho', 'Otra cosa hecha en la otra rama.')])
    const r = unirPendientes(nuestra, BASE, suya)
    expect(r.resuelto).toBe(true)
    expect(leerPendientes(r.texto).map((p) => `${p.id} ${p.estado}`)).toEqual(['D2 falta', 'D3 hecho', 'D4 hecho', 'D1 hecho', 'D8 hecho'])
    expect(r.texto).toContain('## 3. Trabajo que falta (1)')
  })
  it('la misma fila nueva en las dos ramas va una sola vez', () => {
    const nueva = fila('D9', 'falta', 'La misma anotación en las dos ramas.')
    const r = unirPendientes(lista([A, B, nueva], [H1, H2]), BASE, lista([A, B, nueva], [H1, H2]))
    expect(r.resuelto).toBe(true)
    expect(leerPendientes(r.texto).filter((p) => p.id === 'D9')).toHaveLength(1)
  })
  it('juntar filas: cambió de un solo lado gana ese lado; sacada de un lado y sin cambios del otro, sale', () => {
    const A2 = A.replace('internet', 'internet (MusicBrainz)')
    expect(juntarFilas([A2, B], [A, B], [A])).toEqual([A2])
    expect(juntarFilas([A, B], [A, B], [A2, B, '', ''])).toEqual([A2, B, '', ''])
    expect(juntarFilas(['## 4. Otra (0)'], [], [A])).toBeNull()
  })
  it('sin los números, dos listas que solo difieren en las cuentas son iguales', () => {
    const x = neutro(lista([A], [H1], '1 faltan · 0 a medias · 1 hechos · 0 reglas vigentes · 0 reemplazadas'))
    expect(x).toBe(neutro(lista([A], [H1]).replace('(1)', '(5)')))
    expect(x).toContain('## 3. Trabajo que falta (0)')
  })
})

describe('unir PENDIENTES: los choques de verdad no se tapan', () => {
  it('la misma fila cambiada distinto en las dos ramas: queda el choque como lo deja git', () => {
    const r = unirPendientes(lista([A.replace('internet', 'MusicBrainz'), B], [H1, H2]), BASE, lista([A.replace('internet', 'Discogs'), B], [H1, H2]))
    expect(r.resuelto).toBe(false)
    expect(r.texto).toMatch(/^<{7} nuestro/m)
    expect(r.texto).toContain('MusicBrainz')
    expect(r.texto).toContain('Discogs')
  })
  it('una rama la cambia y la otra la saca', () => {
    expect(unirPendientes(lista([A.replace('internet', 'Discogs'), B], [H1, H2]), BASE, lista([B], [H1, H2])).resuelto).toBe(false)
  })
  it('una rama la pasa a hecho y la otra la cambia donde estaba: quedaría dos veces', () => {
    const r = unirPendientes(lista([B], [H1, H2, fila('D1', 'hecho', 'Proponer el número.')]), BASE, lista([A.replace('internet', 'Discogs'), B], [H1, H2]))
    expect(r.resuelto).toBe(false)
  })
})

describe('unir PENDIENTES con git de verdad', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-pend-git-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  const git = (...a: string[]) => execFileSync('git', ['-c', 'user.name=Prueba', '-c', 'user.email=dj.ejemplo@correo.com', '-c', 'core.autocrlf=false', ...a], { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
  const escribir = (md: string) => { fs.mkdirSync(path.join(dir, 'docs'), { recursive: true }); fs.writeFileSync(path.join(dir, 'docs', 'PENDIENTES.md'), md) }
  const preparar = () => {
    git('init', '-q', '-b', 'main'); escribir(BASE); git('add', '.'); git('commit', '-q', '-m', 'base')
    git('checkout', '-q', '-b', 'otra'); escribir(lista([A, B, fila('D6', 'falta', 'Algo nuevo de la otra rama.')], [H1, H2], '3 faltan · 0 a medias · 2 hechos · 0 reglas vigentes · 0 reemplazadas')); git('commit', '-qam', 'otra')
    git('checkout', '-q', 'main'); escribir(lista([A, B, fila('D5', 'falta', 'Algo nuevo de main.')], [H1, H2], '3 faltan · 0 a medias · 2 hechos · 0 reglas vigentes · 0 reemplazadas')); git('commit', '-qam', 'nuestra')
  }

  it('sin el driver git choca; --arreglar lo resuelve con las tres versiones y lo deja con git add', () => {
    preparar()
    expect(() => git('merge', '-q', '--no-edit', 'otra')).toThrow()
    const log = vi.spyOn(console, 'log').mockImplementation(() => {})
    arreglar(dir)
    log.mockRestore()
    expect(git('diff', '--name-only', '--diff-filter=U').trim()).toBe('')
    const md = fs.readFileSync(path.join(dir, 'docs', 'PENDIENTES.md'), 'utf8')
    expect(leerPendientes(md).map((p) => p.id)).toEqual(['D1', 'D2', 'D5', 'D6', 'D3', 'D4'])
    expect(md).toContain('**Hoy: 4 faltan · 0 a medias · 2 hechos · 0 reglas vigentes · 0 reemplazadas.**')
  })

  it('el driver: git le pasa base, nuestra y suya en archivos y deja el resultado en la nuestra', () => {
    const f = (n: string, t: string) => { const x = path.join(dir, n); fs.writeFileSync(x, t); return x }
    const o = f('o.md', BASE), a = f('a.md', lista([A, B, fila('D5', 'falta', 'Algo nuevo de main.')], [H1, H2])), b = f('b.md', lista([A, B, fila('D6', 'falta', 'Algo nuevo de la otra.')], [H1, H2]))
    const err = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(driverGit(o, a, b)).toBe(0)
    fs.writeFileSync(b, lista([A.replace('internet', 'Discogs'), B], [H1, H2])); fs.writeFileSync(a, lista([A.replace('internet', 'MusicBrainz'), B], [H1, H2]))
    expect(driverGit(o, a, b)).toBe(1)
    err.mockRestore()
    expect(fs.readFileSync(a, 'utf8')).toMatch(/^<{7}/m)
  })
})
