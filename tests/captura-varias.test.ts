// Varias fotos en una sola apertura (scripts/captura-varias.ts): el guion se controla antes de abrir, los pasos van en orden sobre la
// misma app, y si uno falla, se cuelga o la app se cierra, dice cuál. Siempre la mata al terminar. Los frenos (los datos de verdad, escribir
// sin decir sobre qué) y lo que el guion no puede confundir. Con una app y una pantalla de mentira: no abre nada.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { capturarVarias, revisarPasos } from '../scripts/captura-varias'
import { ambienteCaptura, ambienteDeUnaFoto, capturar, guion } from '../scripts/captura.mjs'
import { puertoLibre, type abrirApp, type App } from '../scripts/conducir'

const dirs: string[] = []
const nueva = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-varias-')); dirs.push(d); return d }
afterEach(() => { vi.restoreAllMocks(); for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

/** Una app de mentira: `alCorrer` decide qué pasa con el guion de cada paso (lo demás que se le pregunta a la ventana contesta igual). */
function mundo(alCorrer: (js: string) => unknown = () => 0) {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  const e = { aperturas: [] as Parameters<typeof abrirApp>[], cerradas: 0, matadas: 0, fotos: [] as string[], morir: () => {} }
  const abrir = (async (...a: Parameters<typeof abrirApp>) => {
    e.aperturas.push(a)
    return {
      js: async (s: string) => (s.startsWith('(async') ? alCorrer(s) : 'igual'),
      captura: async (f: string) => { fs.writeFileSync(f, 'png'); e.fotos.push(path.basename(f)) },
      cerrar: async () => { e.cerradas++ }, matar: () => { e.matadas++ },
      terminado: new Promise((r) => { e.morir = () => r(1) }), consola: ['error: algo de la interfaz'],
    } as unknown as App
  }) as typeof abrirApp
  return { e, abrir }
}
const PASOS = [{ foto: 'uno', pantalla: 'Inicio' }, { js: 'preparar()' }, { foto: 'dos', js: 'tocar()' }]

describe('varias fotos en una apertura', () => {
  it('una sola apertura, los pasos en orden, solo mirar, y al final se mata (cerrándola podría preguntar en la pantalla)', async () => {
    const m = mundo(), datos = nueva(), salida = nueva()
    const fotos = await capturarVarias({ pasos: PASOS, datos, salida, espera: 0, abrir: m.abrir })
    expect(m.e.aperturas).toHaveLength(1)
    expect(m.e.aperturas[0][0]).toBe(datos)
    expect(m.e.aperturas[0][1]).toMatchObject({ soloLectura: true, env: { PAILA_SIN_ESCANEO_AL_ABRIR: '1' } })
    // también en PAILA: el guion puede abrir una NAPIA desde ahí
    expect(m.e.aperturas[0][1]!.env).toMatchObject({ NAPIA_OCULTA: '1', NAPIA_SOCKSEEK_FALSO: expect.stringMatching(/sockseek-falso\.mjs$/) })
    expect(fotos.map((f) => path.basename(f))).toEqual(['uno.png', 'dos.png'])
    expect([m.e.cerradas, m.e.matadas]).toEqual([0, 1])
  })

  it('NAPIA: con el sockseek de mentira; --escribir saca el solo mirar', async () => {
    vi.stubEnv('NAPIA_SOCKSEEK_FALSO', '')
    const m = mundo()
    await capturarVarias({ pasos: PASOS, datos: nueva(), salida: nueva(), espera: 0, napia: true, escribir: true, abrir: m.abrir })
    vi.unstubAllEnvs()
    expect(m.e.aperturas[0][1]).toMatchObject({ napia: true, soloLectura: false })
    expect(m.e.aperturas[0][1]!.env!.NAPIA_SOCKSEEK_FALSO).toMatch(/sockseek-falso\.mjs$/)
  })

  it('un paso que falla: dice cuál, no sigue, mata la app y saca las fotos viejas con ese nombre', async () => {
    const m = mundo((s) => { if (s.includes('tocar()')) throw new Error('No encontré el botón «X»') }), salida = nueva()
    fs.writeFileSync(path.join(salida, 'dos.png'), 'de otra corrida')
    await expect(capturarVarias({ pasos: PASOS, datos: nueva(), salida, espera: 0, abrir: m.abrir }))
      .rejects.toThrow(/paso 3 \(«dos»\): No encontré el botón «X»\nFotos que salieron antes: uno\.png\.\nerror: algo de la interfaz/)
    expect([m.e.cerradas, m.e.matadas]).toEqual([0, 1])
    expect(fs.readdirSync(salida)).toEqual(['uno.png'])
  })

  it('un paso colgado se corta al límite, y una app que se cierra sola no deja esperando', async () => {
    const m = mundo((s) => (s.includes('preparar()') ? new Promise(() => {}) : 0))
    await expect(capturarVarias({ pasos: PASOS, datos: nueva(), salida: nueva(), espera: 0, limite: 1500, abrir: m.abrir })).rejects.toThrow(/paso 2: no terminó en 1\.5 s/)
    expect(m.e.matadas).toBe(1)
    const c = mundo((s) => (s.includes('preparar()') ? (c.e.morir(), new Promise(() => {})) : 0))
    await expect(capturarVarias({ pasos: PASOS, datos: nueva(), salida: nueva(), espera: 0, abrir: c.abrir })).rejects.toThrow(/paso 2: la app se cerró sola/)
  })

  it('Ctrl+C (o cualquier salida) mientras la app todavía abre: también la mata', async () => {
    const antes = process.listeners('exit'), m = mundo()
    let nacida = 0
    const abrir = (async (d: string, op: Parameters<typeof abrirApp>[1]) => {
      op!.alNacer!(() => { nacida++ })
      for (const f of process.listeners('exit').filter((x) => !antes.includes(x))) (f as () => void)() // lo que corre process.exit
      return m.abrir(d, op)
    }) as typeof abrirApp
    await capturarVarias({ pasos: PASOS, datos: nueva(), salida: nueva(), espera: 0, abrir })
    expect(nacida).toBe(1)
    expect(process.listeners('exit').length).toBe(antes.length)
  })

  it('un guion mal escrito se dice antes de abrir', async () => {
    const mal: [unknown, RegExp][] = [[undefined, /exportar una lista/], [[], /exportar una lista/], [[{ foto: 'a' }, { fotos: 'b' }], /paso 2: no conozco «fotos»/], [[{ espera: 5 }], /no hace nada/],
      [[{ foto: '../a' }], /no sirve de nombre/], [[{ foto: 'a' }, { foto: 'A' }], /repetida/], [[{ foto: 'a', espera: 'x' }], /milisegundos/], [[{ foto: 3 }], /tiene que ser un texto/]]
    for (const [v, r] of mal) expect(() => revisarPasos(v)).toThrow(r)
    const m = mundo()
    await expect(capturarVarias({ pasos: [], datos: nueva(), salida: nueva(), abrir: m.abrir })).rejects.toThrow(/lista de pasos/)
    expect(m.e.aperturas).toHaveLength(0)
  })

  it('el guion de la ventana es JavaScript que se entiende; solo el estricto falla si no encuentra algo', () => {
    for (const estricto of [true, false]) {
      const s = guion({ pantalla: 'Ordenar "todo"', cabina: true, js: "await tildar('x')", estricto })
      expect(() => new Function(s)).not.toThrow()
      expect(s).toContain(`if (${estricto}) throw`)
    }
    expect(guion({ js: '' })).toContain('if (false) throw')
  })

  describe('en la ventana, un guion no toma una cosa por otra', () => {
    /** Una pantalla de mentira: renglones de la barra, comandos de Ctrl+K y casillas. Los relojes no esperan. */
    async function correr(o: Parameters<typeof guion>[0], hay: { barra?: string[]; comandos?: string[]; casillas?: string[]; dentro?: string }) {
      const hechos: string[] = []
      const cosa = (texto: string, rotulo: string) => ({ textContent: `${texto}441`, click: () => hechos.push(texto), querySelector: (s: string) => (s.includes(rotulo) ? { textContent: texto } : null) })
      const barra = (hay.barra ?? []).map((t) => cosa(t, '.side-label')), comandos = (hay.comandos ?? []).map((t) => cosa(t, '.cmd-label'))
      const casillas = (hay.casillas ?? []).map((t, i) => { const c = { checked: false, click: () => { c.checked = !c.checked; hechos.push(`casilla ${i}`) }, scrollIntoView: () => {} }; return { textContent: t, getClientRects: () => [1], querySelector: () => c } })
      class Entrada { value = ''; dispatchEvent() { return true } }
      Object.defineProperty(Entrada.prototype, 'value', { set() { /* como el de verdad */ }, configurable: true })
      const document = {
        head: { insertAdjacentHTML: () => {} },
        querySelector: (s: string) => (s === '.palette input' ? new Entrada() : s === '.palette .cmd' ? comandos[0] ?? null : null),
        querySelectorAll: (s: string) => (s.startsWith('.side-item') ? barra : s === '.palette .cmd' ? comandos : s === 'label' ? casillas : s === `${hay.dentro} label` ? casillas.slice(1) : []),
      }
      const nada = class {}
      await new Function('document', 'window', 'HTMLInputElement', 'KeyboardEvent', 'Event', 'setTimeout', `return ${guion(o)}`)(document, { dispatchEvent: () => {} }, Entrada, nada, nada, (f: () => void) => { queueMicrotask(f) })
      return hechos
    }

    it('la pantalla, con su nombre justo: con uno mal escrito falla en vez de apretar el primer resultado', async () => {
      expect(await correr({ pantalla: 'Ordenar todo', js: '', estricto: true }, { barra: ['Ordenar todo'] })).toEqual(['Ordenar todo'])
      expect(await correr({ pantalla: 'Inicio', js: '', estricto: true }, { barra: ['Inicio rápido'], comandos: ['Inicio rápido', 'Inicio'] })).toEqual(['Inicio'])
      await expect(correr({ pantalla: 'Escaner', js: '', estricto: true }, { comandos: ['Escanear cambios'] })).rejects.toThrow('No encontré la pantalla «Escaner»')
      await expect(correr({ js: "await irA('Escaner')", estricto: true }, { comandos: ['Escanear cambios'] })).rejects.toThrow('No encontré la pantalla «Escaner»')
      // una sola foto sigue como siempre
      expect(await correr({ pantalla: 'Escaner', js: '' }, { comandos: ['Escanear cambios'] })).toEqual(['Escanear cambios'])
    })

    it('tildar: con dos casillas que dicen lo mismo falla, salvo que se diga dónde', async () => {
      const dos = { casillas: ['Borrar definitivo los 3', 'Borrar definitivo el tema'], dentro: '.ord' }
      await expect(correr({ js: "await tildar('Borrar definitivo')", estricto: true }, dos)).rejects.toThrow(/Hay 2 casillas/)
      expect(await correr({ js: "await tildar('Borrar definitivo', true, '.ord')", estricto: true }, dos)).toEqual(['casilla 1'])
      expect(await correr({ js: "await tildar('Borrar definitivo', false, '.ord')", estricto: true }, dos)).toEqual([])
      await expect(correr({ js: "await tildar('Otra')", estricto: true }, dos)).rejects.toThrow('No encontré la casilla «Otra»')
    })
  })

  it('frenos: ni los datos de verdad ni --escribir sin --datos, con una foto o con varias', async () => {
    const casa = nueva(), real = path.join(casa, 'PAILA'), m = mundo()
    fs.mkdirSync(real)
    vi.stubEnv('APPDATA', casa)
    try {
      const mal: [Parameters<typeof capturar>[0], RegExp][] = [[{ datos: real }, /datos de verdad/], [{ datos: path.join(real, 'respaldos') }, /datos de verdad/], [{ datos: path.join(casa, 'otra', '..', 'NAPIA'), napia: true }, /datos de verdad/], [{ escribir: true }, /necesita --datos/]]
      if (process.platform === 'win32') mal.push([{ datos: real.toUpperCase() }, /datos de verdad/])
      const enlace = path.join(casa, 'enlace')
      fs.symlinkSync(real, enlace, 'junction')
      mal.push([{ datos: enlace }, /datos de verdad/], [{ datos: path.join(enlace, 'todavía', 'no-existe') }, /datos de verdad/])
      for (const [o, r] of mal) {
        expect(() => capturar({ ...o, salida: path.join(casa, 'x.png') }), JSON.stringify(o)).toThrow(r)
        await expect(capturarVarias({ ...o, pasos: PASOS, salida: nueva(), abrir: m.abrir }), JSON.stringify(o)).rejects.toThrow(r)
      }
      expect(m.e.aperturas).toHaveLength(0)
      fs.unlinkSync(enlace)
    } finally { vi.unstubAllEnvs() }
  })

  it('la otra app que abra el guion, con una foto o con varias: oculta, NAPIA con el sockseek de mentira y PAILA con los datos de prueba', async () => {
    // aunque el ambiente de quien lo corre diga otra cosa
    const real = path.join(os.homedir(), 'AppData', 'Roaming', 'PAILA'), datos = nueva()
    vi.stubEnv('PAILA_USER_DATA', real); vi.stubEnv('PAILA_OCULTA', ''); vi.stubEnv('NAPIA_SOCKSEEK_FALSO', '')
    try {
      const d = { raiz: process.cwd(), datos, salida: path.join(datos, 'x.png') }, m = mundo()
      await capturarVarias({ pasos: PASOS, datos, salida: nueva(), espera: 0, napia: true, abrir: m.abrir })
      for (const env of [ambienteDeUnaFoto({ napia: true }, d), m.e.aperturas[0][1]!.env!]) {
        expect(env).toMatchObject({ PAILA_USER_DATA: datos, PAILA_OCULTA: '1', NAPIA_OCULTA: '1' })
        expect(fs.existsSync(env.NAPIA_SOCKSEEK_FALSO!)).toBe(true)
        expect(Object.values(env)).not.toContain(real)
      }
      expect(ambienteDeUnaFoto({ napia: true }, d)).toMatchObject({ NAPIA_USER_DATA: datos, PAILA_SOLO_LECTURA: '1' })
      expect(ambienteDeUnaFoto({}, d)).toMatchObject({ PAILA_USER_DATA: datos, NAPIA_OCULTA: '1' })
      expect(ambienteCaptura({ raiz: d.raiz, datos })).not.toHaveProperty('PAILA_OCULTA')
    } finally { vi.unstubAllEnvs() }
    // `capturar` abre con ese ambiente y no con otro
    expect(fs.readFileSync('scripts/captura.mjs', 'utf8')).toMatch(/const env = ambienteDeUnaFoto\(o, [^\n]+\n[^]*?spawnSync\(exe, [^\n]+\{ env,/)
  })

  it('puertos libres: dos seguidos sirven para abrir', async () => {
    expect(await puertoLibre()).toBeGreaterThan(1023)
  })
})
