// Regla (26/12): un número a medio calcular nunca es 0. En una pantalla, un dato que puede no haber llegado (`x?.n`) no se rellena con
// `?? 0` adentro de un texto o de un número que se muestra: sin dato va «contando…» (o nada). Así nacieron «Suenan mal (0)» y «Te faltan (0)».
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = path.join(__dirname, '..')
const PANTALLAS = ['apps/paila/ui/src', 'apps/napia/ui/src']
const files = PANTALLAS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx')).map((f) => path.join(d, f).split(path.sep).join('/')))
/** `T.texto(… x?.n ?? 0 …)` o `n(x?.n ?? 0)`. Con el dato ya a mano (`x.n ?? 0`: un campo que falta cuando es cero) está bien. */
const SIN_DATO = /\b(?:T\w*\.\w+|n|num|bytes|tamano)\((?:[^()]|\([^()]*\))*\?\.[\w.!?]*\s*\?\?\s*0\b/

describe('estilo: sin dato no hay número', () => {
  it('ninguna pantalla muestra «0» en lugar de un dato que todavía no llegó', () => {
    const malos = files.flatMap((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').flatMap((l, i) => (SIN_DATO.test(l) ? [`${f}:${i + 1} ${l.trim().slice(0, 140)}`] : [])))
    expect(malos).toEqual([])
  })
  it('la regla agarra los que había y no los que están bien', () => {
    for (const mal of ['{T.malTitulo(r?.suenanMal.n ?? 0)}', '{T.semana(v?.hoyTotal.temas ?? 0, x)}', '{n(p.counts.todo?.n ?? 0)}', 'T.a(f(x), plan?.items.length ?? 0)']) expect(mal).toMatch(SIN_DATO)
    for (const bien of ['T.nuevos(rev.nuevos ?? 0)', 'const k = r?.n ?? 0', '{T.malTitulo(r && r.suenanMal.n)}', 'T.guardada(r.count, r.marked ?? 0)']) expect(bien).not.toMatch(SIN_DATO)
  })
})
