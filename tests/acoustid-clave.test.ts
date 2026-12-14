// La clave personal de AcoustID (core/online/acoustid.ts): desde el 1/1/2027 AcoustID la pide en cada búsqueda (si falta,
// contesta el error 21). Antes de esa fecha nada cambia; después, sin la clave no se le pregunta y las pantallas avisan. Las
// claves van en cabeceras, no en la dirección (https://acoustid.org/webservice, consultado el 13/12/2026).
import { describe, expect, it } from 'vitest'
import { AcoustId, FECHA_CLAVE_USUARIO, FaltaClaveUsuario, claveParaBuscar, faltaClaveUsuario } from '@paila/core/online/acoustid'
import { AcoustId as DesdeSources } from '@paila/core/online/sources'
import { KeyError, OnlineCache, type FetchFn } from '@paila/core/online/http'
import { Fila } from '@paila/core/online/motor'
import { openDb } from '@paila/core/db'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const antes = Date.parse('2026-12-31T23:00:00Z'), despues = Date.parse('2027-01-01T00:00:01Z')

describe('cuándo hace falta la clave personal', () => {
  it('antes del 1/1/2027 avisa que va a hacer falta; después, falta; con la clave o sin AcoustID, nada', () => {
    expect(FECHA_CLAVE_USUARIO).toBe(Date.parse('2027-01-01T00:00:00Z'))
    expect(faltaClaveUsuario('app', null, antes)).toBe('pronto')
    expect(faltaClaveUsuario('app', null, despues)).toBe('ya')
    expect(faltaClaveUsuario('app', 'mia', despues)).toBeNull()
    expect(faltaClaveUsuario(null, null, despues)).toBeNull()
  })
  it('sin romper nada antes: hasta fin de año se busca con la de aplicación sola; después, solo con la personal', () => {
    expect(claveParaBuscar('app', null, antes)).toBe('app')
    expect(claveParaBuscar('app', null, despues)).toBeNull()
    expect(claveParaBuscar('app', 'mia', despues)).toEqual({ app: 'app', usuario: 'mia' })
    expect(claveParaBuscar(null, 'mia', despues)).toBeNull()
  })
})

describe('los pedidos a AcoustID', () => {
  const pedido = (respuesta: unknown) => {
    const vistos: { url: string; headers: Record<string, string>; body: string }[] = []
    const fetchFn: FetchFn = async (url, init) => { vistos.push({ url, headers: init?.headers ?? {}, body: String(init?.body ?? '') }); return { ok: true, status: 200, json: async () => respuesta } }
    return { vistos, fetchFn }
  }
  it('las claves van en cabeceras; la personal, solo si está; nunca en la dirección', async () => {
    const { vistos, fetchFn } = pedido({ status: 'ok', results: [] })
    await new AcoustId({ app: 'APP1', usuario: 'USR1' }, 't', fetchFn, 0).lookup('huella', 200)
    await new AcoustId('APP1', 't', fetchFn, 0).test()
    expect(vistos[0].headers['Acoustid-App-Key']).toBe('APP1')
    expect(vistos[0].headers['Acoustid-User-Key']).toBe('USR1')
    expect(vistos[1].headers['Acoustid-User-Key']).toBeUndefined()
    for (const v of vistos) expect(v.url).not.toMatch(/APP1|USR1/)
    expect(DesdeSources).toBe(AcoustId) // sources.ts la sigue ofreciendo
  })
  it('el error 21 dice que falta la clave personal y dónde cargarla; corta la fuente como una clave mala', async () => {
    const { fetchFn } = pedido({ status: 'error', error: { code: 21, message: 'user_key_required' } })
    const ac = new AcoustId('APP1', 't', fetchFn, 0)
    const e = await ac.lookup('huella', 200).catch((x: unknown) => x)
    expect(e).toBeInstanceOf(FaltaClaveUsuario)
    expect(e).toBeInstanceOf(KeyError)
    expect((e as Error).message).toMatch(/clave personal.*Configuración/)
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-acoustid-')), db = openDb(path.join(dir, 'paila.db'))
    try {
      const carril = { done: 0, total: 2 }
      const fila = new Fila(carril, { cache: new OnlineCache(db), tablero: { done: 0, total: 2, current: '' }, avisar: () => {} })
      await fila.correr([1, 2].map((i) => ({ area: 'acoustid' as const, key: `h${i}`, label: 'x', ask: () => ac.lookup('huella', 200) })), undefined, 1)
      expect(carril).toMatchObject({ clave: true, done: 0 })
      expect(db.prepare("SELECT COUNT(*) AS n FROM online_cache WHERE source = 'acoustid'").get()).toEqual({ n: 0 }) // no queda guardado como «no lo conoce»
    } finally { db.close(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
  it('una clave personal que no anda se distingue de la de aplicación', async () => {
    const mala = pedido({ status: 'error', error: { code: 4, message: 'invalid user API key' } })
    await expect(new AcoustId({ app: 'A', usuario: 'U' }, 't', mala.fetchFn, 0).test()).rejects.toThrow(/clave personal/)
    const app = pedido({ status: 'error', error: { code: 4, message: 'invalid API key' } })
    await expect(new AcoustId('A', 't', app.fetchFn, 0).test()).rejects.toThrow(/clave de aplicación/)
  })
})
