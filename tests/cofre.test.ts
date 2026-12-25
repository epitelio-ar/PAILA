// Las claves de internet cifradas con las funciones nuevas de Electron (core/datos/cofre.ts, pendiente C8b): lo guardado por
// la versión de antes se sigue abriendo, lo que el sistema pide volver a cifrar se vuelve a cifrar, y nada de PAILA ni de NAPIA
// usa ya las funciones que Electron 46 saca. Y nunca queda una clave escrita sin cifrar (E153, 22/12): sin cifrado no se guarda
// nada, y lo que había quedado sin cifrar sale del disco.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { abrir, abrirGuardado, cifraAlArrancar, guardarSellado, sellar, sePuedeCifrar, type CajaDelSistema, type LugarSellado } from '@paila/core/datos/cofre'
import { openDb } from '@paila/core/db'
import { borrarAjuste, guardarAjuste, hayAjuste, leerAjuste } from '@paila/core/datos/ajustes'

/** Una caja de mentira: «cifra» dando vuelta el texto. `noCifra`: dice que puede, pero cifrar falla. */
function caja(o: { puede?: boolean; reCifrar?: boolean; falla?: boolean; noCifra?: boolean } = {}): CajaDelSistema {
  return {
    isAsyncEncryptionAvailable: async () => o.puede ?? true,
    encryptStringAsync: async (t) => { if (o.noCifra) throw new Error('no cifra'); return Buffer.from([...t].reverse().join(''), 'utf8') },
    decryptStringAsync: async (b) => { if (o.falla) throw new Error('otra cuenta'); return { result: [...b.toString('utf8')].reverse().join(''), shouldReEncrypt: !!o.reCifrar } },
  }
}

describe('cofre de claves', () => {
  it('cifra y abre', async () => {
    const s = await sellar(caja(), 'abc123')
    expect(s?.startsWith('dpapi:')).toBe(true)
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
    expect(r.pidioCifrar).toBe(true)
    expect(await abrir(caja(), s)).toEqual({ valor: 'clave' }) // sin pedido, sin marca
  })
  it('sin cifrado del sistema no hay nada para guardar: sellar nunca devuelve el texto sin cifrar', async () => {
    for (const c of [caja({ puede: false }), caja({ noCifra: true }), { ...caja(), isAsyncEncryptionAvailable: async () => { throw new Error('x') } }]) {
      expect(await sellar(c, 'clave')).toBeNull()
    }
    // y lo que devuelve cuando sí cifra no lleva el texto
    for (const t of ['clave', 'plano:clave', '']) expect(await sellar(caja(), t)).toMatch(/^dpapi:/)
    expect(await sellar(caja(), 'plano:clave')).not.toContain('plano:')
  })
  it('lo que quedó sin cifrar de antes (plano:) se cifra si ahora se puede; si no, se pide sacarlo del disco', async () => {
    const r = await abrir(caja(), 'plano:clave')
    expect(r.valor).toBe('clave')
    expect(r.guardarDeNuevo?.startsWith('dpapi:')).toBe(true)
    expect(r.sacar).toBeUndefined()
    // sin cifrado (o si cifrar falla): vale en memoria por esta vez y no se vuelve a guardar
    for (const c of [caja({ puede: false }), caja({ noCifra: true })]) expect(await abrir(c, 'plano:clave')).toEqual({ valor: 'clave', sacar: true })
  })
  it('si el sistema pide volver a cifrar y no se puede, lo guardado queda como estaba (cifrado)', async () => {
    const s = await sellar(caja(), 'clave')
    expect(await abrir(caja({ reCifrar: true, noCifra: true }), s)).toEqual({ valor: 'clave', pidioCifrar: true }) // quien llama sabe que se pidió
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

describe('el cofre y el disco: una clave nunca queda escrita sin cifrar', () => {
  /** Un ajuste de la base (como las claves de PAILA: electron/ipc/online.ts). */
  const enLaBase = (db: ReturnType<typeof openDb>, k: string): LugarSellado => ({ leer: () => leerAjuste(db, k), guardar: (s) => guardarAjuste(db, k, s), sacar: () => borrarAjuste(db, k) })

  it('guardar: cifrada si se puede; si no, no se guarda y tampoco queda la de antes', async () => {
    const db = openDb(':memory:'), g = enLaBase(db, 'claves.prueba')
    expect(await guardarSellado(caja(), g, 'primera')).toBe(true)
    expect(leerAjuste(db, 'claves.prueba')).toMatch(/^dpapi:/)
    expect(leerAjuste(db, 'claves.prueba')).not.toContain('primera')
    // ahora el sistema no deja cifrar: la nueva vale en memoria (false) y en la base no queda ni la nueva ni la vieja
    expect(await guardarSellado(caja({ puede: false }), g, 'segunda')).toBe(false)
    expect(hayAjuste(db, 'claves.prueba')).toBe(false)
  })
  it('abrir: un «plano:» viejo sin poder cifrar sale de la base y vale en memoria', async () => {
    const db = openDb(':memory:'), g = enLaBase(db, 'claves.prueba')
    guardarAjuste(db, 'claves.prueba', 'plano:la-clave')
    expect(await abrirGuardado(caja({ puede: false }), g)).toEqual({ valor: 'la-clave', soloMemoria: true })
    expect(hayAjuste(db, 'claves.prueba')).toBe(false)
    // la próxima vez que se abre el programa ya no hay nada: hay que cargarla de nuevo
    expect(await abrirGuardado(caja({ puede: false }), g)).toEqual({ valor: null, soloMemoria: false })
  })
  it('abrir: un «plano:» viejo, si ahora se puede cifrar, queda cifrado en la base', async () => {
    const db = openDb(':memory:'), g = enLaBase(db, 'claves.prueba')
    guardarAjuste(db, 'claves.prueba', 'plano:la-clave')
    expect(await abrirGuardado(caja(), g)).toEqual({ valor: 'la-clave', soloMemoria: false })
    expect(leerAjuste(db, 'claves.prueba')).toMatch(/^dpapi:/)
    expect(leerAjuste(db, 'claves.prueba')).not.toContain('la-clave')
    expect(await abrirGuardado(caja(), g)).toEqual({ valor: 'la-clave', soloMemoria: false })
  })
  it('abrir: lo cifrado que no se puede abrir (otra cuenta) no se toca ni se borra', async () => {
    const db = openDb(':memory:'), g = enLaBase(db, 'claves.prueba')
    await guardarSellado(caja(), g, 'clave')
    const antes = leerAjuste(db, 'claves.prueba')
    expect(await abrirGuardado(caja({ falla: true }), g)).toEqual({ valor: null, soloMemoria: false })
    expect(leerAjuste(db, 'claves.prueba')).toBe(antes)
  })
  it('abrir: si no se pudo volver a guardar ni sacar (el disco no deja escribir), lo abierto vale igual; en PAILA, una clave que falla no corta las demás', async () => {
    const noEscribe = (guardado: string): LugarSellado => ({ leer: () => guardado, guardar: () => { throw new Error('solo lectura') }, sacar: () => { throw new Error('solo lectura') } })
    expect(await abrirGuardado(caja(), noEscribe('plano:la-clave'))).toEqual({ valor: 'la-clave', soloMemoria: false })
    expect(await abrirGuardado(caja({ puede: false }), noEscribe('plano:la-clave'))).toEqual({ valor: 'la-clave', soloMemoria: true })
    expect(await abrirGuardado(caja({ reCifrar: true }), noEscribe((await sellar(caja(), 'clave'))!))).toEqual({ valor: 'clave', soloMemoria: false })
    // PAILA abre sus claves de a una, cada una con su propio cuidado (electron/ipc/online.ts)
    const online = fs.readFileSync(path.join(__dirname, '..', 'apps/paila/electron/ipc/online.ts'), 'utf8')
    expect(online).toMatch(/for \(const s of SERVICIOS\) \{\n(\s+\/\/[^\n]*\n)*\s+try \{\n\s+const r = await abrirGuardado\(safeStorage, lugar\(K\[s\]\)\)/)
  })
  it('en Mac, al arrancar sin claves guardadas no se toca el Llavero (salía un cartel); con una, sí. En Windows, como siempre (25/12)', async () => {
    let veces = 0
    const c = (puede: boolean): CajaDelSistema => ({ ...caja({ puede }), isAsyncEncryptionAvailable: async () => { veces++; return puede } })
    expect(await cifraAlArrancar(c(false), [null, undefined, ''], 'darwin')).toBe(true)
    for (const vacio of [null, undefined]) expect(await abrirGuardado(c(false), { leer: () => vacio, guardar: () => {}, sacar: () => {} })).toEqual({ valor: null, soloMemoria: false })
    expect(veces).toBe(0)
    expect(await cifraAlArrancar(c(false), [null, 'dpapi:eA=='], 'darwin')).toBe(false)
    expect(await cifraAlArrancar(c(true), [null, 'dpapi:eA=='], 'darwin')).toBe(true)
    expect(await cifraAlArrancar(c(false), [null], 'win32')).toBe(false)
    expect(veces).toBe(3)
  })
  it('NAPIA abre el cofre después de «ready» (antes, Electron no abre nada y la clave se vería como ausente)', () => {
    // registerNapia corre antes de app.whenReady() (apps/napia/electron/main.ts): quien use safeStorage ahí tiene que esperarlo
    const dir = path.join(__dirname, '..', 'apps', 'napia', 'electron')
    const conCofre = fs.readdirSync(dir).filter((f) => /\.ts$/.test(f) && /\bsafeStorage\b/.test(fs.readFileSync(path.join(dir, f), 'utf8')))
    expect(conCofre).toContain('huellas.ts')
    for (const f of conCofre) expect(fs.readFileSync(path.join(dir, f), 'utf8'), f).toMatch(/app\.whenReady\(\)\.then\(|await app\.whenReady\(\)/)
  })
  it('nadie más que el cofre conoce la marca «plano:», y el cofre no la escribe', () => {
    const raiz = path.join(__dirname, '..')
    const hallados: string[] = []
    const recorrer = (d: string) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        if (e.name === 'node_modules' || e.name === 'out' || e.name === 'dist' || e.name.startsWith('.')) continue
        const f = path.join(d, e.name)
        if (e.isDirectory()) recorrer(f)
        else if (/\.(ts|tsx)$/.test(e.name) && /['"`]plano:/.test(fs.readFileSync(f, 'utf8'))) hallados.push(path.relative(raiz, f).replace(/\\/g, '/'))
      }
    }
    for (const d of ['apps', 'packages']) recorrer(path.join(raiz, d))
    expect(hallados).toEqual(['packages/core/datos/cofre.ts'])
    // en el cofre, la marca solo se usa para leer lo viejo: nunca se arma un texto que empiece con ella
    const cofre = fs.readFileSync(path.join(raiz, 'packages/core/datos/cofre.ts'), 'utf8')
    expect(cofre).not.toMatch(/PLANO\s*\+/)
    expect(cofre).not.toMatch(/\$\{PLANO\}/)
  })
})
