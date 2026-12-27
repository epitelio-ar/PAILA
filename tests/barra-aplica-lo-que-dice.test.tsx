// La barra de arriba aplica, descarta y borra exactamente lo que cuenta y muestra, en todas las pantallas (E200). Pasó desde el
// 14/12: en Duplicados, Arreglar nombres, Géneros, Tapas, Organizar, Espacio y Sonido la barra no muestra el renglón «Ordenar
// propone…» y sus botones iban sin números, o sea «todo»: decía «Para aplicar: 1 en 1 tema» y aplicaba eso MÁS lo que Ordenar había
// armado sola (repetidos a la papelera incluidos); con «Borrar definitivo» tildado, los borraba para siempre. Acá se dibuja la barra
// de verdad y se APRIETAN sus botones (tests/barra-apretar.tsx): no alcanza con mirar que el renglón de código esté escrito.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import type { HistoryEntry, PendingChange } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import type { ReactElement } from 'react'
import { fila, montar } from './barra-apretar'
import ColumnaArreglar from '../apps/paila/ui/src/ColumnaArreglar'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'

// el pie se arma llamando a la columna como función: los números de sus partes no hacen falta acá
vi.mock('../apps/paila/ui/src/hooks/useEstado', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useEstado: () => null }))
afterEach(() => ponerIdioma('es'))

// lo que Ordenar armó sola al entrar ahí: dos repetidos a la papelera y un tema que cambia de carpeta. Nadie los eligió.
const DE_ORDENAR: PendingChange[] = [fila(-2, 'papelera', { sola: true }), fila(-3, 'papelera', { sola: true }), fila(-4, 'mover', { sola: true })]
// lo que eligió la persona: un título y un repetido a la papelera
const TITULO = fila(10, 'title'), REPETIDO = fila(-1, 'papelera')
/** Las pantallas: en Ordenar y en Sonido (y todo lo que cuelga de ellas) la barra no lleva el renglón «Ordenar propone…» (App.tsx). */
const PANTALLAS = { 'Inicio y Tu música': {}, 'Duplicados, Arreglar nombres, Géneros, Tapas, Organizar, Espacio y Sonido': { sinPropone: true } }

/** El botón al pie de la columna de Arreglar, como lo arma la pantalla. */
function pie(pending: PendingChange[], page: 'ordenar' | 'dups') {
  const columna = ColumnaArreglar({ page, stats: {} as LibraryStats, scan: null, pending, onPage: () => {} }) as ReactElement<{ pie: false | ReactElement<{ children: string; variant: string; title?: string }> }>
  const p = columna.props.pie && columna.props.pie.props
  return p ? { dice: p.children, variant: p.variant, tip: p.title } : null
}

describe('la barra de arriba: lo que dice es lo que aplica', () => {
  for (const [nombre, pantalla] of Object.entries(PANTALLAS)) {
    describe(nombre, () => {
      it('con cosas que Ordenar armó sola y UNA elegida, Aplicar manda solo la elegida', async () => {
        const b = montar({ pending: [...DE_ORDENAR, TITULO], ...pantalla })
        expect(b.para()).toBe('1 en 1 tema')
        await b.abrir()
        expect(b.ventana()).toContain('Vas a aplicar 1 cambio En 1 tema.')
        expect(b.boton(/^Aplicar 1 cambio$/)).toBeTruthy()
        await b.aplicar()
        expect(b.aplico()).toEqual([{ ids: [10], opts: undefined }])
      })

      it('Descartar descarta solo la elegida: lo de Ordenar no se toca', async () => {
        const b = montar({ pending: [...DE_ORDENAR, TITULO], ...pantalla })
        await b.sacarTodo()
        expect(b.descarto()).toEqual([[10]])
        expect(b.aplico()).toEqual([])
      })

      it('con «Borrar definitivo» tildado, borra solo lo elegido: la casilla cuenta 1 y Aplicar manda ese y nada más', async () => {
        const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], ...pantalla })
        expect(b.para()).toBe('2 en 2 temas')
        // la casilla habla de lo que va a la papelera de lo ELEGIDO (1), no de los 3 que hay en la base
        await b.abrir()
        expect(b.ventana()).toMatch(/A la papelera 1 Nombres y datos 1/)
        expect(b.ventana()).toContain('Borrar para siempre el que va a la papelera')
        expect(b.borrarTildado()).toBe(false) // viene siempre sin tildar
        expect(await b.tildarBorrar()).toBe(true)
        expect(b.boton(/^Aplicar 2 cambios y borrar 1 para siempre$/)).toBeTruthy() // el botón ya avisa que eso no vuelve
        expect(b.ventana()).toContain('1 se puede deshacer desde el Historial. 1 no vuelve.')
        await b.aplicar()
        expect(b.aplico()).toEqual([{ ids: [-1, 10], opts: { borrar: true } }])
      })

      it('sin nada elegido no hay botón Aplicar ni Descartar: lo que Ordenar armó sola no se aplica desde acá', () => {
        const b = montar({ pending: DE_ORDENAR, ...pantalla })
        expect(b.botones().filter((t) => /[Aa]plicar|[Ss]acar/.test(t))).toEqual([])
        expect(b.para()).toBeNull()
      })
    })
  }

  it('con la lista abierta, «Dejar como está» de una fila saca SOLO esa fila (no todo lo que se muestra)', async () => {
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], sinPropone: true })
    // una fila por cada cosa que la barra aplica, cada una en su tipo, y ninguna de lo que Ordenar armó sola
    const filas = () => b.botones().filter((t) => t.startsWith('Dejar como está'))
    await b.abrir(/A la papelera/)
    expect(filas()).toEqual([`Dejar como está · ${REPETIDO.rel}`])
    await b.abrir(/Nombres y datos/)
    expect(filas()).toEqual([`Dejar como está · ${TITULO.rel}`])
    await b.apretar(new RegExp(`^Dejar como está · ${TITULO.rel}$`))
    expect(b.descarto()).toEqual([[TITULO.id]])
    expect(b.descartoVistos()[0]).toEqual([{ id: TITULO.id, huella: TITULO.huella ?? '', fileId: TITULO.fileId, rel: TITULO.rel, field: TITULO.field }])
    expect(b.aplico()).toEqual([])
  })

  it('el renglón «Ordenar todo» propone… se ve en el Inicio y no en las pantallas de Ordenar y de Sonido: los botones hacen lo mismo en los dos', async () => {
    const dice = async (sinPropone: boolean) => { const b = montar({ pending: [...DE_ORDENAR, TITULO], sinPropone }); expect(b.dice()).not.toMatch(/Ordenar( todo»)? propone/); await b.abrir(); return b.ventana() }
    expect(await dice(false)).toContain('Aparte, «Ordenar todo» propone 3 cambios que todavía no elegiste.')
    expect(await dice(true)).not.toMatch(/Ordenar( todo»)? propone/)
  })

  it('en «Ordenar todo» la barra muestra solo lo que no es de Ordenar, y sus botones van solo sobre eso', async () => {
    const VOLUMEN = fila(20, 'replaygain'), RECORTE = fila(21, 'trim')
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO, VOLUMEN, RECORTE], enOrdenar: true, sinPropone: true })
    expect(b.para()).toBe('2 en 2 temas')
    // el botón de esa pantalla va al pie de la columna, dicho aparte y sin ser el verde: el verde ahí es el de Ordenar
    const todo = [...DE_ORDENAR, REPETIDO, TITULO, VOLUMEN, RECORTE]
    expect(pie(todo, 'ordenar')).toEqual({ dice: 'Aparte: revisar 2', variant: 'ghost', tip: expect.stringMatching(/^No son de «Ordenar todo»/) })
    expect(pie(todo, 'dups')).toEqual({ dice: 'Revisar y aplicar 4', variant: 'aplicar', tip: undefined })
    expect(pie([...DE_ORDENAR, REPETIDO, TITULO], 'ordenar')).toBeNull()
    await b.abrir()
    await b.aplicar()
    expect(b.aplico()).toEqual([{ ids: [20, 21], opts: undefined }])
    await b.apretar(/^Cerrar$/)
    await b.sacarTodo()
    expect(b.descarto()).toEqual([[20, 21]])
    // y si todo lo que hay es de Ordenar, ahí no hay barra: lo cuenta y lo aplica la pantalla
    expect(montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], enOrdenar: true, sinPropone: true }).dice()).toBe('')
  })

  it('«Sacar todo de la lista» pregunta siempre, dice que no se borra nada, y el «Sí» saca esos y solo esos', async () => {
    const elegidos = Array.from({ length: 21 }, (_, i) => fila(100 + i, 'genre'))
    const b = montar({ pending: [...DE_ORDENAR, ...elegidos], sinPropone: true })
    await b.abrir()
    await b.apretar(/^Sacar todo de la lista$/)
    expect(b.descarto()).toEqual([]) // todavía no: preguntó
    expect(b.ventana()).toContain('¿Sacar los 21 cambios de la lista? No se hace ninguno: tus archivos quedan como están y no se borra nada.')
    await b.apretar(/^Sí, sacarlos de la lista$/)
    expect(b.descarto()).toEqual([elegidos.map((p) => p.id)])
  })

  it('con algo para aplicar, «Deshacer lo último» no va suelto en la línea: está en la ventana y dice que ya se aplicó', async () => {
    const ultimo = { kind: 'aplicar', id: 7, at: new Date().toISOString(), files: 2, summary: 'Aplicaste 2 cambios', undone: false, canUndo: true, whyNot: null, note: null } as HistoryEntry
    const b = montar({ pending: [...DE_ORDENAR, TITULO], sinPropone: true, ultimo })
    expect(b.botones().filter((t) => /Deshacer/.test(t))).toEqual([])
    await b.sacarTodo()
    expect(b.descarto()).toEqual([[10]])
    expect(b.deshizo()).toBe(0)
    await b.apretar(/^Deshacer lo último que ya aplicaste \(hoy a las /)
    expect(b.deshizo()).toBe(1)
  })

  it('deshacer lo último con algo que cambió la persona: se dice, y no se ofrece deshacer otra vez lo que no se va a pisar', async () => {
    const ultimo = { kind: 'aplicar', id: 8, at: new Date().toISOString(), files: 3, summary: 'Aplicaste 3 cambios', undone: false, canUndo: true, whyNot: null, note: null } as HistoryEntry
    const suyo = { rel: 'A/1.mp3', error: 'Después cambiaste el álbum: queda como lo dejaste vos', tuyo: true }, falla = { rel: 'A/2.mp3', error: 'El disco no está conectado' }
    const deshacer = async (failed: { rel: string; error: string; tuyo?: boolean }[]) => { const b = montar({ pending: [], ultimo, deshace: { done: 2, cambios: 2, failed } }); await b.apretar(/^Deshacer$/); await b.apretar(/^Deshacer$/, true); return b }
    const b = await deshacer([suyo])
    expect(b.resultados()).toMatchObject([{ fallados: [suyo] }])
    expect(b.dice()).toMatch(/Se deshizo/)
    expect(b.botones().filter((t) => /Deshacer/.test(t))).toEqual([])
    // si además algo no se pudo de verdad, se puede probar otra vez
    const c = await deshacer([suyo, falla])
    expect(c.botones().some((t) => /Deshacer/.test(t))).toBe(true)
  })

  it('lo que falló y lo que quedó sin tildar tienen sus propios botones, con sus números; «Probar de nuevo» nunca borra', async () => {
    const FALLADO = fila(30, 'genre', { error: 'El archivo ya no está' }), RESTO = fila(-40, 'limpieza', { fileId: 0, sinTildar: true })
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO, FALLADO, RESTO], sinPropone: true })
    expect(b.para()).toBe('2 en 2 temas')
    await b.tildarBorrar()
    await b.apretar(/^No se pudieron la vez anterior/)
    await b.apretar(/^Probar de nuevo$/)
    expect(b.aplico()).toEqual([{ ids: [30], opts: undefined }])
    await b.apretar(/^Cerrar$/)
    await b.abrir(/No se pudieron la vez anterior/)
    await b.apretar(/^Sacarlos de la lista$/)
    await b.apretar(/^Archivos sueltos, sin tildar/)
    await b.apretar(/^Dejarlos donde están$/)
    await b.sacarTodo()
    expect(b.descarto()).toEqual([[30], [-40], [-1, 10]])
  })

  it('ningún botón de la barra pide «todo» (sin números): en ninguna pantalla, con la lista que sea', async () => {
    const lista = [...DE_ORDENAR, REPETIDO, TITULO, fila(20, 'replaygain'), fila(30, 'genre', { error: 'x' }), fila(-40, 'limpieza', { fileId: 0, sinTildar: true })]
    for (const pantalla of [{}, { sinPropone: true }, { enOrdenar: true, sinPropone: true }]) {
      const b = montar({ pending: lista, ...pantalla })
      await b.abrir(/No se pudieron la vez anterior/); await b.apretar(/^Sacarlos de la lista$/)
      await b.apretar(/^Archivos sueltos/); await b.apretar(/^Dejarlos donde están$/)
      await b.apretar(/^No se pudieron la vez anterior/); await b.apretar(/^Probar de nuevo$/); await b.apretar(/^Cerrar$/)
      await b.sacarTodo(); await b.aplicar()
      const llamadas = [...b.aplico().map((a) => a.ids), ...b.descarto()]
      expect(llamadas.length).toBeGreaterThanOrEqual(4)
      for (const ids of llamadas) expect(Array.isArray(ids) && ids.length > 0, JSON.stringify(pantalla)).toBe(true)
      // y nunca, en ninguna llamada, algo que Ordenar armó sola
      expect(llamadas.flat().filter((id) => DE_ORDENAR.some((p) => p.id === id))).toEqual([])
    }
  })

  // el Inicio dice este mismo número: tests/numeros-pantallas.test.tsx
  it('lo que falló y lo sin tildar no se cuenta como para aplicar', () => {
    const pending = [...DE_ORDENAR, TITULO, fila(30, 'genre', { error: 'x' }), fila(-40, 'limpieza', { fileId: 0, sinTildar: true })]
    expect(montar({ pending }).para()).toBe('1 en 1 tema')
    expect(loQueAplicaLaBarra(pending)).toHaveLength(1)
  })

  it('en inglés, igual', async () => {
    ponerIdioma('en')
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], sinPropone: true })
    expect(b.para()).toBe('2 en 2 tracks')
    await b.tildarBorrar()
    await b.aplicar()
    expect(b.aplico()).toEqual([{ ids: [-1, 10], opts: { borrar: true } }])
  })
})
