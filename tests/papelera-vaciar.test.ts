// Vaciar papelera dice qué hay adentro y qué se pierde (E154; core/papelera-pierde.ts y @paila/shared/papelera-vaciar.ts): la cuenta
// por de dónde vino, lo que no tiene otra copia en tu música, vaciar solo una parte y el caso del 08/12 (una papelera con versiones
// suyas reemplazadas: el aviso las cuenta y dice cuántos renglones del Historial se pierden). Lo que la revisión encontró dudoso
// está en papelera-vaciar-dudas.test.ts. Sin ffmpeg: la base y los archivos se arman a mano (tests/fixtures/papelera.ts).
import fs from 'node:fs'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { purgeTrash } from '@paila/core/purge'
import { cuentaVaciar, elegidasDeEntrada, ORIGENES } from '@paila/shared/papelera-vaciar'
import type { OrigenPapelera } from '@paila/shared/types'
import { proponerPapelera } from '@paila/core/propuestas'
import { paraAplicar } from '@paila/core/aplicar'
import { Changes } from '@paila/core/changes'
import { leerRevision } from '@paila/core/revision'
import { Organizer } from '@paila/core/organizer'
import { T } from '../apps/paila/ui/src/VaciarPapelera.textos'
import { AHORA, papelera, type Papelera } from './fixtures/papelera'

let p: Papelera
const todas = new Set<OrigenPapelera>(ORIGENES)
beforeEach(() => { p = papelera() })
afterEach(() => p.cerrar())

/** La papelera de ejemplo: 3 reemplazos de NAPIA, 1 WAV pasado a FLAC, repetidos, temas sacados a mano y una limpieza de Espacio. */
function armar() {
  for (const k of [1, 2, 3]) p.reemplazo(k, `Biblioteca/Rodrigo/Tema ${k}.mp3`, `Biblioteca/Rodrigo/Tema ${k}.flac`, 'bandeja-1')
  p.reemplazo(4, 'Producciones/Mix.wav', 'Producciones/Mix.flac', null) // conversión sin pérdida: suena igual
  // la que queda suena igual (la misma huella); la de «Corazón» ya no está
  const queda = p.tema('Biblioteca/Gilda/Fuiste.flac', { md5: 'fuiste' }), perdida = p.tema('Biblioteca/Gilda/Corazón.flac', { missing: true, md5: 'corazon' })
  p.tanda(1, [{ rel: 'Viejos/Fuiste.mp3', kept: queda, md5: 'fuiste' }, { rel: 'Viejos/Fuiste (1).mp3', kept: queda, md5: 'fuiste' }, { rel: 'Viejos/Corazón.mp3', kept: perdida, md5: 'corazon' }])
  p.tema('Biblioteca/Otro/Igual.flac', { md5: 'misma-huella' })
  p.tanda(2, [{ rel: 'Sueltos/Igual.mp3', kept: null, md5: 'misma-huella' }, { rel: 'Sueltos/Único.mp3', kept: null }])
  const limpia = '_PAILA/papelera/2026-12-03_10-00-00_limpieza-7_qq7q/Fotos/tapa.jpg'
  p.escribir(limpia)
  p.db.prepare('INSERT INTO moves_log (batch_id, root_id, file_id, from_rel, to_rel, created_at) VALUES (7, 1, NULL, ?, ?, ?)').run('Fotos/tapa.jpg', limpia, AHORA)
}

describe('vaciar papelera: qué hay y qué se pierde', () => {
  it('cuenta lo que hay por de dónde vino', () => {
    armar()
    const c = cuentaVaciar(p.usage().folders, todas)
    expect(c.partes.map((x) => [x.origen, x.archivos])).toEqual([['reemplazos', 4], ['aMano', 2], ['repetidos', 3], ['resto', 1]])
    expect(c.archivos).toBe(10)
    expect(c.bytes).toBe(10_000)
  })

  it('lo irrecuperable: versiones reemplazadas, temas sin la copia que quedaba y sin otro igual; no el WAV pasado a FLAC', () => {
    armar()
    const c = cuentaVaciar(p.usage().folders, todas)
    expect(Object.fromEntries(c.partes.map((x) => [x.origen, x.sinOtraCopia]))).toEqual({ reemplazos: 3, aMano: 1, repetidos: 1, resto: 0 })
    expect(c.sinOtraCopia).toBe(5)
    // como el Historial: los 3 de la Bandeja son un renglón, la conversión otro, cada tanda de la papelera y la limpieza, uno
    expect(c.renglones).toBe(2 + 2 + 1)
    expect(c.deshacen).toBe(4 + 5 + 1)
  })

  it('de entrada solo se tilda lo que no pierde nada sin copia; sin nada irrecuperable, se tilda todo', () => {
    armar()
    expect([...elegidasDeEntrada(cuentaVaciar(p.usage().folders, todas).partes)]).toEqual(['resto'])
    // una papelera con solo repetidos que conservan su copia: vaciar sigue siendo un paso, sin aviso fuerte
    p.db.exec('DELETE FROM replacements; DELETE FROM trash_log; DELETE FROM moves_log')
    fs.rmSync(path.join(p.M, '_PAILA'), { recursive: true, force: true })
    p.tanda(5, [{ rel: 'Viejos/Otra.mp3', kept: p.tema('Biblioteca/Otra.flac', { md5: 'otra' }), md5: 'otra' }])
    const solo = cuentaVaciar(p.usage().folders, todas)
    expect(solo.sinOtraCopia).toBe(0)
    expect([...elegidasDeEntrada(solo.partes)]).toEqual(['repetidos'])
  })

  it('vaciar solo una parte: borra esas tandas y lo demás se sigue pudiendo deshacer', () => {
    armar()
    const c = cuentaVaciar(p.usage().folders, new Set<OrigenPapelera>(['repetidos', 'resto']))
    expect(c.sinOtraCopia).toBe(1) // la copia que quedaba de «Corazón» ya no está
    const r = purgeTrash(p.db, p.roots, c.keys)
    expect(r.deleted).toBe(4)
    expect(p.db.prepare('SELECT COUNT(*) AS n FROM replacements WHERE purged_at IS NULL').get()).toMatchObject({ n: 4 })
    expect(p.db.prepare('SELECT COUNT(*) AS n FROM trash_log WHERE purged_at IS NOT NULL').get()).toMatchObject({ n: 3 })
    expect(fs.existsSync(path.join(p.M, '_PAILA/papelera/2026-12-01_10-00-01_reemplazo-1_ab1c/Biblioteca/Rodrigo/Tema 1.mp3'))).toBe(true)
    expect(cuentaVaciar(p.usage().folders, todas).partes.map((x) => x.origen)).toEqual(['reemplazos', 'aMano'])
  })

  it('el caso del 08/12: 223 versiones reemplazadas por NAPIA; el aviso las cuenta y dice cuántos renglones del Historial se pierden', () => {
    for (let k = 1; k <= 223; k++) p.reemplazo(k, `Bajado/Tema ${k}.mp3`, `Bajado/Tema ${k}.flac`, `bandeja-${k <= 120 ? 1 : 2}`)
    const queda = p.tema('Biblioteca/Queda.flac', { md5: 'r' })
    p.tanda(1, Array.from({ length: 37 }, (_, i) => ({ rel: `Repetidos/R${i}.mp3`, kept: queda, md5: 'r' })))
    const partes = cuentaVaciar(p.usage().folders, todas).partes
    // al abrir el panel, las versiones suyas no vienen tildadas: hay que elegirlas a propósito
    const deEntrada = cuentaVaciar(p.usage().folders, elegidasDeEntrada(partes))
    expect(deEntrada.archivos).toBe(37)
    expect(deEntrada.sinOtraCopia).toBe(0)
    // si las tilda, el aviso fuerte las nombra y dice lo que va a ver en el Historial: 2 «Reemplazar todos» y la tanda de repetidos
    const todo = cuentaVaciar(p.usage().folders, todas)
    expect(todo.sinCopiaPor).toEqual([{ origen: 'reemplazos', n: 223 }])
    expect([todo.renglones, todo.deshacen]).toEqual([3, 260])
    expect(T.ojo(todo.sinOtraCopia)).toContain('223 archivos no tienen ninguna otra copia en tu música')
    expect(T.historial(todo.renglones, todo.deshacen)).toBe('**3 renglones del Historial** ya no van a poder traer de vuelta 260 archivos. Lo demás que se aplicó junto se puede deshacer igual.')
    const r = purgeTrash(p.db, p.roots, todo.keys)
    expect(r.deleted).toBe(260)
    expect(p.db.prepare('SELECT COUNT(*) AS n FROM replacements WHERE purged_at IS NOT NULL').get()).toMatchObject({ n: 223 })
  })
})

describe('«Borrar definitivo» al aplicar dice lo mismo', () => {
  it('marca lo que va a la papelera sin dejar otra copia igual: «Borrar las dos», una versión y sin huella; no el que deja la misma grabación', () => {
    const a = p.tema('Biblioteca/A.mp3', { md5: 'a' }), b = p.tema('Biblioteca/B.mp3', { md5: 'a' }), c = p.tema('Biblioteca/C.mp3')
    const v = p.tema('Biblioteca/Radio edit.mp3', { md5: 'v1' }), w = p.tema('Biblioteca/Extended.mp3', { md5: 'v2' })
    const s = p.tema('Biblioteca/Sin huella.mp3'), t = p.tema('Biblioteca/Sin huella 2.mp3')
    proponerPapelera(p.db, [{ id: a, kept: b }, { id: v, kept: w }, { id: s, kept: t }], 'Duplicados') // idioma-ok: el motivo de la tanda
    proponerPapelera(p.db, [{ id: c, kept: null }], 'Duplicados') // idioma-ok: el motivo de la tanda
    const lista = paraAplicar(p.db, new Changes(p.db, () => null, 'ffmpeg')).filter((x) => x.field === 'papelera')
    expect(lista.map((x) => [x.fileId, !!x.sinOtraCopia]).sort((x, y) => Number(x[0]) - Number(y[0]))).toEqual([[a, false], [c, true], [v, true], [s, true]])
    // Ordenar marca lo mismo (core/revision.ts)
    const rev = leerRevision(p.db, new Changes(p.db, () => null, 'ffmpeg'), new Organizer(p.db, () => p.M))
    const filas = Object.values(rev.grupos).flat().filter((f) => f.campo === 'papelera')
    expect(filas.map((f) => [f.fileId, !!f.sinOtraCopia]).sort((x, y) => Number(x[0]) - Number(y[0]))).toEqual([[a, false], [c, true], [v, true], [s, true]])
  })
})
