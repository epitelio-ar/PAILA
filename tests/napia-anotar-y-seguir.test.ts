// NAPIA (24/10/2026, pedido del autor): el botón "Opinar" también en NAPIA (las notas van a la carpeta de notas de PAILA, y se ven
// juntas en Configuración → Notas de uso) y la lista de la bajada que sigue sola el avance sin arrastrar a quien subió a mirar.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { listarNotas } from '@paila/core/notasdeuso'
import { carpetaDeNotas } from '../apps/napia/electron/notas'
import type { TrackProgress } from '@paila/shared/napia'
import { enOrden } from '../apps/napia/ui/src/grupos'

const ROOT = path.join(__dirname, '..')
const leer = (p: string) => fs.readFileSync(path.join(ROOT, p), 'utf8')

describe('Anotar en NAPIA', () => {
  it('guarda en la carpeta de notas de PAILA (al lado de su base); sin PAILA, en la de NAPIA', () => {
    const t = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-notas-'))
    try {
      fs.mkdirSync(path.join(t, 'PAILA'))
      expect(carpetaDeNotas(t, undefined, path.join(t, 'NAPIA'))).toBe(path.join(t, 'PAILA', 'notas-de-uso'))
      expect(carpetaDeNotas(path.join(t, 'otro'), undefined, path.join(t, 'NAPIA'))).toBe(path.join(t, 'NAPIA', 'notas-de-uso'))
      // la portable: PAILA-datos al lado del programa
      fs.mkdirSync(path.join(t, 'portable', 'PAILA-datos'), { recursive: true })
      expect(carpetaDeNotas(t, path.join(t, 'portable'), path.join(t, 'NAPIA'))).toBe(path.join(t, 'portable', 'PAILA-datos', 'notas-de-uso'))
    } finally { fs.rmSync(t, { recursive: true, force: true }) }
  })
  it('el botón, el atajo y las dos puntas están conectados, con textos en los dos idiomas', () => {
    const ui = leer('apps/napia/ui/src/Opinar.tsx')
    expect(ui).toContain("e.shiftKey && e.key.toLowerCase() === 'n'")
    expect(ui).toContain('window.napia.notaCapturar()')
    expect(ui).toContain("pantalla: pantalla.current")
    // solo para quien hace PAILA (05/12 y 06/12): Anotar se ve solo con el modo creador (la clave); antes, si ya existía la carpeta de notas, y NAPIA no la crea
    expect(leer('apps/napia/ui/src/App.tsx')).toContain('{anotar && <Opinar vista={vista} />}')
    expect(leer('apps/napia/electron/notas.ts')).toContain("if (!creadorActivo(path.dirname(c))) throw")
    expect(leer('apps/napia/electron/preload.ts')).toContain("notaGuardar: (n) => ipcRenderer.invoke('notas:guardar', n)")
    expect(leer('apps/napia/electron/notas.ts')).toContain('`NAPIA · ${n.pantalla}`') // se distingue en la lista de PAILA
    expect(listarNotas('no-existe')).toEqual([])
  })
})

// desde el 30/12 (D254) la lista no se desplaza sola: lo que está pasando va siempre arriba, así que no hay nada que perseguir
describe('la lista de la bajada muestra siempre lo que está pasando', () => {
  const t = (title: string, x: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'A', title, state: 'espera', percent: null, detail: null, path: null, format: null, ...x })
  it('primero lo que espera que elijas, después lo que baja (antes que lo que hace cola), lo que llegó, lo que espera y lo que falta', () => {
    const lista = [t('Nadie', { state: 'noEncontrado', motivo: 'NoSearchResults' }), t('Espera'), t('Llegó', { state: 'bajado' }), t('Cola', { state: 'bajando', bytes: 0 }), t('Baja', { state: 'bajando', percent: 40, bytes: 9 }), t('Elegir', { state: 'noEncontrado', motivo: 'NoSuitableFileFound' })]
    expect(enOrden(lista).map((x) => x.title)).toEqual(['Elegir', 'Baja', 'Cola', 'Llegó', 'Espera', 'Nadie'])
  })
  it('de lo que llegó mientras se mira, lo último va primero; lo de antes, en el orden de la lista', () => {
    const lista = ['Uno', 'Dos', 'Tres', 'Cuatro'].map((x) => t(x, { state: 'bajado' }))
    expect(enOrden(lista, new Map([['A|Uno', 0], ['A|Dos', 1], ['A|Tres', 0], ['A|Cuatro', 2]])).map((x) => x.title)).toEqual(['Cuatro', 'Dos', 'Uno', 'Tres'])
  })
  it('con 2.000 temas, lo que baja está entre lo que se dibuja', () => {
    const lista = Array.from({ length: 2000 }, (_, i) => t(`T${i}`, i === 1900 ? { state: 'bajando', percent: 5, bytes: 9 } : i < 1900 ? { state: 'bajado' } : {}))
    expect(enOrden(lista)[0].title).toBe('T1900')
  })
})
