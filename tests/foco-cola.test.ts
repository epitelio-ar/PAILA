// La cola con teclado: sacar o mover un tema no pierde el foco (apps/paila/ui/src/focoCola.ts, PlayerQueue.tsx).
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { botonDeLaCola } from '../apps/paila/ui/src/focoCola'

const fila = (n: string, apagados: string[] = []) => ({ querySelector: (s: string) => { const b = s.match(/"(.+)"/)![1]; return { de: `${n} ${b}`, disabled: apagados.includes(b) } } })
const de = (...a: Parameters<typeof botonDeLaCola>) => botonDeLaCola<{ de: string; disabled: boolean }>(...a)?.de
describe('el foco en la cola', () => {
  const filas = [fila('uno', ['subir']), fila('dos'), fila('tres', ['bajar'])]
  it('al sacar uno, la × del que quedó en ese lugar; si era el último, la del anterior', () => {
    expect([de(filas, 1, 'sacar'), de(filas, 3, 'sacar')]).toEqual(['dos sacar', 'tres sacar'])
    expect(de([], 0, 'sacar')).toBeUndefined()
  })
  it('al mover uno, sigue con él; en la punta, el botón que todavía sirve', () => {
    expect([de(filas, 1, 'subir'), de(filas, 0, 'subir'), de(filas, 2, 'bajar')]).toEqual(['dos subir', 'uno bajar', 'tres subir'])
  })
  it('los tres botones de la cola y la × de la lista lo usan', () => {
    const s = fs.readFileSync(path.join(__dirname, '../apps/paila/ui/src/PlayerQueue.tsx'), 'utf8')
    for (const x of ["y(i, 'sacar', () => onRemove(i))", "y(cola + i, 'sacar', () => onSkip(id))", "y(i - 1, 'subir'", "y(i + 1, 'bajar'"]) expect(s).toContain(x)
  })
})
