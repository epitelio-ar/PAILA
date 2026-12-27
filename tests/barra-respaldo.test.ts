// El aviso «Respaldo: de N archivos» de la ventana de Aplicar (AplicarAntes.tsx) cuenta solo lo que ese Aplicar va a escribir
// (revisión de E200, F3). Antes pedía la cuenta sin lista y salía la de todo lo pendiente: con 2 nombres que Ordenar armó sola y
// 1 género elegido decía «de 3 archivos» y se escribía 1. Con archivos de verdad.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { proponerPapelera } from '@paila/core/propuestas'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { montar } from './barra-apretar'
import { armar, TEMAS, type Bib } from './deshacer-borrado-base'
import { idsConRespaldo, loQueAplicaLaBarra } from '../apps/paila/ui/src/aplicarOpciones'

let b: Bib | null = null
afterEach(() => { b?.cerrar(); b = null })
const leer = (rel: string) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8')

describe('el aviso «Respaldo: de N archivos» de la pregunta de Aplicar', () => {
  it('cuenta los archivos que la barra va a escribir, no todo lo pendiente', async () => {
    const x = await armar({ temas: TEMAS }); b = x // con la copia «uno (1).mp3»
    const db = x.lib.db
    x.changes.stage([x.id('tres.mp3')], 'title', 'Tres (arreglado)') // lo armó Ordenar sola
    x.changes.stage([x.id('Descargas/dos.mp3')], 'title', 'Dos (arreglado)') // ídem
    x.changes.stage([x.id('Descargas/uno.mp3')], 'genre', 'Cumbia') // lo eligió la persona
    sumadoAMano(db, { cambios: x.changes.armados })
    sumadoAMano(db, { papelera: proponerPapelera(db, [{ id: x.id('uno (1).mp3'), kept: x.id('Descargas/uno.mp3') }], 'Duplicados') })
    const lista = paraAplicar(db, x.changes)
    const barra = montar({ pending: lista, sinPropone: true })
    expect(barra.para()).toBe('2 en 2 temas') // el género y la copia a la papelera
    const pide = idsConRespaldo(loQueAplicaLaBarra(lista))
    expect(pide).toEqual([lista.find((p) => p.field === 'genre')!.id]) // lo de la papelera no lleva respaldo
    expect(x.changes.backupPlan(pide).files).toBe(1)
    expect(x.changes.backupPlan().files).toBe(3) // lo que contaba antes: todo lo pendiente
    // con solo cosas a la papelera o para mover no hay nada que respaldar: no se pide
    expect(idsConRespaldo(lista.filter((p) => p.field === 'papelera'))).toEqual([])
  }, 90_000)

  it('la barra pide la cuenta con SU lista, y la vuelve a pedir si cambia la lista o la pantalla', () => {
    const s = leer('apps/paila/ui/src/ChangesBar.tsx')
    expect(s).toContain('const conRespaldo = abierta === \'cambios\' ? idsConRespaldo(pending) : []')
    expect(s).toContain('window.paila.backupPlan(conRespaldo).then(')
    expect(s).not.toContain('backupPlan()')
    expect(s).toMatch(/window\.paila\.backupPlan\(conRespaldo\)[^\n]*\n\s+return \(\) => \{ vivo = false \}\n\s+\}, \[all, enOrdenar, abierta\]\)/)
    // y la app ya no contesta «todo» si no le mandan la lista
    expect(leer('apps/paila/electron/ipc/respaldos.ts')).toContain("pedido('respaldos:plan', (_e, ids: number[]) => c.changes.backupPlan(Array.isArray(ids) ? ids : []))")
  })
})
