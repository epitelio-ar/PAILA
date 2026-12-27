// El botón «Aplicar N cambios» de Ordenar, apretado (tests/ordenar-apretar.tsx): manda solo lo tildado y sin falla, cada renglón con
// su huella; manda «borrar» solo con la casilla «Borrar definitivo» tildada (y ahí pregunta antes); y después dice lo mismo que la
// barra de arriba: cuánto se borró para siempre, que NO se borró nada si se canceló, y lo que no se tocó porque la lista cambió
// (revisión de la junta, N4 y N6: nadie cuidaba este botón).
import { afterEach, describe, expect, it } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import { aLaPapeleraDeOrdenar, pedidoDeOrdenar, trasAplicarOrdenar } from '../apps/paila/ui/src/ordenarAplicar'
import { fila, montar, revision } from './ordenar-apretar'

afterEach(() => ponerIdioma('es'))
// dos repetidos tildados (uno sin otra copia igual), uno destildado y uno que falló; un título tildado, uno destildado; un tema a su carpeta
const REV = () => revision({
  rep: [fila(-1, 'papelera'), fila(-2, 'papelera', { sinOtraCopia: true }), fila(-3, 'papelera', { on: false }), fila(-4, 'papelera', { error: 'estaba en uso' })],
  nom: [fila(10, 'title'), fila(11, 'title', { on: false })],
  mov: [fila(-7, 'mover')],
})
const TILDADOS = [-1, -2, 10, -7]

describe('el botón «Aplicar N cambios» de Ordenar', () => {
  it('sin la casilla: manda solo lo tildado y sin falla, con su huella, y NO manda «borrar»', async () => {
    const o = montar({ rev: REV() })
    expect(o.botones()).toContain('Aplicar 4 cambios')
    expect(o.boton(/^Aplicar 4 cambios$/)?.deshacer).toBeUndefined() // sin la casilla no pregunta
    await o.apretar(/^Aplicar 4 cambios$/)
    expect(o.aplico()).toHaveLength(1)
    expect(o.aplico()[0].ids.sort()).toEqual(TILDADOS.slice().sort())
    expect(o.aplico()[0].vistos.find((v) => v.id === -1)).toEqual({ id: -1, huella: 'h-1', fileId: 1, rel: 'A/1.mp3', field: 'papelera' })
    expect(o.aplico()[0].opts).toBeUndefined()
    expect(o.toasts()).toEqual([])
  })

  it('con «Borrar definitivo» tildado: pregunta antes, manda «borrar» y dice cuánto se borró para siempre', async () => {
    const o = montar({ rev: REV(), borrar: true, contesta: (v) => ({ batchId: 1, applied: v.length, failed: [], borrado: { deleted: 2, bytes: 5_200_000 } }) })
    // la casilla cuenta lo que este Aplicar manda a la papelera: los 2 tildados (ni el destildado ni el que falló), y avisa del que no tiene otra copia
    expect(o.dice()).toContain('Borrar definitivo los 2 temas que iban a la papelera')
    expect(o.dice()).toContain('Ojo: 1 no tiene otra copia igual en tu música y no vuelve más.')
    const b = o.boton(/^Aplicar 4 cambios$/)
    expect(b?.deshacer).toBe('borrado')
    await o.apretar(/^Aplicar 4 cambios$/)
    expect(o.aplico()[0].ids.sort()).toEqual(TILDADOS.slice().sort())
    expect(o.aplico()[0].opts).toEqual({ borrar: true })
    expect(o.toasts()).toEqual([{ texto: 'Se borraron para siempre 2 archivos (5,2 MB).', tipo: 'ok' }])
  })

  it('si cancelás con la casilla tildada, dice que no se borró nada (el mismo cartel que la barra de arriba)', async () => {
    const o = montar({ rev: REV(), borrar: true, contesta: () => ({ batchId: 1, applied: 2, failed: [], sinBorrar: 2 }) })
    await o.apretar(/^Aplicar 4 cambios$/)
    expect(o.toasts()).toEqual([{ texto: 'Cancelaste: los 2 archivos que fueron a la papelera no se borraron, siguen ahí.', tipo: 'info' }])
    expect(o.toasts().map((t) => t.texto).join(' ')).not.toMatch(/Se borr/)
    ponerIdioma('en')
    const en = montar({ rev: REV(), borrar: true, contesta: () => ({ batchId: 1, applied: 1, failed: [], sinBorrar: 1 }) })
    await en.apretar(/^Apply 4 changes$/)
    expect(en.toasts()).toEqual([{ texto: "You canceled: the file that went to the trash wasn't deleted, it's still there.", tipo: 'info' }])
  })

  it('lo que falló queda dicho en la pantalla, y lo que no se tocó porque la lista cambió, aparte (eso no queda marcado)', async () => {
    const falla = (id: number) => ({ fileId: id, rel: `A/${id}.mp3`, error: 'x' })
    const o = montar({ rev: REV(), contesta: () => ({ batchId: 1, applied: 1, failed: [falla(1), falla(2), falla(7)], cambiaron: 2 }) })
    await o.apretar(/^Aplicar 4 cambios$/)
    expect(o.dice()).toContain('No se pudo: 1 cambio quedó marcado en la lista con el motivo. Lo demás se aplicó.')
    expect(o.toasts()).toEqual([{ texto: '2 cambios no se aplicaron porque la lista cambió desde que la viste. Ya está al día: mirala de nuevo.', tipo: 'info' }])
    const error = montar({ rev: REV(), contesta: () => 'Hay otra operación en curso' })
    await error.apretar(/^Aplicar 4 cambios$/)
    expect(error.dice()).toContain('No se pudo: Hay otra operación en curso')
  })
})

describe('las cuentas del botón de Ordenar, sueltas (ordenarAplicar.ts)', () => {
  it('lo que manda, lo que cuenta la casilla y lo que dice después', () => {
    const rev = REV()
    expect(pedidoDeOrdenar(rev, false)[1]).toBeUndefined()
    expect(pedidoDeOrdenar(rev, true)[1]).toEqual({ borrar: true })
    expect(pedidoDeOrdenar(rev, true)[0].map((v) => v.id).sort()).toEqual(TILDADOS.slice().sort())
    expect(aLaPapeleraDeOrdenar(rev)).toEqual({ aPapelera: 2, sinCopia: 1 })
    expect(trasAplicarOrdenar(null)).toEqual({ msg: null, carteles: [] })
    expect(trasAplicarOrdenar({ batchId: 1, applied: 3, failed: [] })).toEqual({ msg: null, carteles: [] })
  })
})
