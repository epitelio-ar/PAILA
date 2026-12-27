// La columna de Arreglar, dibujada: «Ordenar todo» lleva el número de lo que PAILA armó sola y todavía no revisaste, como en la barra
// lateral de antes (sin él no se sabía que había algo esperando, revisión del 26/12).
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { EstadoColeccion, PendingChange, ScanStatus } from '@paila/shared/types'
import { cerrar, dibujar } from './pantalla-viva'

const cuenta = vi.hoisted(() => ({ estado: null as unknown }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => cuenta.estado }))
vi.mock('../apps/paila/ui/src/ChangesBar', () => ({ verCambios: () => {} }))
const { default: ColumnaArreglar } = await import('../apps/paila/ui/src/ColumnaArreglar')
afterEach(() => { cuenta.estado = null; cerrar() })

const cambio = (id: number, mas: Partial<PendingChange>) => ({ id, fileId: id, rel: `${id}.mp3`, field: 'title', huella: '', ...mas }) as unknown as PendingChange
const columna = (pending: PendingChange[], scan: ScanStatus | null = null) => dibujar(<ColumnaArreglar page="dups" stats={{} as never} scan={scan} pending={pending} onPage={() => {}} />)

describe('el número de «Ordenar todo»', () => {
  it('cuenta lo que PAILA propone sola; no lo que elegiste vos ni lo que falló', async () => {
    const t = await columna([cambio(1, { sola: true }), cambio(2, { sola: true }), cambio(3, {}), cambio(4, { sola: true, error: 'no se pudo' })])
    expect(t).toMatch(/Ordenar todo 2 /)
  })
  it('sin nada propuesto no hay número', async () => { expect(await columna([cambio(3, {})])).not.toMatch(/Ordenar todo \d/) })
})

describe('un número que todavía no se sabe', () => {
  const g = (n: number | null, mas = {}) => ({ n, filas: [], dejados: 0, ...mas })
  const estado = (repetidos: object, mas = {}) => ({ total: 40, escuchados: 0, hayVeredicto: false, escuchar: { de: 40, otros: [], faltan: 40, noSePudo: 0, filasFaltan: [], filasNoSePudo: [] }, grupos: { repetidos, internet: g(0), nombres: g(0), tapas: g(22), carpetas: g(0), sonido: g(0) }, ...mas }) as unknown as EstadoColeccion
  const analisis = (paused: boolean) => ({ job: 'analysis', running: true, paused, probed: 3, toProbe: 40 }) as ScanStatus
  it('no queda vacío: PAILA lo está mirando, o está en espera; y al saberse, el número (26/12)', async () => {
    cuenta.estado = estado(g(null, { espera: 'escuchando' }))
    expect(await columna([], analisis(false))).toMatch(/Duplicados mirando… /)
    expect(await columna([], analisis(true))).toMatch(/Duplicados en espera /)
    cuenta.estado = estado(g(null, { espera: 'calculando' }), { escuchados: 40 })
    expect(await columna([])).toMatch(/Duplicados mirando… .*Tapas 22 /)
    cuenta.estado = estado(g(4), { escuchados: 40 })
    expect(await columna([])).toMatch(/Duplicados 4 /)
  })
})
