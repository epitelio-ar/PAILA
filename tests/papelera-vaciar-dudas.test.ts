// Vaciar papelera, lo dudoso (revisión de E154, 21/12): ante la duda, cuenta como «sin otra copia», arranca sin tildar y lo dice.
// Tandas que la base no conoce, huellas viejas, la «otra copia» que no está en tu música, la copia nueva de un reemplazo deshecho,
// los renglones del Historial y los respaldos, el filtro de días, la papelera que cambia con la pregunta abierta y la pantalla.
// Los casos 1 a 5 salen de la prueba del revisor; el 9 y el FLAC reemplazado después, de la segunda revisión.
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cuentaVaciar, elegidasAhora, elegidasDeEntrada, firmaDe, mismaPapelera, ORIGENES, panelVaciar } from '@paila/shared/papelera-vaciar'
import type { OrigenPapelera, TrashFolder, TrashUsage } from '@paila/shared/types'
import { createElement } from 'react'
import { ponerIdioma } from '@paila/shared/idioma'
import { tandasPapelera } from '@paila/core/papelera-pierde'
import { renderToStaticMarkup } from 'react-dom/server'
import { T, nombreDe, preguntaDe, subDe } from '../apps/paila/ui/src/VaciarPapelera.textos'
import { VaciarPapelera } from '../apps/paila/ui/src/VaciarPapelera'
import { AHORA, papelera, type Papelera } from './fixtures/papelera'

let p: Papelera
const todas = new Set<OrigenPapelera>(ORIGENES)
beforeEach(() => { p = papelera() })
afterEach(() => p.cerrar())
const partes = () => cuentaVaciar(p.usage().folders, todas).partes
const resumen = () => partes().map((x) => [x.origen, x.archivos, x.sinOtraCopia])
const tildadas = () => [...elegidasDeEntrada(partes())]
/** Un tema en la papelera (tanda 3) cuya copia es `kept`. */
const enPapelera = (kept: number | null, md5?: string) => p.tanda(3, [{ rel: 'S/U.mp3', kept, md5 }])

describe('1. tandas que la base no conoce', () => {
  it('reemplazos y temas sin su fila (otra base, un vaciado cortado): aparte, sin otra copia y sin tildar', () => {
    p.escribir('_PAILA/papelera/r5/Bajado/Tema.mp3')
    p.escribir('_PAILA/papelera/2026-12-01_10-00-01_reemplazo-9_ab1c/Bajado/Otro.mp3')
    p.escribir('_PAILA/papelera/2026-12-02_10-00-01_tanda-3_zz3z/Sueltos/Unico.mp3')
    expect(resumen()).toEqual([['desconocido', 3, 3]])
    expect(tildadas()).toEqual([])
    expect(subDe(partes()[0])).toMatch(/PAILA no tiene anotado qué son ni si hay otra copia/)
  })
  it('una tanda con más archivos que filas: los de más tampoco tienen copia segura', () => {
    enPapelera(p.tema('Bib/K.flac', { md5: 'k' }), 'k')
    p.escribir('_PAILA/papelera/2026-12-02_10-00-03_tanda-3_zz3z/S/Extra.mp3')
    expect(resumen()).toEqual([['repetidos', 2, 1]])
  })
})

describe('2. huella vieja', () => {
  it('la misma huella guardada no vale si el otro archivo cambió desde que se sacó', () => {
    const otro = p.tema('Bib/Otro.flac', { md5: 'h' })
    enPapelera(null, 'h')
    expect(resumen()).toEqual([['aMano', 1, 0]]) // vigente: hay otro igual
    p.db.prepare('UPDATE files SET size = 5000, mtime = 99 WHERE id = ?').run(otro)
    expect(resumen()).toEqual([['aMano', 1, 1]])
  })
  it('tampoco vale si el que está en la papelera cambió desde que se sacó su huella', () => {
    p.tema('Bib/Otro.flac', { md5: 'h' })
    enPapelera(null, 'h')
    p.db.prepare("UPDATE files SET size = 7000 WHERE rel_path LIKE '_PAILA/%'").run()
    expect(resumen()).toEqual([['aMano', 1, 1]])
  })
})

describe('3. la «otra copia» tiene que estar en tu música', () => {
  it('en una carpeta sacada de PAILA no cuenta', () => {
    p.db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at, removed_at) VALUES (2, 1, 'Otra', ?, ?)").run(AHORA, AHORA)
    enPapelera(p.tema('K.flac', { root: 2, sinArchivo: true, md5: 'k' }), 'k') // la misma grabación, pero fuera de tu música
    expect(resumen()).toEqual([['repetidos', 1, 1]])
  })
  it('en un disco desenchufado no cuenta', () => {
    p.db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (2, 1, 'Otra', ?)").run(AHORA)
    p.raices.push({ id: 2, path: path.join(p.dir, 'Desenchufado'), available: false, rules: [] })
    enPapelera(p.tema('K.flac', { root: 2, sinArchivo: true, md5: 'k' }), 'k') // la misma grabación, pero fuera de tu música
    expect(resumen()).toEqual([['repetidos', 1, 1]])
  })
  it('si ya no está en el disco o también está en la papelera, no cuenta', () => {
    const k = p.tema('Bib/K.flac', { md5: 'k' })
    enPapelera(k, 'k')
    expect(resumen()).toEqual([['repetidos', 1, 0]])
    fs.rmSync(path.join(p.M, 'Bib/K.flac'))
    expect(resumen()).toEqual([['repetidos', 1, 1]])
    p.escribir('Bib/K.flac'); p.db.prepare('UPDATE files SET trashed_at = ? WHERE id = ?').run(AHORA, k)
    expect(resumen()).toEqual([['repetidos', 1, 1]])
  })
  it('el WAV pasado a FLAC cuenta como sin copia si el FLAC ya no está', () => {
    p.reemplazo(4, 'Producciones/Mix.wav', 'Producciones/Mix.flac', null)
    expect(resumen()).toEqual([['reemplazos', 1, 0]])
    fs.rmSync(path.join(p.M, 'Producciones/Mix.flac'))
    expect(resumen()).toEqual([['reemplazos', 1, 1]])
  })
  it('el WAV pasado a FLAC cuenta como sin copia si ese FLAC se reemplazó después por otro (otro master)', () => {
    p.reemplazo(4, 'Producciones/Mix.wav', 'Producciones/Mix.flac', null)
    expect(resumen()).toEqual([['reemplazos', 1, 0]])
    // otro reemplazo sobre el mismo tema: el que está ahora ya no es el FLAC de ese WAV
    const fileId = (p.db.prepare('SELECT file_id AS f FROM replacements WHERE id = 4').get() as { f: number }).f
    const tr = '_PAILA/papelera/2026-12-05_10-00-00_reemplazo-5_ee5e/Producciones/Mix.flac'
    p.escribir(tr)
    p.db.prepare('INSERT INTO replacements (id, file_id, old_row, old_trash_rel, new_rel, created_at, batch) VALUES (5, ?, ?, ?, ?, ?, ?)')
      .run(fileId, JSON.stringify({ rel_path: 'Producciones/Mix.flac' }), tr, 'Producciones/Mix.flac', AHORA, 'bandeja-9')
    expect(resumen()).toEqual([['reemplazos', 2, 2]])
  })
})

describe('4. la copia nueva de un reemplazo deshecho', () => {
  it('es música: va en su renglón, sin otra copia y sin tildar (no en «Lo demás»)', () => {
    p.escribir('_PAILA/papelera/2026-12-02_10-00-01_reemplazo-4-deshecho_zz3z/Bajado/Tema.flac')
    expect(resumen()).toEqual([['deshechos', 1, 1]])
    expect(tildadas()).toEqual([])
  })
})

describe('5. renglones del Historial y respaldos', () => {
  it('cuenta como el Historial (un «Reemplazar todos» es un renglón) y los respaldos que se borran', () => {
    for (const k of [1, 2, 3]) p.reemplazo(k, `B/T${k}.mp3`, `B/T${k}.flac`, 'bandeja-1')
    p.escribir('_PAILA/papelera/2026-12-04_10-00-00_respaldo-tags_rr1r/x.bin')
    const c = cuentaVaciar(p.usage().folders, todas)
    expect([c.renglones, c.deshacen, c.respaldos]).toEqual([1, 3, 1])
    expect(T.historial(1, 3)).toBe('**1 renglón del Historial** ya no va a poder traer de vuelta 3 archivos. Lo demás que se aplicó junto se puede deshacer igual.')
    expect(T.respaldos(1)).toMatch(/^Y se borra 1 respaldo: deshacer los cambios de tags/)
  })
})

/** Una carpeta de mentira, para la cuenta pura. */
const carpeta = (key: string, origen: OrigenPapelera, sin: number, ageDays: number): TrashFolder => ({
  key, rootId: 1, rootPath: '', trash: '_PAILA/papelera', folder: key, createdAt: AHORA, ageDays, kind: 'temas', label: '', files: 1, bytes: 1, origen, sinOtraCopia: sin, cambios: [],
})

describe('6. el filtro de días no tilda solo lo nuevo sin otra copia', () => {
  it('tildado con lo viejo a la vista; al volver a «Todo» aparece algo más sin copia y vuelve a quedar sin tildar', () => {
    const todo = [carpeta('vieja', 'reemplazos', 1, 60), carpeta('nueva', 'reemplazos', 1, 2)]
    const viejas = cuentaVaciar(todo.filter((f) => f.ageDays >= 30), todas).partes
    const dec = new Map([['reemplazos' as OrigenPapelera, { si: true, firma: firmaDe(viejas[0]) }]])
    expect([...elegidasAhora(viejas, dec)]).toEqual(['reemplazos'])
    expect([...elegidasAhora(cuentaVaciar(todo, todas).partes, dec)]).toEqual([])
    // tildado con todo a la vista, sigue tildado
    const dec2 = new Map([['reemplazos' as OrigenPapelera, { si: true, firma: firmaDe(cuentaVaciar(todo, todas).partes[0]) }]])
    expect([...elegidasAhora(cuentaVaciar(todo, todas).partes, dec2)]).toEqual(['reemplazos'])
  })
})

describe('7. la papelera cambia con la pregunta abierta', () => {
  const u = (fs_: TrashFolder[]): TrashUsage => ({ bytes: 0, files: 0, folders: fs_, offline: 0 })
  it('se nota si entra una tanda nueva o si algo deja de tener copia', () => {
    const a = u([carpeta('x', 'repetidos', 0, 1)])
    expect(mismaPapelera(a, u([carpeta('x', 'repetidos', 0, 1)]))).toBe(true)
    expect(mismaPapelera(a, u([carpeta('x', 'repetidos', 0, 1), carpeta('y', 'aMano', 1, 1)]))).toBe(false)
    expect(mismaPapelera(a, u([carpeta('x', 'repetidos', 1, 1)]))).toBe(false)
  })
  it('si cambió, no ofrece borrar; si no, borra solo lo que estaba en pantalla', () => {
    const vista = u([carpeta('x', 'repetidos', 0, 1)]), ahora = u([carpeta('x', 'repetidos', 0, 1), carpeta('y', 'aMano', 1, 1)])
    expect(panelVaciar(vista, ahora, { keys: ['x'] })).toEqual({ cambio: true, borrar: null })
    expect(panelVaciar(vista, vista, { keys: ['x'] })).toEqual({ cambio: false, borrar: ['x'] })
    expect(panelVaciar(vista, vista, { keys: ['x', 'y'] })).toEqual({ cambio: false, borrar: ['x'] }) // «y» no estaba en pantalla
    expect(panelVaciar(vista, vista, { keys: [] })).toEqual({ cambio: false, borrar: null })
  })
})

describe('8. la pantalla', () => {
  it('lo que no vuelve va en la pregunta misma (ConfirmarBoton la pone antes de «Sí, hacerlo»)', () => {
    expect(preguntaDe({ archivos: 273, sinOtraCopia: 223 }, '1,4 GB')).toEqual({ texto: '¿Borrar para siempre 273 archivos (1,4 GB)?', rojo: ' 223 no tienen otra copia: no vuelven más.' })
    expect(preguntaDe({ archivos: 3, sinOtraCopia: 0 }, '3 KB').rojo).toBeNull()
  })
  it('el panel se cierra con «Cerrar», no con otro «Cancelar»', () => {
    p.tanda(3, [{ rel: 'S/U.mp3', kept: null }])
    const html = renderToStaticMarkup(createElement(VaciarPapelera, { usage: p.usage(), onClose: () => {}, onDone: () => {} }))
    expect(html).toContain('>Cerrar<')
    expect(html).not.toContain('Cancelar')
  })
  it('lo de abajo de cada parte cambia con la cuenta: nunca «queda otra copia» al lado de «sin otra copia»', () => {
    enPapelera(p.tema('Bib/K.flac', { missing: true, md5: 'k' }), 'k')
    const [rep] = partes()
    expect(rep.sinOtraCopia).toBe(1)
    expect(subDe(rep)).not.toBe(T.s_repetidos)
    expect(subDe(rep)).toMatch(/ya no está en tu música/)
  })
  it('«Lo demás» dice lo que hay', () => {
    p.escribir('_PAILA/papelera/2026-12-04_10-00-00_respaldo-tags_rr1r/x.bin')
    expect(subDe(partes()[0])).toBe('Hay respaldos de cambios de tags.')
  })
})

describe('9. las versiones de Duplicados no son otra copia', () => {
  it('la que quedó es otra versión (otra huella) o no hay huella: sin otra copia, sin tildar y lo dice', () => {
    p.tanda(3, [
      { rel: 'S/Radio edit.mp3', kept: p.tema('Bib/Extended.mp3', { md5: 'v2' }), md5: 'v1' },
      { rel: 'S/Sin huella.mp3', kept: p.tema('Bib/Sin huella.mp3') },
      { rel: 'S/Igual.mp3', kept: p.tema('Bib/Igual.mp3', { md5: 'i' }), md5: 'i' },
    ])
    const [rep] = partes()
    expect([rep.origen, rep.archivos, rep.sinOtraCopia, rep.otraVersion]).toEqual(['repetidos', 3, 2, 2])
    expect(tildadas()).toEqual([])
    expect(nombreDe(rep)).toBe('Copias repetidas y otras versiones')
    expect(subDe(rep)).toBe('De 1 queda la misma grabación en tu música. En 2, lo que quedó en tu música no es el mismo archivo: puede ser el mismo tema en otro formato o calidad, o puede ser otra versión. PAILA no lo puede asegurar.')
    expect(subDe(rep)).not.toContain(T.s_repetidos)
  })
})

describe('10. los nombres de las tandas en el idioma de la pantalla', () => {
  it('el hilo de la papelera (y el camino de respaldo) arma la lista en el idioma que se le pasa', () => {
    p.tanda(3, [{ rel: 'S/U.mp3', kept: null }])
    p.reemplazo(4, 'Producciones/Mix.wav', 'Producciones/Mix.flac', null)
    try {
      const en = tandasPapelera(p.db, p.roots, 'en').folders.map((f) => f.label)
      const es = tandasPapelera(p.db, p.roots, 'es').folders.map((f) => f.label)
      expect(en).toHaveLength(2)
      en.forEach((l, i) => expect(l).not.toBe(es[i]))
    } finally { ponerIdioma('es') }
  })
})
