// Las claves de internet cifradas con las funciones nuevas de Electron (core/datos/cofre.ts, pendiente C8b): lo guardado por
// la versión de antes se sigue abriendo, lo que el sistema pide volver a cifrar se vuelve a cifrar, y nada de PAILA ni de NAPIA
// usa ya las funciones que Electron 46 saca.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { abrir, sellar, sePuedeCifrar, type CajaDelSistema } from '@paila/core/datos/cofre'

/** Una caja de mentira: «cifra» dando vuelta el texto. */
function caja(o: { puede?: boolean; reCifrar?: boolean; falla?: boolean } = {}): CajaDelSistema {
  return {
    isAsyncEncryptionAvailable: async () => o.puede ?? true,
    encryptStringAsync: async (t) => Buffer.from([...t].reverse().join(''), 'utf8'),
    decryptStringAsync: async (b) => { if (o.falla) throw new Error('otra cuenta'); return { result: [...b.toString('utf8')].reverse().join(''), shouldReEncrypt: !!o.reCifrar } },
  }
}

describe('cofre de claves', () => {
  it('cifra y abre', async () => {
    const s = await sellar(caja(), 'abc123')
    expect(s.startsWith('dpapi:')).toBe(true)
    expect(s).not.toContain('abc123')
    expect(await abrir(caja(), s)).toEqual({ valor: 'abc123' })
  })
  it('lo guardado por la versión de antes (dpapi:<base64>) se abre igual', async () => {
    const viejo = 'dpapi:' + Buffer.from('321cba', 'utf8').toString('base64')
    expect((await abrir(caja(), viejo)).valor).toBe('abc123')
  })
  it('si el sistema pide volver a cifrar, devuelve cómo guardarla de nuevo', async () => {
    const s = await sellar(caja(), 'clave')
    const r = await abrir(caja({ reCifrar: true }), s)
    expect(r.valor).toBe('clave')
    expect(r.guardarDeNuevo?.startsWith('dpapi:')).toBe(true)
  })
  it('sin cifrado del sistema queda tal cual, y se cifra cuando se puede', async () => {
    const s = await sellar(caja({ puede: false }), 'clave')
    expect(s).toBe('plano:clave')
    expect(await abrir(caja({ puede: false }), s)).toEqual({ valor: 'clave' })
    const r = await abrir(caja(), s)
    expect(r.valor).toBe('clave')
    expect(r.guardarDeNuevo?.startsWith('dpapi:')).toBe(true)
  })
  it('lo que no se puede abrir (otra cuenta, roto o sin marca) es como no tener clave', async () => {
    expect((await abrir(caja({ falla: true }), 'dpapi:AAAA')).valor).toBeNull()
    expect((await abrir(caja(), 'cualquiera')).valor).toBeNull()
    expect((await abrir(caja(), null)).valor).toBeNull()
  })
  it('si la caja falla al preguntar, no se cifra', async () => {
    expect(await sePuedeCifrar({ ...caja(), isAsyncEncryptionAvailable: async () => { throw new Error('x') } })).toBe(false)
  })
  it('ni PAILA ni NAPIA usan las funciones de safeStorage que Electron 46 saca', () => {
    const malas = /safeStorage\.(encryptString|decryptString|isEncryptionAvailable)\b/
    const raiz = path.join(__dirname, '..')
    const hallados: string[] = []
    const recorrer = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === 'out' || e.name === 'dist' || e.name.startsWith('.')) continue
        const f = path.join(d, e.name)
        if (e.isDirectory()) recorrer(f)
        else if (/\.(ts|tsx)$/.test(e.name) && malas.test(fs.readFileSync(f, 'utf8'))) hallados.push(path.relative(raiz, f))
      }
    }
    for (const d of ['apps', 'packages']) recorrer(path.join(raiz, d))
    expect(hallados).toEqual([])
  })
})
