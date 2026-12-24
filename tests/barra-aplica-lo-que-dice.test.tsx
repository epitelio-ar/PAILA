// La barra de arriba aplica, descarta y borra exactamente lo que cuenta y muestra, en todas las pantallas (E200). Pasó desde el
// 14/12: en Duplicados, Arreglar nombres, Géneros, Tapas, Organizar, Espacio y Sonido la barra no muestra el renglón «Ordenar
// propone…» y sus botones iban sin números, o sea «todo»: decía «Para aplicar: 1 en 1 tema» y aplicaba eso MÁS lo que Ordenar había
// armado sola (repetidos a la papelera incluidos); con «Borrar definitivo» tildado, los borraba para siempre. Acá se dibuja la barra
// de verdad y se APRIETAN sus botones (tests/barra-apretar.tsx): no alcanza con mirar que el renglón de código esté escrito.
import { afterEach, describe, expect, it } from 'vitest'
import { ponerIdioma } from '@paila/shared/idioma'
import type { HistoryEntry, PendingChange } from '@paila/shared/types'
import { fila, montar } from './barra-apretar'
import { loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'

afterEach(() => ponerIdioma('es'))

// lo que Ordenar armó sola al entrar ahí: dos repetidos a la papelera y un tema que cambia de carpeta. Nadie los eligió.
const DE_ORDENAR: PendingChange[] = [fila(-2, 'papelera', { sola: true }), fila(-3, 'papelera', { sola: true }), fila(-4, 'mover', { sola: true })]
// lo que eligió la persona: un título y un repetido a la papelera
const TITULO = fila(10, 'title'), REPETIDO = fila(-1, 'papelera')
/** Las pantallas: en Ordenar y en Sonido (y todo lo que cuelga de ellas) la barra no lleva el renglón «Ordenar propone…» (App.tsx). */
const PANTALLAS = { 'Inicio y Tu música': {}, 'Duplicados, Arreglar nombres, Géneros, Tapas, Organizar, Espacio y Sonido': { sinPropone: true } }

describe('la barra de arriba: lo que dice es lo que aplica', () => {
  for (const [nombre, pantalla] of Object.entries(PANTALLAS)) {
    describe(nombre, () => {
      it('con cosas que Ordenar armó sola y UNA elegida, Aplicar manda solo la elegida', async () => {
        const b = montar({ pending: [...DE_ORDENAR, TITULO], ...pantalla })
        expect(b.dice()).toContain('Para aplicar: 1 en 1 tema')
        expect(b.pregunta(/^Aplicar$/)).toContain('¿Aplicar 1 cambio en 1 tema?')
        await b.apretar(/^Aplicar$/)
        expect(b.aplico()).toEqual([{ ids: [10], opts: undefined }])
      })

      it('Descartar descarta solo la elegida: lo de Ordenar no se toca', async () => {
        const b = montar({ pending: [...DE_ORDENAR, TITULO], ...pantalla })
        await b.apretar(/^Descartar todo$/)
        expect(b.descarto()).toEqual([[10]])
        expect(b.aplico()).toEqual([])
      })

      it('con «Borrar definitivo» tildado, borra solo lo elegido: la casilla cuenta 1 y Aplicar manda ese y nada más', async () => {
        const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], ...pantalla })
        expect(b.dice()).toContain('Para aplicar: 2 en 2 temas')
        // la casilla habla de lo que va a la papelera de lo ELEGIDO (1), no de los 3 que hay en la base
        expect(b.pregunta(/^Aplicar$/)).toContain('1 tema a la papelera')
        expect(b.pregunta(/^Aplicar$/)).toContain('Borrar definitivo lo que iba a la papelera')
        expect(b.tildarBorrar()).toBe(true)
        expect(b.boton(/^Aplicar$/)?.deshacer).toBe('borrado') // la pregunta ya avisa que eso no vuelve
        await b.apretar(/^Aplicar$/)
        expect(b.aplico()).toEqual([{ ids: [-1, 10], opts: { borrar: true } }])
      })

      it('sin nada elegido no hay botón Aplicar ni Descartar: lo que Ordenar armó sola no se aplica desde acá', () => {
        const b = montar({ pending: DE_ORDENAR, ...pantalla })
        expect(b.botones().filter((t) => /Aplicar|Descartar/.test(t))).toEqual([])
        expect(b.dice()).not.toContain('Para aplicar')
      })
    })
  }

  it('con la lista abierta, «Dejar como está» de una fila saca SOLO esa fila (no todo lo que se muestra)', async () => {
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], sinPropone: true, listaAbierta: true })
    // una fila por cada cosa que la barra aplica, y ninguna de lo que Ordenar armó sola
    expect(b.botones().filter((t) => t.startsWith('Dejar como está'))).toEqual([`Dejar como está · ${REPETIDO.rel}`, `Dejar como está · ${TITULO.rel}`])
    await b.apretar(new RegExp(`^Dejar como está · ${TITULO.rel}$`))
    expect(b.descarto()).toEqual([[TITULO.id]])
    expect(b.descartoVistos()[0]).toEqual([{ id: TITULO.id, huella: TITULO.huella ?? '', fileId: TITULO.fileId, rel: TITULO.rel }])
    expect(b.aplico()).toEqual([])
  })

  it('el renglón «Ordenar propone…» se ve en el Inicio y no en las pantallas de Ordenar y de Sonido: los botones hacen lo mismo en los dos', () => {
    expect(montar({ pending: [...DE_ORDENAR, TITULO] }).dice()).toContain('Aparte, Ordenar propone 3 cambios que todavía no elegiste.')
    expect(montar({ pending: [...DE_ORDENAR, TITULO], sinPropone: true }).dice()).not.toContain('Ordenar propone')
  })

  it('en «Ordenar todo» la barra muestra solo lo que no es de Ordenar, y sus botones van solo sobre eso', async () => {
    const VOLUMEN = fila(20, 'replaygain'), RECORTE = fila(21, 'trim')
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO, VOLUMEN, RECORTE], enOrdenar: true, sinPropone: true })
    expect(b.dice()).toContain('Aparte, de otras pantallas: 2 en 2 temas')
    await b.apretar(/^Aplicar esos 2$/)
    expect(b.aplico()).toEqual([{ ids: [20, 21], opts: undefined }])
    await b.apretar(/^Descartar esos$/)
    expect(b.descarto()).toEqual([[20, 21]])
    // y si todo lo que hay es de Ordenar, ahí no hay barra: lo cuenta y lo aplica la pantalla
    expect(montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], enOrdenar: true, sinPropone: true }).dice()).toBe('')
  })

  it('con más de 20 elegidos Descartar pregunta antes, y el «Sí» descarta esos y solo esos', async () => {
    const elegidos = Array.from({ length: 21 }, (_, i) => fila(100 + i, 'genre'))
    const b = montar({ pending: [...DE_ORDENAR, ...elegidos], sinPropone: true })
    await b.apretar(/^Descartar todo$/)
    expect(b.descarto()).toEqual([]) // todavía no: preguntó
    expect(b.dice()).toContain('¿Descartar lo que ibas a aplicar (21)?')
    await b.apretar(/^Sí, descartar$/)
    expect(b.descarto()).toEqual([elegidos.map((p) => p.id)])
  })

  it('el menú «Deshacer…»: «Descartar lo que no aplicaste» descarta solo lo elegido', async () => {
    const ultimo = { kind: 'aplicar', id: 7, at: new Date().toISOString(), files: 2, summary: 'Aplicaste 2 cambios', undone: false, canUndo: true, whyNot: null, note: null } as HistoryEntry
    const b = montar({ pending: [...DE_ORDENAR, TITULO], sinPropone: true, ultimo })
    await b.apretar(/^Deshacer…$/)
    await b.apretar(/^Descartar lo que no aplicaste \(1\)$/)
    expect(b.descarto()).toEqual([[10]])
    expect(b.deshizo()).toBe(0)
  })

  it('lo que falló y lo que quedó sin tildar tienen sus propios botones, con sus números; «Probar de nuevo» nunca borra', async () => {
    const FALLADO = fila(30, 'genre', { error: 'El archivo ya no está' }), RESTO = fila(-40, 'limpieza', { fileId: 0, sinTildar: true })
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO, FALLADO, RESTO], sinPropone: true })
    expect(b.dice()).toContain('Para aplicar: 2 en 2 temas')
    b.tildarBorrar()
    await b.apretar(/^Probar de nuevo$/)
    expect(b.aplico()).toEqual([{ ids: [30], opts: undefined }])
    await b.apretar(/^Sacarlos$/)
    await b.apretar(/^Dejarlos donde están$/)
    await b.apretar(/^Descartar todo$/)
    expect(b.descarto()).toEqual([[30], [-40], [-1, 10]])
  })

  it('ningún botón de la barra pide «todo» (sin números): en ninguna pantalla, con la lista que sea', async () => {
    const lista = [...DE_ORDENAR, REPETIDO, TITULO, fila(20, 'replaygain'), fila(30, 'genre', { error: 'x' }), fila(-40, 'limpieza', { fileId: 0, sinTildar: true })]
    for (const pantalla of [{}, { sinPropone: true }, { enOrdenar: true, sinPropone: true }]) {
      const b = montar({ pending: lista, ...pantalla })
      for (const t of b.botones()) if (/Aplicar|Descartar|Probar|Sacarlos|Dejarlos/.test(t)) await b.apretar(new RegExp(`^${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`))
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
    expect(montar({ pending }).dice()).toContain('Para aplicar: 1 ')
    expect(loQueAplicaLaBarra(pending)).toHaveLength(1)
  })

  it('en inglés, igual', async () => {
    ponerIdioma('en')
    const b = montar({ pending: [...DE_ORDENAR, REPETIDO, TITULO], sinPropone: true })
    expect(b.dice()).toContain('To apply: 2 in 2 tracks')
    b.tildarBorrar()
    await b.apretar(/^Apply$/)
    expect(b.aplico()).toEqual([{ ids: [-1, 10], opts: { borrar: true } }])
  })
})
