// Cancelar un Aplicar con «Borrar definitivo» tildado (E192): el núcleo no borra nada y devuelve `sinBorrar`, cuántas cosas llegaron
// a la papelera y siguen ahí (core/aplicar-borrar.ts); la barra de arriba lo tiene que decir, porque la persona tildó «borrar» y, si
// nadie le avisa, cree que se borró. Se dibuja la barra y se aprieta (tests/barra-apretar.tsx). El caso con archivos de verdad está
// en tests/barra-con-archivos.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import type { ApplyResult } from '@paila/shared/types'
import { fila, montar } from './barra-apretar'
import { T } from '../apps/paila/ui/src/Aplicar.textos'

afterEach(() => ponerIdioma('es'))

const LISTA = [fila(-1, 'papelera'), fila(-2, 'papelera'), fila(10, 'title')]
/** Aprieta Aplicar con la casilla tildada y la app contesta eso. */
async function aplicar(contesta: Partial<ApplyResult>) {
  const b = montar({ pending: LISTA, sinPropone: true, contesta: () => ({ batchId: 1, applied: 2, failed: [], ...contesta }) })
  expect(await b.tildarBorrar()).toBe(true)
  await b.aplicar()
  expect(b.aplico()).toEqual([{ ids: [-1, -2, 10], opts: { borrar: true } }])
  return b
}

describe('cancelar un Aplicar con «Borrar definitivo» tildado: la barra dice que no se borró nada', () => {
  it('con un archivo en la papelera: «Cancelaste: el archivo que fue a la papelera no se borró, sigue ahí.»', async () => {
    const b = await aplicar({ applied: 1, sinBorrar: 1 })
    expect(b.ventana()).toContain('Cancelaste: el archivo que fue a la papelera no se borró, sigue ahí.')
  })

  it('con varios, con su cuenta', async () => {
    const b = await aplicar({ sinBorrar: 2 })
    expect(b.ventana()).toContain('Cancelaste: los 2 archivos que fueron a la papelera no se borraron, siguen ahí.')
  })

  it('en inglés, uno y varios', async () => {
    ponerIdioma('en')
    expect((await aplicar({ applied: 1, sinBorrar: 1 })).ventana()).toContain("You canceled: the file that went to the trash wasn't deleted, it's still there.")
    expect((await aplicar({ sinBorrar: 2 })).ventana()).toContain("You canceled: the 2 files that went to the trash weren't deleted, they're still there.")
  })

  it('si además algo falló, lo dice en el mismo comprobante', async () => {
    const b = await aplicar({ sinBorrar: 2, failed: [{ fileId: 10, rel: 'A/10.mp3', error: 'El archivo ya no está' }] })
    expect(b.ventana()).toContain('Cancelaste: 2 de 3')
    expect(b.ventana()).toContain('1 no se pudo: El archivo ya no está. 10.mp3.')
    expect(b.ventana()).toContain('Cancelaste: los 2 archivos que fueron a la papelera no se borraron, siguen ahí.')
  })

  it('si se borró (no se canceló) dice lo borrado y nada de cancelar; y sin la casilla, o cancelando sin nada en la papelera, no dice nada', async () => {
    const borro = await aplicar({ borrado: { deleted: 2, bytes: 2048 } })
    expect(borro.ventana()).toMatch(/Se borraron para siempre 2 archivos/)
    expect(borro.ventana()).not.toMatch(/Cancelaste/)
    for (const nada of [{}, { sinBorrar: 0 }]) expect((await aplicar(nada)).ventana()).not.toMatch(/Cancelaste|para siempre/)
  })

  it('la nota que se lee mientras se aplica dice lo mismo: si cancelás no se borra nada para siempre', () => {
    // antes decía «se puede deshacer, menos lo que borres definitivo»: al cancelar ya no se borra nada (revisión de la junta, N5)
    expect(T.siCancelas).toBe('Si cancelás, lo que ya se hizo queda hecho y se puede deshacer. Lo demás sigue en la lista.')
    expect(T.siCancelasBorrar).toBe('No se borra nada para siempre.')
    ponerIdioma('en')
    expect(`${T.siCancelas} ${T.siCancelasBorrar}`).toBe('If you cancel, what was already done stays done and can be undone. The rest stays on the list. Nothing is deleted for good.')
  })
})
