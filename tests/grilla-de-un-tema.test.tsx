// «Calcular la de este tema» (apps/paila/ui/src/grilla.tsx): al terminar el pedido el botón vuelve, también si no había nada para
// calcular (quedaba en «Calculando…» para siempre); y un tema de menos de 20 segundos dice por qué no se calcula.
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../apps/paila/ui/src/jobs', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useJob: () => undefined }))
import { CalcularEste, GrillaEstado } from '../apps/paila/ui/src/grilla'

let terminar: () => void
beforeEach(() => {
  cerrar()
  ;(globalThis as { window?: unknown }).window = { paila: { gridRun: () => new Promise<void>((r) => { terminar = r }) } }
})
describe('la grilla de un tema', () => {
  it('mientras calcula lo dice; cuando el pedido termina, el botón vuelve', async () => {
    const que = <CalcularEste id={1} />
    expect(await dibujar(que)).toContain('Calcular la de este tema')
    void boton(/Calcular la de este/)!.apretar()
    expect(await dibujar(que)).toContain('Calculando…')
    terminar(); await respirar()
    expect(await dibujar(que)).toContain('Calcular la de este tema')
  })
  it('un tema muy corto: dice por qué, sin botón', async () => {
    const html = await dibujar(<GrillaEstado id={1} vista={{ grilla: null, cues: [], corto: true }} total={15} ancho={900} />)
    expect(html).toContain('es muy corto para calcularle la grilla')
    expect(html).not.toContain('Calcular')
  })
})
