// La portada de NAPIA (Buscar con la caja vacía; rediseño del 30/12, D254): los números de las puertas son los mismos que dicen PAILA y el
// Historial, lo que no se puede saber no se inventa, y lo que llegó hace poco sale del Historial, cada tema una vez.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir() }, nativeImage: {} }))
import { openDb } from '@paila/core/db'
import { temasPorMejorar } from '@paila/core/por-mejorar'
import { dejarComoEsta } from '@paila/core/estado-dejar'
import { cuantosSuenanMal } from '@paila/core/sockseek/suenan-mal'
import { dirTapa, llegaronHacePoco } from '@paila/shared/napia-portada'
import type { EntradaHistorial } from '@paila/shared/napia'
import Portada, { type PortadaProps } from '../apps/napia/ui/src/Portada'
import { esUnLink } from '../apps/napia/ui/src/TraerLista'
import { seMira } from '../apps/napia/electron/tapas'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-portada-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const entrada = (id: string, mas: Partial<EntradaHistorial>): EntradaHistorial => ({
  id, tandaId: id, lista: id, reintento: false, inicio: '', fin: '', carpeta: null, total: 0, bajados: mas.llegaron?.length ?? 0, yaEstaban: 0, yaEnPaila: 0, noEncontrados: mas.faltan?.length ?? 0, noSePudieron: 0, sinTerminar: 0,
  cortada: false, problema: null, faltan: [], llegaron: [], ...mas,
})
const t = (artist: string, title: string) => ({ artist, title, path: `D:\\NAPIA\\${title}.mp3` })
const nada = () => {}
const base: PortadaProps = { bajada: null, tapa: null, historial: [], onBajando: nada, onPuerta: nada, onFaltan: nada, onSuenanMal: nada, onVerRastro: nada }
const ver = (mas: Partial<PortadaProps>) => renderToStaticMarkup(<Portada {...base} {...mas} />)

describe('«Llegaron hace poco»', () => {
  it('del más nuevo al más viejo, cada tema una vez aunque esté en dos listas, y hasta el tope', () => {
    const h = [entrada('b', { llegaron: [t('Virus', 'Uno'), t('Virus', 'Dos')] }), entrada('a', { llegaron: [t('virus', 'DOS'), t('Virus', 'Tres')] })]
    expect(llegaronHacePoco(h, 10).map((x) => [x.title, x.entrada])).toEqual([['Dos', 'b'], ['Uno', 'b'], ['Tres', 'a']])
    expect(llegaronHacePoco(h, 1)).toHaveLength(1)
  })
  it('lo buscado de otra forma lleva el nombre con que se pidió', () => {
    expect(llegaronHacePoco([entrada('a', { llegaron: [{ ...t('', 'virus uno'), origen: { artist: 'Virus', title: 'Uno' } }] })], 5)[0]).toMatchObject({ artist: 'Virus', title: 'Uno' })
  })
})

describe('las puertas', () => {
  it('sin nada, lo dicen; no hay tapas ni números inventados', () => {
    const html = ver({})
    expect(html).toContain('Nada pendiente')
    expect(html).not.toContain('Llegaron hace poco')
    expect(html.replace(/<[^>]+>/g, ' ')).not.toMatch(/\d/)
  })
  it('«Lo que no apareció» cuenta temas, no renglones: el mismo pedido dos veces es uno', () => {
    const f = { artist: 'Virus', title: 'Uno', estado: 'noEncontrado' as const, detalle: null }
    expect(ver({ historial: [entrada('x', { lista: 'Mi lista', faltan: [f] }), entrada('y', { lista: 'Mi lista', faltan: [f] })] })).toContain('1 de otras veces')
  })
  it('el renglón de lo que baja dice la misma cuenta que el menú', () => {
    const html = ver({ bajada: { tipo: 'bajando', llegaron: 3, total: 12, lista: 'Lista de la fiesta', nLista: 1, listas: 1, preparando: false } })
    expect(html).toContain('Bajando «Lista de la fiesta»')
    expect(html).toContain('Llegaron 3 de 12')
  })
})

describe('cuántos suenan mal', () => {
  it('es la cuenta de PAILA, sin lo que se dejó como está; sin base, no se dice', () => {
    const f = path.join(dir, 'paila.db'), db = openDb(f)
    const raiz = db.prepare("SELECT COUNT(*) AS n FROM files").get() as { n: number }
    expect(raiz.n).toBe(0)
    db.exec("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'x', 'x', 'D:\\'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'Musica', '')")
    for (const [id, nota] of [[1, 'D'], [2, 'F'], [3, 'A']] as const) {
      db.prepare("INSERT INTO files (id, root_id, rel_path, ext, size, mtime, kind, artist, title, duration) VALUES (?, 1, ?, 'mp3', 1, 1, 'musica', 'Virus', ?, 200)").run(id, `t${id}.mp3`, `T${id}`)
      db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, grade, flags) VALUES (?, 1, 1, 1, '', ?, ?)").run(id, nota, '')
    }
    expect(temasPorMejorar(db)).toHaveLength(2)
    dejarComoEsta(db, 'sonido', [2])
    db.close()
    expect(cuantosSuenanMal([f])).toBe(1)
    expect(cuantosSuenanMal([path.join(dir, 'no-esta.db')])).toBeNull()
  })
})

describe('las tapas y los links', () => {
  it('solo se mira música de un disco de esta compu: nunca una ruta de red ni otra cosa', () => {
    expect(seMira(process.platform === 'win32' ? 'D:\\NAPIA\\Uno.flac' : '/Users/ana/NAPIA/Uno.flac')).toBe(true)
    for (const f of ['\\\\otra\\carpeta\\uno.mp3', '//otra/carpeta/uno.mp3', 'uno.mp3', 'D:\\NAPIA\\napia.json', '']) expect(seMira(f), f).toBe(false)
    expect(new URL(dirTapa('D:\\Música\\Uno & dos #1.mp3')).searchParams.get('p')).toBe('D:\\Música\\Uno & dos #1.mp3')
  })
  it('un link pegado donde va la lista se reconoce; una lista, no', () => {
    for (const x of ['https://www.deezer.com/es/playlist/123', ' https://link.deezer.com/s/abc ', 'www.deezer.com/playlist/1']) expect(esUnLink(x), x).toBe(true)
    for (const x of ['Virus - Wadu Wadu', 'https://x.com/a\nVirus - Uno', '']) expect(esUnLink(x), x).toBe(false)
  })
})
