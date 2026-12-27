// Un acento que ya estaba en tu texto lo mira la persona (packages/core/acentos.ts), venga la propuesta de donde venga: el recorrido
// del 26/12 mostró «El Día Llegará» → «El Dìa Llegarà» ya tildado. Todo pasa por la salida única, officialFindings.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cambiaAcentos, cuidarAcentos } from '@paila/core/acentos'
import { openDb, type Db } from '@paila/core/db'
import { OnlineCache } from '@paila/core/online/http'
import { officialFindings, printKey, recKey } from '@paila/core/official-findings'

let dir = '', db: Db, n = 0
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-acentos-')); db = openDb(path.join(dir, 'paila.db')) })
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

type Quien = { artist: string; title: string }
/** Lo que se propone para un tema, según lo que contestó Deezer (o lo que reconoció la huella). */
function propone(mio: Quien, fuente: Quien, por: 'deezer' | 'huella' = 'deezer') {
  const cache = new OnlineCache(db), id = ++n, cp = `huella-${id}`
  if (por === 'deezer') cache.put('deezer', recKey(mio.artist, mio.title), 'ok', [{ source: 'deezer', title: fuente.title, credit: [{ name: fuente.artist, join: '' }], length: 200 }])
  else cache.put('acoustid', printKey(cp), 'ok', [{ score: 0.99, recordings: [{ source: 'acoustid', title: fuente.title, credit: [{ name: fuente.artist, join: '' }], length: 201 }] }])
  return (officialFindings(db, [{ id, ...mio, duration: 200, chromaprint: por === 'huella' ? cp : null }]).get(id) ?? []).map((f) => [f.field, f.to, f.conf])
}

describe('un acento que ya estaba lo mira la persona', () => {
  it('en el título', () => {
    expect(propone({ artist: 'Banda', title: 'El Día Llegará' }, { artist: 'Banda', title: 'El Dìa Llegarà' })).toEqual([['title', 'El Dìa Llegarà', 'media']])
  })
  it('agregar el que falta sigue siendo seguro', () => {
    expect(propone({ artist: 'Banda', title: 'El Dia Llegara' }, { artist: 'Banda', title: 'El Día Llegará' })).toEqual([['title', 'El Día Llegará', 'alta']])
  })
  it('cada dato contra el suyo: «Él» en el título no frena el arreglo del artista', () => {
    const f = [{ field: 'artist' as const, to: 'Tu Papá', conf: 'alta' as const, sources: ['deezer'] }]
    expect(cuidarAcentos({ artist: 'Tu Papa', title: 'Tú y Yo' }, f)).toEqual(f)
    expect(cuidarAcentos({ artist: 'Tú Papa', title: 'Otra' }, f)[0].conf).toBe('media')
  })
  it('un título cortado se completa sin tocar los acentos que ya tenía', () => {
    for (const fuente of ['El Dìa Llegarà Cuando Menos Lo Esperes', 'El Dia Llegara Cuando Menos Lo Esperes']) {
      expect(propone({ artist: 'Banda', title: 'El Día Llegará Cuando Menos Lo' }, { artist: 'Banda', title: fuente })).toEqual([['title', 'El Día Llegará Cuando Menos Lo Esperes', 'alta']])
    }
  })
  it('lo que reconoce la huella con el artista y el título cambiados de lugar va junto: los dos para mirar', () => {
    expect(propone({ artist: 'Mi Tema', title: 'Josè Banda' }, { artist: 'José Banda', title: 'Mi Tema' }, 'huella').map((f) => f[2])).toEqual(['media', 'media'])
    expect(propone({ artist: 'LatinHype', title: 'Maria Becerra - AUTOMÁTICO' }, { artist: 'María Becerra', title: 'Autómatico' }, 'huella').map((f) => f[2])).toEqual(['media', 'media'])
    expect(propone({ artist: 'Estoy Aqui', title: 'Shakira' }, { artist: 'Shakira', title: 'Estoy aquí' }, 'huella').map((f) => f[2])).toEqual(['alta', 'alta'])
  })
  it('palabra por palabra: un nombre completado, letras que no son acentos, y mayúsculas', () => {
    expect(cambiaAcentos('Josè', 'José Larralde')).toBe(true)
    expect(cambiaAcentos('Año Nuevo', 'Ano Nuevo')).toBe(true)
    expect(cambiaAcentos('BEYONCÉ', 'Beyoncé')).toBe(false)
    expect(cambiaAcentos('Jose', 'José Larralde')).toBe(false)
    expect(cambiaAcentos('Los Redondos', 'Patricio Rey y sus Redonditos de Ricota')).toBe(false)
  })
})
