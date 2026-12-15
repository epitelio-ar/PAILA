// La huella acústica también corrige un nombre que está mal (el autor, 15/12), pero solo si lo que suena también está en lo que el
// tema ya dice (packages/core/official-huella.ts). Los casos salen de su biblioteca (bitácora docs/pruebas/2026-12-15-napia-1.1.6/huella.md).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { openDb } from '@paila/core/db'
import { OnlineCache } from '@paila/core/online/http'
import { officialFindings, printKey } from '@paila/core/official-findings'
import { cambiaAcentos, corregirPorHuella, parecido } from '@paila/core/official-huella'

const corr = (artist: string, title: string, gA: string, gT: string) => corregirPorHuella({ artist, title }, { artist: gA, title: gT })

describe('la huella corrige un nombre que está mal', () => {
  it('artista y título al revés: seguro', () => {
    expect(corr('Estoy Aqui', 'Shakira', 'Shakira', 'Estoy aquí')).toMatchObject({ por: 'cambiados', found: [
      { field: 'artist', to: 'Shakira', conf: 'alta' }, { field: 'title', to: 'Estoy aquí', conf: 'alta' }] })
  })
  it('el título trae «Artista - Título» y el artista es un canal: seguro', () => {
    expect(corr('PeloMusicGroup', 'MIRANDA! - YA LO SABIA', 'Miranda!', 'Ya lo sabía')).toMatchObject({ por: 'adentro', found: [{ field: 'artist', to: 'Miranda!' }, { field: 'title', to: 'Ya lo sabía' }] })
    expect(corr('CHARLIE DJ', 'EL ARRIERO DIVIDIDOS', 'Divididos', 'El arriero')?.por).toBe('adentro')
    // si la fuente le cambia un acento a lo tuyo, para mirar (la fuente escribe «Autómatico»)
    expect(corr('LatinHype', 'Maria Becerra - AUTOMÁTICO', 'María Becerra', 'Autómatico')?.found.map((f) => f.conf)).toEqual(['media', 'media'])
    expect(cambiaAcentos('Estoy Aqui', 'Estoy aquí')).toBe(false)
  })
  it('el mismo artista y el título mal escrito: para mirar', () => {
    expect(corr('La Renga', 'El Juicio Del Ganzo', 'La Renga', 'El juicio del ganso')).toMatchObject({ por: 'escrito', found: [{ field: 'title', to: 'El juicio del ganso', conf: 'media' }] })
    expect(corr('Las Pelotas', 'Hawai', 'Las Pelotas', 'Hawaii')?.por).toBe('escrito')
    expect(parecido('Hawai', 'Hawaii')).toBeGreaterThan(0.8)
  })
  it('si lo que suena no está en nada de lo que el tema dice, no propone nada (AcoustID se equivoca, o es el tema de al lado)', () => {
    expect(corr('Metallica', 'The Unforgiven', 'Duran Duran', 'The Reflex')).toBeNull()
    expect(corr('Led Zeppelin', 'Rock And Roll', 'Ayn Rand', 'Track 01')).toBeNull()
    expect(corr('Las Pastillas del Abuelo', 'La doctora', 'Las Pastillas del Abuelo', 'Amar y envejecer')).toBeNull()
    expect(corr('Shakira', 'Loba', 'Shakira', 'She Wolf')).toBeNull()
    expect(corr('Shakira', 'Te Aviso, Te Anuncio (Tango)', 'Shakira', 'Objection (Tango)')).toBeNull()
  })
  it('si ya coincide, nada', () => {
    expect(corr('Soda Stereo', 'De música ligera', 'Soda Stereo', 'De Música Ligera')).toBeNull()
  })
})

describe('en «Completar desde internet» (officialFindings)', () => {
  it('un tema con nombre que ninguna fuente confirmó: la huella guardada lo corrige; uno que no se respalda, no', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-huella-'))
    const db = openDb(path.join(dir, 'paila.db'))
    try {
      db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
      db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
      const tema = (id: number, artist: string, title: string, cp: string, gA: string, gT: string) => {
        db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, duration, artist, title, codec) VALUES (?, 1, ?, 1000, 1, 'musica', 'mp3', 200, ?, ?, 'mp3')").run(id, `${artist}/${title}.mp3`, artist, title)
        db.prepare("INSERT INTO analysis (file_id, version, src_size, src_mtime, analyzed_at, chromaprint) VALUES (?, 1, 1, 1, '', ?)").run(id, cp)
        new OnlineCache(db).put('acoustid', printKey(cp), 'ok', [{ score: 0.97, recordings: [{ source: 'acoustid', title: gT, credit: [{ name: gA, join: '' }], length: 201 }] }])
      }
      tema(1, 'La Renga', 'El Juicio Del Ganzo', 'AQA1', 'La Renga', 'El juicio del ganso')
      tema(2, 'Metallica', 'The Unforgiven', 'AQA2', 'Duran Duran', 'The Reflex')
      const f = officialFindings(db, [1, 2].map((id) => ({ ...(db.prepare('SELECT id, artist, title, duration FROM files WHERE id = ?').get(id) as { id: number; artist: string; title: string; duration: number }), hasPrint: true })))
      expect(f.get(1)).toEqual([expect.objectContaining({ field: 'title', to: 'El juicio del ganso', conf: 'media', sources: ['acoustid'] })])
      expect(f.get(2)).toBeUndefined()
    } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
