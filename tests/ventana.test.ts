// La ventana principal se muestra al dibujarse la pantalla, o igual a los pocos segundos si ese aviso no llega (core/ventana.ts;
// revisión de código del 13/12, m6: antes PAILA quedaba abierta sin ventana).
import { EventEmitter } from 'node:events'
import { describe, expect, it } from 'vitest'
import { mostrarCuandoEste } from '@paila/core/ventana'

const ventana = (cerrada = false) => Object.assign(new EventEmitter(), { isDestroyed: () => cerrada })
const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms))

describe('mostrar la ventana', () => {
  it('con el aviso, una sola vez (el reloj ya no la vuelve a mostrar)', async () => {
    const w = ventana(); let n = 0
    mostrarCuandoEste(w, () => n++, 30)
    w.emit('ready-to-show')
    await espera(60)
    expect(n).toBe(1)
  })
  it('sin el aviso, igual a los pocos segundos', async () => {
    const w = ventana(); let n = 0
    mostrarCuandoEste(w, () => n++, 20)
    await espera(50)
    expect(n).toBe(1)
    w.emit('ready-to-show')
    expect(n).toBe(1)
  })
  it('si la ventana ya se cerró, no hace nada', async () => {
    const w = ventana(true); let n = 0
    mostrarCuandoEste(w, () => n++, 10)
    await espera(30)
    expect(n).toBe(0)
  })
})
