// La lista de tests pesados (tests/pesados.ts) está al día: un test que arma audio con ffmpeg y no está anotado se colaría en
// `npm run test:rapido`, que tiene que seguir siendo de menos de un minuto y sin turno.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { PESADOS, POR_TIEMPO } from './pesados'

const RAIZ = path.resolve(__dirname, '..')
const leer = (rel: string) => fs.readFileSync(path.join(RAIZ, rel), 'utf8')
const todos = fs.readdirSync(__dirname).filter((f) => /\.test\.tsx?$/.test(f)).map((f) => `tests/${f}`).sort()

/** Las ayudas de tests/ que importa un archivo (`./engine-base`, `./fixtures/napia-lista`), y las de esas ayudas. */
function ayudas(rel: string, vistas = new Set<string>()): Set<string> {
  for (const m of leer(rel).matchAll(/from '(\.\/[^']+)'/g)) {
    const base = path.posix.join(path.posix.dirname(rel), m[1]), otra = [`${base}.ts`, `${base}.tsx`].find((f) => fs.existsSync(path.join(RAIZ, f)))
    if (!otra || vistas.has(otra)) continue
    vistas.add(otra)
    ayudas(otra, vistas)
  }
  return vistas
}
/** ¿Trae el ffmpeg de verdad, él o una de sus ayudas? (Los que le pasan un nombre de mentira a quien lo pide no cuentan.) */
export const usaFfmpeg = (rel: string) => [rel, ...ayudas(rel)].some((f) => /['"]ffmpeg-static['"]/.test(leer(f)))

describe('tests rápidos y pesados', () => {
  it('todo test que usa ffmpeg está en la lista de pesados', () => {
    // Si este test te frenó: sumá tu archivo a PESADOS en tests/pesados.ts (va a correr en `npm test` y en `npm run verificar`,
    // pero no en `npm run test:rapido`).
    expect(todos.filter((f) => usaFfmpeg(f) && !PESADOS.includes(f))).toEqual([])
  })
  it('la lista no nombra archivos que ya no están, ni repite, y está ordenada', () => {
    expect(PESADOS.filter((f) => !todos.includes(f))).toEqual([])
    expect(PESADOS).toEqual([...new Set(PESADOS)].sort())
  })
  it('los que están por lo que tardan (sin ffmpeg) están dichos aparte, y no sobra ninguno', () => {
    // un archivo sin ffmpeg solo es pesado si se midió que tarda: va en POR_TIEMPO con sus segundos; uno con ffmpeg no va ahí
    expect(PESADOS.filter((f) => !usaFfmpeg(f)).sort()).toEqual(Object.keys(POR_TIEMPO).sort())
  })
  it('`npm run test:rapido` y `npm run verificar` usan la lista', () => {
    const pkg = JSON.parse(leer('package.json')) as { scripts: Record<string, string> }
    expect(pkg.scripts['test:rapido']).toBe('vitest run --project rapidos')
    expect(pkg.scripts.test).toBe('vitest run')
    expect(leer('vitest.config.ts')).toMatch(/PESADOS/)
    expect(leer('scripts/verificar.mjs')).toMatch(/tests\('rapidos'\)[\s\S]*tests\('pesados'\)/)
  })
})
