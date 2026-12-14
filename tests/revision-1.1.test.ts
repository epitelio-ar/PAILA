// Revisión de código antes de la 1.1 (docs/pruebas/2026-12-13-revision-codigo-1.1.md, hallazgos G1 y M2): «Borrar definitivo» busca las
// carpetas de la papelera por el número de la tanda («_limpieza-1_», «_tanda-1_»). Ese número sale de la base, y la papelera vive en
// el disco de la música: con otra base (la portable y la instalada, una base restaurada de un respaldo, otra compu con el mismo
// disco) el número se repite, y «Borrar definitivo» se lleva también la carpeta de la otra base, que nadie eligió borrar.
// Arreglado el 13/12: cada operación devuelve el nombre exacto de la carpeta que creó y «Borrar definitivo» borra solo esa
// (core/purge.ts, purgeCarpetas). Solo archivos sintéticos.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'
import { Space } from '@paila/core/space'
import { purgeCarpetas } from '@paila/core/purge'
import { restosSinMusica } from '@paila/core/restos-organizar'
import { makeZip } from '@paila/core/zip'

const dirs: string[] = []
afterAll(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }) })

describe('Borrar definitivo no toca la papelera de otra base', () => {
  it('una carpeta «_limpieza-1_» que dejó otra base en el mismo disco queda donde estaba', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-rev11-'))
    dirs.push(dir)
    const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
    fs.mkdirSync(M('Descargas'), { recursive: true })
    fs.writeFileSync(M('Descargas/basura.tmp'), 'temporal')
    // lo que otra base (la portable, o esta misma antes de restaurar un respaldo) mandó a la papelera hace un mes, con su tanda 1
    const vieja = M('_PAILA/papelera/2026-11-01_10-00-00_limpieza-1_abcd/Fotos/recital.jpg')
    fs.mkdirSync(path.dirname(vieja), { recursive: true })
    fs.writeFileSync(vieja, 'una foto que quedó en la papelera')

    const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
    await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
    const space = new Space(lib.db, () => lib.roots())
    const r = await space.trashFiles([{ rootId: lib.roots()[0].id, rel: 'Descargas/basura.tmp' }])
    expect(r.batchId).toBe(1) // base nueva: la primera tanda es la 1, como la de la otra base

    // lo que hace ipc/aplicar.ts con «Borrar definitivo»: las carpetas exactas de este Aplicar (core/aplicar.ts, papeleraCarpetas)
    const p = purgeCarpetas(lib.db, () => lib.roots(), r.carpetas ?? [])
    lib.close()
    expect(p).toMatchObject({ deleted: 1, folders: 1, failed: [] }) // lo de este Aplicar sí se borró
    expect(fs.existsSync(M('Descargas/basura.tmp'))).toBe(false)
    expect(fs.existsSync(vieja)).toBe(true) // lo de la otra base, intacto
  })
})

// Hallazgo M2: después de Organizar, todo lo que no tenía extensión de audio en la carpeta vieja se sumaba a lo que vas a aplicar
// como «no es música» (core/restos-organizar.ts): también un ZIP con un disco adentro que todavía no abriste. Arreglado el 13/12.
describe('Los restos de Organizar', () => {
  it('un ZIP sin abrir que quedó en la carpeta vieja no se propone para la papelera como «no es música»', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-rev11-'))
    dirs.push(dir)
    const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
    fs.mkdirSync(M('Descargas/Disco'), { recursive: true })
    fs.writeFileSync(M('Descargas/Disco/Thumbs.db'), 'miniaturas')
    fs.writeFileSync(M('Descargas/Disco/Otro disco.zip'), makeZip([{ name: '01 - Tema.mp3', data: Buffer.from('un tema') }]))
    const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
    await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
    const rootId = lib.roots()[0].id
    // los temas de «Descargas/Disco» ya se movieron a su lugar: en la carpeta vieja quedó esto
    const restos = restosSinMusica(lib.db, () => M(), [{ rootId, from: 'Descargas/Disco/01 - Tema.mp3' }]).map((r) => r.rel)
    lib.close()
    // arreglado el 13/12: un comprimido cuenta como música (puede tener un disco adentro) y su carpeta no se toca
    expect(restos).not.toContain('Descargas/Disco/Otro disco.zip')
    expect(restos).toEqual([])
  })
})
