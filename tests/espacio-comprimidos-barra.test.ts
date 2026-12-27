// Espacio y ZIP/RAR dicen «ya está en lo que vas a aplicar» / «Para aplicar» solo de lo que la barra de arriba va a aplicar
// (barrido de la revisión de E200): lo que falló al aplicar sigue en la lista, pero aparte, y el Aplicar de arriba no lo incluye.
// Antes lo contaban igual: «Esos 3 archivos ya están en lo que vas a aplicar» con 1 fallado, y la barra decía «Para aplicar: 2».
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import type { PendingChange } from '@paila/shared/types'
import { loQueAplicaLaBarra, rutasEnLista } from '../apps/paila/ui/src/aplicarOpciones'
import { montar } from './barra-apretar'

const ruta = (id: number, field: 'limpieza' | 'comprimido', rel: string, mas: Partial<PendingChange> = {}) => ({ id: -1_000_000_000 - id, fileId: 0, rootId: 1, rel, field, before: rel, after: 'A la papelera', ...mas }) as PendingChange
const leer = (rel: string) => fs.readFileSync(path.join(__dirname, '..', 'apps/paila/ui/src', rel), 'utf8')

describe('Espacio y ZIP/RAR: «ya está en lo que vas a aplicar» es lo que aplica la barra', () => {
  it('Espacio: de 3 en la lista con 1 fallado, «ya están» 2, lo mismo que dice la barra', () => {
    const lista = [ruta(1, 'limpieza', 'a/video.mp4'), ruta(2, 'limpieza', 'a/nota.txt'), ruta(3, 'limpieza', 'a/roto.tmp', { error: 'está en uso' })]
    const r = rutasEnLista(lista, 'limpieza')
    expect([...r.enLista].sort()).toEqual(['1|a/nota.txt', '1|a/roto.tmp', '1|a/video.mp4']) // los tres siguen tildados en la pantalla
    expect([...r.elegidas].sort()).toEqual(['1|a/nota.txt', '1|a/video.mp4'])
    expect(r.elegidas.size).toBe(loQueAplicaLaBarra(lista).length)
    expect(montar({ pending: lista }).dice()).toContain('2 cambios para aplicar')
  })
  it('los restos de Organizar sin tildar no cuentan ni como «en la lista»; cada tipo va por su lado', () => {
    const lista = [ruta(1, 'limpieza', 'a/x.nfo', { sinTildar: true }), ruta(2, 'comprimido', 'a/disco.zip'), ruta(3, 'limpieza', 'a/y.tmp')]
    expect([...rutasEnLista(lista, 'limpieza').enLista]).toEqual(['1|a/y.tmp'])
    expect([...rutasEnLista(lista, 'comprimido').elegidas]).toEqual(['1|a/disco.zip'])
  })
  it('ZIP/RAR: un comprimido que falló no lleva «Para aplicar»', () => {
    const lista = [ruta(1, 'comprimido', 'a/uno.zip'), ruta(2, 'comprimido', 'a/dos.rar', { error: 'no está' })]
    const r = rutasEnLista(lista, 'comprimido')
    expect(r.enLista.has('1|a/dos.rar')).toBe(true) // se puede sacar de la lista
    expect(r.elegidas.has('1|a/dos.rar')).toBe(false)
    expect(r.elegidas.has('1|a/uno.zip')).toBe(true)
  })
  it('las dos pantallas usan esa cuenta', () => {
    const espacio = leer('Space.tsx'), zip = leer('Comprimidos.tsx')
    expect(espacio).toContain("const { enLista, elegidas } = useMemo(() => rutasEnLista(pending, 'limpieza'), [pending])")
    expect(espacio).toContain('T.yaSumados(n(elegidas.size))')
    expect(espacio).not.toContain('T.yaSumados(n(enLista.size))')
    expect(zip).toContain("const { enLista, elegidas } = useMemo(() => rutasEnLista(pending, 'comprimido'), [pending])")
    expect(zip).toContain('{elegidas.has(`${a.rootId}|${a.rel}`) ? <Pildora tone="acento" title={T.paraAplicarTip}>{T.paraAplicar}</Pildora>')
  })
})
