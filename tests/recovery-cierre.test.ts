// Lo que quedó a medias y no se va a arreglar solo se cierra «para revisar» (core/recovery.ts, recovery-cierre.ts): dice dónde quedó el original,
// la papelera no se lo lleva hasta «Entendido», y «Entendido» suelta solo lo que la persona vio. Y siempre hay una salida a mano, que no toca nada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openDb } from '@paila/core/db'
import { OpJournal, retenido } from '@paila/core/journal'
import { purgeTrash, trashUsage } from '@paila/core/purge'
import { dejarParaRevisar } from '@paila/core/recovery-cierre'
import { markSeen, recover, report } from '@paila/core/recovery'

let dir: string, M: string, db: ReturnType<typeof openDb>, esta: boolean
const at = (rel: string) => path.join(M, ...rel.split('/')), rootPath = () => (esta ? M : null)
const roots = () => [{ id: 1, path: M, available: true, rules: [] }]
const como = () => report(db, new Date(Date.now() + 1000).toISOString()).items
const terminar = async () => (await recover(db, { rootPath, ffmpeg: 'ffmpeg' })).items
const vaciar = () => purgeTrash(db, roots, trashUsage(db, roots).folders.map((f) => f.key))
/** Un reemplazo a medias: el original en la papelera. */
function aMedias(n: number, oldRel: string, newRel = oldRel) {
  const oldTrashRel = `_PAILA/papelera/2026-12-24_10-00-00_reemplazo-${n}_abcd/original-${n}.mp3`
  fs.mkdirSync(path.dirname(at(oldTrashRel)), { recursive: true }); fs.writeFileSync(at(oldTrashRel), `el original ${n}`)
  return { oldTrashRel, id: new OpJournal(db).begin({ op: 'reemplazo', rootId: 1, fileId: n, src: oldRel, dst: newRel, data: { replacementId: n, oldRel, oldTrashRel, newRel } }) }
}

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-cierre-')); M = path.join(dir, 'M'); esta = true
  fs.mkdirSync(M)
  db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')")
})
afterEach(() => { vi.restoreAllMocks(); db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

/** Que mover el original falle siempre así. */
const romper = (code: string) => {
  const real = fs.renameSync
  vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (!String(a).includes('original-')) return real(a, b); throw Object.assign(new Error(`${code}: raw, rename`), { code, syscall: 'rename', path: String(a), dest: String(b) }) })
}

/** Termina hasta que se cierra: cuántas veces hizo falta y el aviso que quedó. */
const hastaCerrar = async () => { for (let veces = 1; ; veces++) { const is = await terminar(); if (veces > 5 || !is.some((i) => i.result === 'sin-terminar')) return { veces, is } } }

describe('lo que no se va a arreglar solo', () => {
  it.each([['EIO', /puede estar fallando/, 3], ['ENOENT', /ya no está/, 3], ['EROFS', /protegido/, 1]] as const)('%s: se cierra, dice dónde está el original, y vaciar no se lo lleva hasta «Entendido»', async (code, frase, cuantas) => {
    const { id, oldTrashRel } = aMedias(1, 'a.mp3')
    romper(code)
    const { veces, is: [i] } = await hastaCerrar()
    expect(veces).toBe(cuantas)
    expect(i).toMatchObject({ id, result: 'revisar', message: expect.stringMatching(frase) })
    expect(i.message).toContain(`El original está en ${oldTrashRel}`)
    expect(i.message).not.toMatch(/raw|rename/)
    expect(vaciar()).toMatchObject({ deleted: 0, kept: [{ why: expect.stringMatching(/aviso de Inicio/) }] })
    markSeen(db, [id])
    expect(vaciar()).toMatchObject({ deleted: 1 })
  })

  it.skipIf(process.platform !== 'win32')('un nombre que Windows no acepta: se cierra, y el tema deja de estar frenado', async () => {
    const { oldTrashRel } = aMedias(1, 'Banda - Tema<.mp3')
    expect((await terminar())[0]).toMatchObject({ result: 'revisar', message: expect.stringMatching(/un signo que no se puede usar/) })
    expect(retenido(db, rootPath).tema(1)).toBeNull()
    expect(fs.existsSync(at(oldTrashRel))).toBe(true)
  })

  it.each(['EPERM', 'EIO', 'ENETUNREACH', 'EXYZ'])('%s un instante (el antivirus, la red, un cable): se confirma antes de cerrar, y si pasa lo termina sola', async (code) => {
    aMedias(1, 'a.mp3'); romper(code)
    expect([(await terminar())[0].result, (await terminar())[0].result]).toEqual(['sin-terminar', 'sin-terminar'])
    vi.restoreAllMocks()
    expect((await terminar())[0].result).toBe('vuelto-atras')
    expect(fs.readFileSync(at('a.mp3'), 'utf8')).toBe('el original 1')
  })

  it('si el disco se fue en el medio, no se cierra: falta el disco', async () => {
    aMedias(1, 'a.mp3')
    const real = fs.renameSync
    vi.spyOn(fs, 'renameSync').mockImplementation((a, b) => { if (!String(a).includes('original-')) return real(a, b); esta = false; throw Object.assign(new Error('EIO'), { code: 'EIO', syscall: 'rename' }) })
    expect((await terminar())[0].result).toBe('pendiente')
    vi.restoreAllMocks(); esta = true
    expect((await terminar())[0].result).toBe('vuelto-atras')
    expect(fs.readFileSync(at('a.mp3'), 'utf8')).toBe('el original 1')
  })
})

it('reemplazo a otra extensión con el lugar del viejo ocupado: dice dónde está el original y no pisa nada', async () => {
  const { oldTrashRel } = aMedias(1, 'a.mp3', 'a.flac')
  fs.writeFileSync(at('a.mp3'), 'de la persona')
  const [i] = await terminar()
  expect(i).toMatchObject({ result: 'revisar', message: expect.stringMatching(/hay otro archivo/) })
  expect(i.message).toContain(`El original está entero en ${oldTrashRel}`)
  expect(fs.readFileSync(at('a.mp3'), 'utf8')).toBe('de la persona')
})

it('«Entendido» suelta solo lo que mostró ese aviso: lo que se cerró después sigue a la vista y cuidado', async () => {
  romper('EIO')
  const uno = aMedias(1, 'a.mp3')
  const vistos = (await hastaCerrar()).is.map((i) => i.id)
  const dos = aMedias(2, 'b.mp3')
  await hastaCerrar()
  markSeen(db, vistos)
  expect(como().map((i) => i.id)).toEqual([dos.id])
  expect(vaciar()).toMatchObject({ deleted: 1, kept: [{}] })
  expect([uno, dos].map((x) => fs.existsSync(at(x.oldTrashRel)))).toEqual([false, true])
})

describe('«Dejar para revisar»', () => {
  it('cierra solo ese, no toca ningún archivo, dice dónde quedó y lo sigue cuidando', async () => {
    const uno = aMedias(1, 'a.mp3'), dos = aMedias(2, 'b.mp3')
    romper('EBUSY')
    expect((await terminar()).map((i) => i.result)).toEqual(['sin-terminar', 'sin-terminar'])
    const antes = fs.readdirSync(M, { recursive: true })
    dejarParaRevisar(db, [uno.id], rootPath)
    expect(como().map((i) => [i.id, i.result])).toEqual([[uno.id, 'revisar'], [dos.id, 'sin-terminar']])
    expect(como()[0].message).toContain(uno.oldTrashRel)
    expect(fs.readdirSync(M, { recursive: true })).toEqual(antes)
    expect([retenido(db, rootPath).tema(1), retenido(db, rootPath).tema(2)]).toEqual([null, dos.id])
    vi.restoreAllMocks()
    expect(vaciar()).toMatchObject({ deleted: 0 })
    await terminar() // no lo termina a escondidas
    expect([fs.existsSync(at('a.mp3')), fs.existsSync(at('b.mp3'))]).toEqual([false, true])
  })

  it('con el disco que no va a volver también se puede, y dice qué buscar si vuelve', () => {
    const uno = aMedias(1, 'a.mp3')
    esta = false
    expect(como()[0].result).toBe('pendiente')
    dejarParaRevisar(db, [uno.id], rootPath)
    expect(como()[0]).toMatchObject({ result: 'revisar', message: expect.stringContaining(`Cuando conectes el disco, buscalo en ${uno.oldTrashRel}`) })
  })
})
