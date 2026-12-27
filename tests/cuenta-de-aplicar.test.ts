// La cuenta de un Aplicar, sola (core/lista-vista.ts, `Cuenta`): cada renglón pedido termina en un resultado con nombre, la suma es
// lo pedido, y lo que nadie explicó queda a la vista en `sinExplicar` (no se pierde ni se mete en otro nombre). Por los caminos de
// verdad, con archivos: tests/barra-cuenta-caminos.test.ts.
import { describe, expect, it } from 'vitest'
import { Cuenta } from '@paila/core/lista-vista'
import { RESULTADOS_DE_APLICAR, type CuentaDeAplicar } from '@paila/shared/types/tags'

const suma = (c: CuentaDeAplicar) => RESULTADOS_DE_APLICAR.reduce((n, r) => n + c[r], 0)
const fila = (id: number, fileId = id * 10) => ({ id, fileId })

describe('la cuenta de un Aplicar', () => {
  it('cada renglón cae en un solo nombre, y la suma es lo pedido', () => {
    const c = new Cuenta()
    c.pedir([1, 2, 3, 4, 5, 6, 7, 8].map((id) => fila(id)))
    c.cambiaronAntes(2)
    c.enviar([1, 2, 3])            // 1 se aplicó; 2 y 3 siguen en la lista
    c.fallaronTemas([20])          // el tema de 2 falló; el de 3 no: nadie explica por qué sigue
    c.marcar('yaNoVan', [4])
    c.marcar('destildados', [5])
    c.fueronALaPapelera([60])      // el tema de 6 fue a la papelera: su renglón se fue con él
    c.marcar('yaEstaban', [7])
    c.marcar('cambiaron', [8])
    const r = c.cerrar([2, 3, 4, 5, 8].map((id) => ({ id })), false)
    expect(r).toEqual({ pedidos: 10, aplicados: 1, fallaron: 1, yaNoVan: 1, cambiaron: 3, destildados: 1, sinTocar: 0, conSuTema: 1, yaEstaban: 1, sobraron: 0, sinExplicar: 1 })
    expect(suma(r)).toBe(r.pedidos)
  })
  it('lo que sigue en la lista sin motivo es «sin tocar» solo si se canceló; si no, queda sin explicar', () => {
    const con = (cancelado: boolean) => { const c = new Cuenta(); c.pedir([fila(1), fila(2)]); c.enviar([1]); return c.cerrar([{ id: 2 }], cancelado) }
    expect(con(true)).toMatchObject({ aplicados: 1, sinTocar: 1, sinExplicar: 0 })
    expect(con(false)).toMatchObject({ aplicados: 1, sinTocar: 0, sinExplicar: 1 })
  })
  it('lo que ya no está en la lista y nadie mandó a ningún paso no se da por aplicado', () => {
    const c = new Cuenta()
    c.pedir([fila(1)])
    expect(c.cerrar([], false)).toMatchObject({ pedidos: 1, aplicados: 0, sinExplicar: 1 })
  })
  it('un resultado dicho con nombre gana, y no se cuenta dos veces aunque además falle su tema o se haya mandado', () => {
    const c = new Cuenta()
    c.pedir([fila(1), fila(2)])
    c.enviar([1, 2]); c.fallaronTemas([10]); c.marcar('yaNoVan', [1]); c.marcar('fallaron', [2])
    const r = c.cerrar([{ id: 1 }, { id: 2 }], false)
    expect(r).toMatchObject({ pedidos: 2, yaNoVan: 1, fallaron: 1, aplicados: 0, sinExplicar: 0 })
    expect(suma(r)).toBe(2)
  })
  it('marcar algo que no se pidió no suma nada', () => {
    const c = new Cuenta()
    c.pedir([fila(1)]); c.enviar([1]); c.marcar('fallaron', [99])
    expect(c.cerrar([], false)).toMatchObject({ pedidos: 1, aplicados: 1, fallaron: 0 })
  })
})
