// Un escaneo no se rompe porque una ruta ya sea de una fila que no se lista (la papelera, una carpeta excluida). La ruta es única
// en la base: si un tema desaparecido «volvía» justo a ese lugar (mismo nombre y tamaño), reconectarlo chocaba con esa fila y el
// escaneo entero terminaba en error, todas las veces (revisión del 25/12). Ahora ahí no se reconecta a nadie: el archivo se anota
// en la fila que ya tiene esa ruta, que es lo que el escaneo hace desde siempre con un archivo nuevo en ese lugar; el otro tema
// queda como desaparecido, con su historia, y la fila de la papelera sigue en la papelera.
// El estado se arma a mano en la base: la papelera de hoy guarda sus filas en `_PAILA/papelera/…`, donde el escaneo no entra.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { Library } from '@paila/core/library'
import { findFfprobe } from '@paila/core/probe'

let dir: string, lib: Library
const M = (rel = '') => path.join(dir, 'M', ...rel.split('/').filter(Boolean))
const poner = (rel: string, texto: string) => { fs.mkdirSync(path.dirname(M(rel)), { recursive: true }); fs.writeFileSync(M(rel), texto) }
const filas = () => Object.fromEntries((lib.db.prepare('SELECT id, rel_path AS rel, missing_at IS NOT NULL AS falta, trashed_at IS NOT NULL AS papelera FROM files').all() as { id: number; rel: string; falta: number; papelera: number }[]).map((r) => [quien[r.id], `${r.rel}${r.falta ? ' FALTA' : ''}${r.papelera ? ' PAPELERA' : ''}`]))
const quien: Record<number, string> = {}
const id = (nombre: string) => Number(Object.keys(quien).find((k) => quien[Number(k)] === nombre))

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-ocupada-'))
  poner('Rock/tema.mp3', 'un tema'); poner('Pop/tema.mp3', 'otro tema, con otro tamaño'); poner('Jazz/tema.mp3', 'y un tercero, distinto')
  lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  await lib.addRoot(M(), [{ rel: '', kind: 'musica' }])
  await lib.scan()
  for (const r of lib.db.prepare('SELECT id, rel_path AS rel FROM files').all() as { id: number; rel: string }[]) quien[r.id] = r.rel.split('/')[0].toLowerCase()
}, 60_000)
afterAll(() => { lib.close(); fs.rmSync(dir, { recursive: true, force: true }) })

it('un tema movido a mano al lugar de una fila de la papelera: el escaneo termina bien, y ninguna de las dos filas pierde lo suyo', async () => {
  // el tema de Rock está en la papelera y su fila conserva la ruta `Viejo/tema.mp3`; el de Pop se mueve a mano justo ahí
  lib.db.prepare("UPDATE files SET trashed_at = 'ayer', rel_path = 'Viejo/tema.mp3' WHERE id = ?").run(id('rock'))
  fs.rmSync(M('Rock/tema.mp3'))
  fs.mkdirSync(M('Viejo')); fs.renameSync(M('Pop/tema.mp3'), M('Viejo/tema.mp3'))
  for (let i = 0; i < 2; i++) {
    const s = await lib.scan()
    expect([s.outcome, s.phase]).toEqual(['ok', expect.not.stringMatching(/UNIQUE|Error/)])
  }
  expect(filas()).toEqual({
    rock: 'Viejo/tema.mp3 PAPELERA', // sigue en la papelera, con su ruta: se puede restaurar
    pop: 'Pop/tema.mp3 FALTA', // desaparecido, con su historia; no se pisó con el otro
    jazz: 'Jazz/tema.mp3',
  })
})

it('cuando la ruta queda libre (la fila de la papelera está en otro lugar), el desaparecido se reconecta con su archivo como siempre', async () => {
  lib.db.prepare("UPDATE files SET rel_path = '_PAILA/papelera/x/Rock/tema.mp3' WHERE id = ?").run(id('rock'))
  const s = await lib.scan()
  expect(s.outcome).toBe('ok')
  expect(filas()).toEqual({ rock: '_PAILA/papelera/x/Rock/tema.mp3 PAPELERA', pop: 'Viejo/tema.mp3', jazz: 'Jazz/tema.mp3' })
})
