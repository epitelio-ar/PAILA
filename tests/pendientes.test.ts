// La lista viva de pendientes (docs/PENDIENTES.md, `npm run pendientes`): cada decisión contestada de docs/DECISIONES.md tiene su
// renglón, lo hecho tiene su prueba y los archivos que se citan existen. Es lo que evita que una decisión se pierda hasta que
// esté construida (pasó con «varios géneros por tema»). Las dos listas no van al repositorio público: ahí esto se saltea.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { abierto, controlar, cuentas, decisionDe, decisiones, leerPendientes, pantalla, pruebas, recalcular } from '../scripts/pendientes'

const raiz = path.join(__dirname, '..')
const fd = path.join(raiz, 'docs', 'DECISIONES.md'), fp = path.join(raiz, 'docs', 'PENDIENTES.md')

const DEC = `# Decisiones
## Índice
- Esto es el índice, no una decisión.
## Pendientes
- Algo que el autor todavía no contestó.
## 13/11 · Varios géneros por tema (contestada por el autor)
- **Sí**, más de un género por tema. [D1]
- En la lista se usa solo el principal. [D2]
## 31/10 · Separar en 4 partes (pendientes, sin apuro)
- ¿"Resto" está bien?
## 09/12 · Auditoría de uso (sin contestar)
- ¿Cuál vale?
### Respuestas del autor a la auditoría de uso (09/12)
Un párrafo que no es un renglón.
- Un solo criterio, el de la pantalla. [D3]
  - Un detalle de adentro, que no cuenta aparte.
`
const fila = (id: string, estado: string, tipo: string, que: string, prueba = '—') => `| ${id} | ${estado} | ${tipo} | 13/11 · Decisión | ${que} | ${prueba} |`
const PEN = ['| id | estado | tipo | de dónde viene | qué | prueba |', '|---|---|---|---|---|---|',
  fila('D1', 'hecho', '—', 'Más de un género por tema.', '`d2084852` `tests/generos.test.ts`'),
  fila('D2', 'falta', 'trabajo', 'En la lista se usa solo el principal.'),
  fila('D3', 'regla', '—', 'Un solo criterio, el de la pantalla.')].join('\n')

describe('pendientes: leer las dos listas', () => {
  it('las decisiones contestadas son los renglones de primer nivel de las secciones contestadas', () => {
    const ds = decisiones(DEC)
    expect(ds.map((d) => d.id)).toEqual(['D1', 'D2', 'D3'])
    expect(ds[2].seccion).toMatch(/^Respuestas del autor/)
    expect(ds[0].texto).toBe('**Sí**, más de un género por tema.')
  })
  it('las filas de la tabla, con una barra adentro del texto', () => {
    const ps = leerPendientes(`${PEN}\n${fila('V4', 'a medias', 'error chico', 'Dice «A \\| B» y tiene que decir otra cosa.')}`)
    expect(ps.map((p) => p.id)).toEqual(['D1', 'D2', 'D3', 'V4'])
    expect(ps[3].que).toBe('Dice «A | B» y tiene que decir otra cosa.')
    expect(ps.filter(abierto).map((p) => p.id)).toEqual(['D2', 'V4'])
    expect(pruebas(ps[0])).toEqual({ commits: ['d2084852'], archivos: ['tests/generos.test.ts'] })
  })
  it('una parte de una decisión cuenta para la decisión', () => {
    expect(decisionDe('D139d')).toBe('D139')
    expect(decisionDe('D7')).toBe('D7')
    expect(decisionDe('V12')).toBeNull()
  })
})

describe('pendientes: lo que no deja pasar', () => {
  it('con todo en orden no dice nada', () => { expect(controlar(DEC, PEN)).toEqual([]) })
  it('una decisión contestada sin su renglón (lo que pasó con «varios géneros por tema»)', () => {
    const mal = controlar(DEC, PEN.split('\n').filter((l) => !l.startsWith('| D2 ')).join('\n'))
    expect(mal).toHaveLength(1)
    expect(mal[0]).toMatch(/^D2 .*no tiene su fila en PENDIENTES\.md/)
  })
  it('alcanza con una parte: D2a cubre a D2', () => { expect(controlar(DEC, PEN.replace('| D2 |', '| D2a |'))).toEqual([]) })
  it('una decisión contestada nueva, todavía sin número: dice cuál ponerle', () => {
    const mal = controlar(DEC.replace('- **Sí**, más', '- Los géneros se ven en la ficha.\n- **Sí**, más'), PEN)
    expect(mal).toHaveLength(1)
    expect(mal[0]).toMatch(/sin identificador: ponele \[D4\]/)
  })
  it('el mismo número en dos decisiones', () => { expect(controlar(DEC.replace('[D2]', '[D1]'), PEN).join('\n')).toMatch(/el identificador D1 ya está en la línea/) })
  it('«hecho» sin prueba, o con un archivo que no existe', () => {
    expect(controlar(DEC, PEN.replace('`d2084852` `tests/generos.test.ts`', 'lo vi andar')).join('\n')).toMatch(/D1 dice «hecho» sin prueba/)
    expect(controlar(DEC, PEN, (a) => a !== 'tests/generos.test.ts').join('\n')).toMatch(/D1 cita un archivo que no está: tests\/generos\.test\.ts/)
  })
  it('un estado inventado, lo abierto sin tipo, una fila repetida y una decisión que no existe', () => {
    const mal = controlar(DEC, [PEN.replace('| D2 | falta | trabajo |', '| D2 | casi | — |'), fila('D3', 'regla', '—', 'Un solo criterio, otra vez.'), fila('D9', 'falta', 'algo', 'Una decisión que no está en la otra lista.')].join('\n')).join('\n')
    expect(mal).toMatch(/D2 tiene un estado que no existe \(«casi»\)/)
    expect(mal).toMatch(/D3 está repetido/)
    expect(mal).toMatch(/D9 nombra una decisión que no está en DECISIONES\.md/)
    expect(mal).toMatch(/D9 está abierto y no dice de qué tipo es/)
  })
})

describe('pendientes: los números de arriba (npm run pendientes -- --arreglar)', () => {
  const LISTA = ['# Pendientes', '', '**Hoy: 9 faltan · 9 a medias · 9 hechos · 9 reglas vigentes · 9 reemplazadas.**', 'Para verlo: `npm run pendientes`.', '',
    '## Cómo se lee', '', '- **id:** de dónde salió.', '', '## 1. Errores chicos (7)', '', 'Se arreglan sin preguntar.', '', PEN.split('\n').slice(0, 2).join('\n'),
    fila('V4', 'a medias', 'error chico', 'Un error chico y claro que se ve.'), '', '## 2. Hecho (0)', '', PEN, ''].join('\n')
  it('cuenta las filas de cada sección y los estados de todas, igual que la lista', () => {
    const r = recalcular(LISTA)
    expect(r).toContain('## 1. Errores chicos (1)')
    expect(r).toContain('## 2. Hecho (3)')
    expect(r).toContain('**Hoy: 1 faltan · 1 a medias · 1 hechos · 1 reglas vigentes · 0 reemplazadas.**')
    expect(cuentas(leerPendientes(r))).toBe('1 faltan · 1 a medias · 1 hechos · 1 reglas vigentes · 0 reemplazadas')
  })
  it('no toca nada más: con los números al día da lo mismo, letra por letra', () => {
    const r = recalcular(LISTA)
    expect(recalcular(r)).toBe(r)
    expect(r.split('\n').filter((l, i) => l !== LISTA.split('\n')[i])).toHaveLength(3)
  })
  it('una sección sin número no se numera y las filas de un renglón con barras adentro cuentan una vez', () => {
    const r = recalcular(LISTA.replace('## 2. Hecho (0)', '## 2. Hecho').replace('Un error chico y claro', 'Dice «A \\| B», un error'))
    expect(r).toContain('## 2. Hecho\n')
    expect(r).toContain('## 1. Errores chicos (1)')
  })
})

describe('pendientes: la pantalla', () => {
  const ps = leerPendientes([PEN, fila('V4', 'a medias', 'error chico', 'Un error chico y claro que se ve.'), fila('G1', 'falta', 'gusto', '¿«Resto» o «Otros»?, lo dice el autor.'), fila('E1', 'falta', 'el autor', 'Probar el paso 4 en Rekordbox.')].join('\n')).filter(abierto)
  it('primero los errores chicos, después el trabajo, lo de gusto y lo del autor', () => {
    const t = pantalla(ps).join('\n')
    const orden = ['Errores chicos y claros (1)', 'Trabajo que falta (1)', 'De gusto: espera al autor (1)', 'Del autor: lo prueba o lo hace él (1)'].map((x) => t.indexOf(x))
    expect(orden.every((x) => x >= 0)).toBe(true)
    expect([...orden].sort((a, b) => a - b)).toEqual(orden)
    expect(t).toMatch(/V4 +13\/11 +Un error chico/)
  })
  it('entra en una pantalla: corta y dice cuánto queda', () => {
    const l = pantalla(ps, { alto: 5, ancho: 40 })
    expect(l).toHaveLength(5)
    expect(l[4]).toMatch(/y \d+ renglones más: npm run pendientes -- --todo/)
    expect(Math.max(...l.slice(0, 4).map((x) => x.length))).toBeLessThanOrEqual(40)
  })
})

describe.skipIf(!fs.existsSync(fd) || !fs.existsSync(fp))('pendientes: las listas de verdad', () => {
  const dec = () => fs.readFileSync(fd, 'utf8'), pen = () => fs.readFileSync(fp, 'utf8')
  it('cada decisión contestada tiene su renglón, lo hecho su prueba y lo citado existe', () => {
    expect(controlar(dec(), pen(), (a) => fs.existsSync(path.join(raiz, a)))).toEqual([])
  })
  it('las decisiones contestadas están numeradas de corrido', () => {
    const ids = decisiones(dec()).map((d) => Number(d.id?.slice(1)))
    expect(ids.length).toBeGreaterThan(180)
    expect([...ids].sort((a, b) => a - b)).toEqual(ids.map((_, i) => i + 1))
  })
  it('el resumen de arriba y el «(n)» de cada sección dicen las mismas cuentas que las tablas (si no: npm run pendientes -- --arreglar)', () => {
    expect(pen()).toContain(`**Hoy: ${cuentas(leerPendientes(pen()))}.**`)
    expect(recalcular(pen())).toBe(pen())
  })
})
