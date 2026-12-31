// NAPIA, las cuentas después de la revisión (E211, ronda 2, 25/12). Lo que encontró quien revisó tests/napia-cuentas.test.ts: un tema
// que quedaba con «(2)» y el índice apuntando a un archivo que no existía (dos caminos pasaban el mismo archivo), cuentas que no
// cerraban entre pantallas (un reemplazado que no pasó, un «ya estaba» sin pasar, lo cortado mientras bajaba) y un motivo que se
// perdía. Con archivos de mentira y una revisión inventada: sin ffmpeg ni Soulseek.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { TandaItem, TrackProgress } from '@paila/shared/napia'
import { enCadaIdioma } from '@paila/shared/idioma'
import { faltaPasar } from '@paila/shared/napia-en-curso'
import { ControlCalidad } from '@paila/core/sockseek/control'
import type { Revision } from '@paila/core/sockseek/calidad'
import { entradaDe, resumir } from '@paila/core/sockseek/tanda'
import { parseIndex } from '@paila/core/sockseek/indexcsv'
import { ultimoDe } from '@paila/core/sockseek/enlace-armar'
import { finDe } from '@paila/core/sockseek/fines'
import { FILTRO, contar, haciendo } from '../apps/napia/ui/src/grupos'
import { filaCalidad, TC } from '../apps/napia/ui/src/Calidad'
import { tomarAlGuardar } from './archivo-tomado'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cuentas2-'))
afterEach(() => { vi.restoreAllMocks() })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const BUENA: Revision = { nota: 'B', dice: 'MP3 · 320 kbps', es: 'MP3 de 320 kbps', motivo: null, effKbps: 320, marcas: [], recortes: 0, lufs: -9, duracion: 200, huella: null, ms: 1 }
const TRUCHA: Revision = { ...BUENA, nota: 'F', es: 'MP3 inflado', motivo: 'inflado' }
let n = 0
function lista(revisar: (f: string) => Promise<Revision> = async () => BUENA, mas: Partial<ConstructorParameters<typeof ControlCalidad>[0]> = {}) {
  const base = path.join(tmp, `l${++n}`), trabajo = path.join(base, 'trabajo'), carpeta = path.join(base, 'NAPIA', 'Mi lista'), indice = path.join(base, 'indice.csv')
  fs.mkdirSync(path.join(trabajo, 'Mi lista'), { recursive: true })
  const control = new ControlCalidad({ trabajo, carpeta, calidad: 'buena', revisar, arreglar: async (f) => `${f.artist} - ${f.title}.mp3`, esperaMirar: 1, ...mas })
  const tema = (title: string, archivo = `${title}.mp3`, sub = 'Mi lista'): TrackProgress => {
    const f = path.join(trabajo, sub, archivo)
    fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, title)
    return { artist: 'A', title, state: 'bajado', percent: 100, detail: null, path: f, format: 'mp3' }
  }
  const enCarpeta = () => { try { return fs.readdirSync(carpeta).sort() } catch { return [] } }
  const descartados = () => { try { return fs.readdirSync(path.join(carpeta, 'descartados')).sort() } catch { return [] } }
  return { control, trabajo, carpeta, indice, tema, enCarpeta, descartados }
}
const item = (): TandaItem => ({ id: 'x', list: { name: 'Mi lista', source: 'texto', tracks: [], skipped: [] }, estado: 'terminada', aBajar: null, reintento: false, resumen: null, folder: null, problema: null })
const entrada = (ts: TrackProgress[]) => entradaDe(item(), ts, '2026-12-25T10:00:00Z', '2026-12-25T10:05:00Z')!
const carpetaTomada = (carpeta: string) => tomarAlGuardar((a) => a.startsWith(carpeta))
const hasta = async (que: () => boolean) => { for (let i = 0; i < 200 && !que(); i++) await new Promise((r) => setTimeout(r, 10)) }
const indiceCon = (indice: string, archivo: string) => fs.writeFileSync(indice, `filepath,artist,album,title,length,tracktype,state,failurereason\n${archivo.replace(/\\/g, '/')},A,,Uno,200,0,1,0\n`)

describe('pasar un archivo a tu carpeta lo intentan dos caminos, y pasa una sola vez', () => {
  it('el primer intento falla, lo pasa el aviso siguiente de sockseek, y el reintento de quien lo revisó no lo mueve de nuevo: sin «(2)» y con el índice bien', async () => {
    const l = lista(), t = l.tema('Uno'), soltar = carpetaTomada(l.carpeta)
    indiceCon(l.indice, t.path!)
    l.control.ver([t])
    await hasta(() => !!t.sinPasar) // el primer intento ya falló; quien lo revisó espera 400 ms para probar de nuevo
    expect(t.sinPasar).toBe(true)
    soltar()
    l.control.ver([t]) // el aviso siguiente de sockseek, durante esa espera
    expect([l.enCarpeta(), t.sinPasar]).toEqual([['A - Uno.mp3'], undefined])
    await l.control.vacio() // el reintento
    l.control.cerrar([t], l.indice)
    expect([l.enCarpeta(), t.path, t.state]).toEqual([['A - Uno.mp3'], path.join(l.carpeta, 'A - Uno.mp3'), 'bajado'])
    const enIndice = parseIndex(fs.readFileSync(l.indice, 'utf8'))[0].path!
    expect([path.resolve(enIndice), fs.existsSync(enIndice)]).toEqual([t.path, true])
  })

  it('lo mismo con la copia de otra fuente: el aviso siguiente y el cierre no la mueven dos veces', async () => {
    let vez = 0
    const l = lista(async () => (++vez === 1 ? TRUCHA : BUENA)), t = l.tema('Uno')
    l.control.ver([t]); await l.control.vacio()
    l.control.empezarRonda([t])
    const deOtra = { ...l.tema('Uno', 'Uno (otra).mp3', 'Mi lista - otra fuente'), calidad: null }, soltar = carpetaTomada(l.carpeta)
    l.control.verOtraFuente([deOtra])
    await hasta(() => !!t.sinPasar)
    soltar()
    l.control.ver([t]); await l.control.vacio()
    l.control.cerrar([t], l.indice)
    expect([l.enCarpeta(), t.path, t.sinPasar]).toEqual([['A - Uno.mp3', 'descartados'], path.join(l.carpeta, 'A - Uno.mp3'), undefined])
  })

  it('si al cerrar la lista la carpeta ya se deja, la copia de otra fuente que esperaba pasa en ese momento', async () => {
    let vez = 0
    const l = lista(async () => (++vez === 1 ? TRUCHA : BUENA)), t = l.tema('Uno')
    l.control.ver([t]); await l.control.vacio()
    l.control.empezarRonda([t])
    const soltar = carpetaTomada(l.carpeta)
    l.control.verOtraFuente([{ ...l.tema('Uno', 'Uno (otra).mp3', 'Mi lista - otra fuente'), calidad: null }]); await l.control.vacio()
    expect(t.sinPasar).toBe(true)
    soltar()
    l.control.cerrar([t], l.indice) // sin ningún aviso en el medio
    expect([t.state, t.sinPasar, l.enCarpeta()]).toEqual(['bajado', undefined, ['A - Uno.mp3', 'descartados']])
    expect(resumir([t])).toMatchObject({ bajados: 1, reemplazados: 1, noSePudieron: 0 })
  })

  it('si el archivo ya no está en la carpeta de trabajo, termina «no se pudo» y dice eso, no que el disco está lleno', async () => {
    const l = lista(), t = l.tema('Uno'), f = t.path!
    carpetaTomada(l.carpeta)
    l.control.ver([t]); await l.control.vacio()
    vi.restoreAllMocks(); fs.rmSync(f)
    l.control.ver([t])
    expect(contar([t])).toMatchObject({ curso: 1, listo: 0 })
    l.control.cerrar([t], l.indice)
    expect([t.state, t.detail]).toEqual(['fallo', 'Bajó, pero el archivo ya no está: no se pudo pasar a tu carpeta.'])
  })

  it('el texto de lo que no pasó dice lo que se sabe, en los dos idiomas, y no promete qué hace sockseek la próxima vez', async () => {
    const l = lista(), t = l.tema('Uno')
    carpetaTomada(l.carpeta)
    l.control.ver([t]); await l.control.vacio()
    const los = enCadaIdioma(() => { const c = { ...t }; new ControlCalidad({ trabajo: l.trabajo, carpeta: l.carpeta, calidad: 'buena', revisar: async () => BUENA }).reparto.cerrar([Object.assign(c, { sinPasar: true })], l.indice); return c.detail! })
    expect(los.es).toBe('Bajó, pero no se pudo pasar a tu carpeta: el archivo está en uso, o el disco está lleno o desconectado.')
    expect(los.en).toBe("It downloaded, but couldn't be moved to your folder: the file is in use, or the disk is full or disconnected.")
  })
})

describe('las cuentas cierran entre pantallas', () => {
  it('una copia de otra fuente que sirve y no pasa nunca termina «no se pudo» y no cuenta como reemplazada', async () => {
    let vez = 0
    const l = lista(async () => (++vez === 1 ? TRUCHA : BUENA)), t = l.tema('Uno')
    l.control.ver([t]); await l.control.vacio()
    l.control.empezarRonda([t])
    carpetaTomada(l.carpeta)
    l.control.verOtraFuente([{ ...l.tema('Uno', 'Uno (otra).mp3', 'Mi lista - otra fuente'), calidad: null }]); await l.control.vacio()
    // mientras baja: en curso, y la cuenta de arriba no la da por reemplazada
    expect([contar([t]).curso, l.control.cuenta().reemplazados, resumir([t]).reemplazados]).toEqual([1, 0, 0])
    l.control.cerrar([t], l.indice)
    expect(t.state).toBe('fallo')
    expect(resumir([t])).toMatchObject({ bajados: 0, noSePudieron: 1, descartados: 1, reemplazados: 0 })
    expect(l.control.cuenta()).toMatchObject({ descartados: 1, reemplazados: 0 })
    const e = entrada([t])
    expect([e.reemplazados, e.llegaron, e.faltan.map((x) => x.estado)]).toEqual([0, [], ['fallo']])
    // la frase de arriba no dice «1 se reemplazó»
    expect(TC.resumen(e.descartados!, e.reemplazados!, e.soloFalsa!, e.sinMejor ?? 0)).toBe('1 tema tuvo una copia con calidad falsa.')
  })

  it('un «ya estaba» que quedó en la carpeta de trabajo y no pasa no figura como llegado en ninguna pantalla', async () => {
    const l = lista(), t: TrackProgress = { ...l.tema('Uno'), state: 'yaEstaba' }
    carpetaTomada(l.carpeta)
    l.control.ver([t]); await l.control.vacio()
    expect([t.state, t.sinPasar, faltaPasar(t)]).toEqual(['yaEstaba', true, true])
    expect([contar([t]), haciendo([t]).pasando, FILTRO.listos(t), ultimoDe(t)]).toEqual([{ elegir: 0, curso: 1, espera: 0, revisar: 0, listo: 0, escuchar: 0, falta: 0 }, 1, false, null])
    expect(resumir([t])).toMatchObject({ yaEstaban: 0, bajados: 0, noSePudieron: 1 })
    expect(entrada([t]).faltan).toEqual([{ artist: 'A', title: 'Uno', estado: 'fallo', detalle: expect.stringMatching(/no se pudo pasar a tu carpeta/) }])
    l.control.cerrar([t], l.indice)
    expect([t.state, resumir([t]).noSePudieron]).toEqual(['fallo', 1]) // lo mismo antes y después de cerrar
  })

  it('«descartados» cuenta temas, no archivos: dos copias truchas del mismo tema son un tema y dos archivos', async () => {
    const l = lista(async () => TRUCHA), t = l.tema('Uno')
    l.control.ver([t]); await l.control.vacio()
    l.control.empezarRonda([t])
    l.control.verOtraFuente([{ ...l.tema('Uno', 'Uno (otra).mp3', 'Mi lista - otra fuente'), calidad: null }]); await l.control.vacio()
    l.control.terminar()
    expect([t.calidad?.estado, t.calidad?.descartadas, l.descartados().length]).toEqual(['soloFalsa', 2, 2])
    expect([l.control.cuenta().descartados, resumir([t]).descartados]).toEqual([1, 1])
  })

  it('lo que se cortó mientras bajaba cuenta como un tema con una copia que no sirvió, y nada dice que llegó ni que está en «descartados»', async () => {
    const l = lista(), t: TrackProgress = { artist: 'A', title: 'Uno', state: 'bajando', percent: 30, detail: null, path: null, format: 'mp3', fuente: 'x' }
    l.control.ver([t])
    l.control.porMuestra(t, { nota: 'F', es: 'MP3 inflado', motivo: 'inflado' })
    expect(l.control.cuenta().descartados).toBe(1)
    l.control.reabrir([t]) // vuelve a la lista y llega bien de otra fuente
    const f = path.join(l.trabajo, 'Mi lista', 'Uno.mp3'); fs.writeFileSync(f, 'x')
    Object.assign(t, { state: 'bajado', percent: 100, path: f })
    l.control.ver([t]); await l.control.vacio()
    expect(t.calidad).toMatchObject({ estado: 'reemplazado', descartadas: 0, enMuestra: 1 })
    expect([resumir([t]).descartados, resumir([t]).reemplazados, l.descartados()]).toEqual([1, 1, []])
    const fila = filaCalidad(t)!
    expect(fila.sub).toMatch(/^Una copia no servía; esta, de otra fuente, está bien/)
    expect(`${fila.sub} ${TC.resumen(1, 1, 0, 0)}`).not.toMatch(/[Ll]leg[óa]|descartados/)
    expect(TC.resumen(1, 1, 0, 0)).toBe('1 tema tuvo una copia con calidad falsa: 1 se reemplazó por otra fuente.')
    expect(enCadaIdioma(() => TC.resumen(2, 1, 1, 0)).en).toBe('2 tracks had a copy with fake quality: 1 replaced from another source and 1 only found bogus.')
  })

  it('lo que llegó sin poder revisarse y no pasó no cuenta como «llegó sin revisar»', async () => {
    const l = lista(async () => { throw new Error('no se deja abrir') }), t = l.tema('Uno')
    carpetaTomada(l.carpeta)
    l.control.ver([t]); await l.control.vacio()
    expect([t.calidad?.estado, t.sinPasar]).toEqual(['sinRevisar', true])
    expect([l.control.cuenta().sinRevisar, resumir([t]).sinRevisar]).toEqual([0, 0])
    vi.restoreAllMocks()
    l.control.ver([t])
    expect([t.sinPasar, l.control.cuenta().sinRevisar, resumir([t]).sinRevisar]).toEqual([undefined, 1, 1])
  })
})

describe('lo que va a PAILA como «No está en Soulseek»', () => {
  it('es solo lo que nadie tenía: lo que se encontró y falló al bajar, o no se pudo pasar, no', () => {
    const fila = (title: string, state: TrackProgress['state'], mas: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'A', title, state, percent: null, detail: null, path: null, format: null, ...mas })
    const e = entrada([fila('Nadie', 'noEncontrado'), fila('Falló', 'fallo', { detail: 'El otro cortó la bajada' }), fila('Sin pasar', 'bajado', { sinPasar: true, path: 'x' })])
    expect(e.faltan.map((x) => [x.title, x.estado])).toEqual([['Nadie', 'noEncontrado'], ['Falló', 'fallo'], ['Sin pasar', 'fallo']])
    expect(finDe(e).noConseguidos).toEqual([{ artist: 'A', title: 'Nadie' }])
  })
})

describe('con una copia tuya, lo que apareció en otra versión', () => {
  const tuya = { nota: 'C', kbps: 192, que: 'MP3 192 kbps · nota C' }
  it('termina «sin mejora», como antes, y ahora dice por qué en la fila y en el Historial', async () => {
    const l = lista(async () => BUENA, { tuya: () => tuya }), t = l.tema('Uno', 'A - Uno (Acapella).mp3')
    l.control.ver([t]); await l.control.vacio()
    l.control.terminar()
    expect(t.calidad).toMatchObject({ estado: 'sinMejor', motivo: 'otraVersion', otra: 'acapella' })
    expect(filaCalidad(t)).toMatchObject({ label: 'Sin mejora', sub: 'No se encontró una copia mejor que la tuya (MP3 192 kbps · nota C): apareció otra versión (acapella)' })
    expect(entrada([t]).faltan).toEqual([{ artist: 'A', title: 'Uno', estado: 'sinMejor', detalle: 'No se encontró una copia mejor que la tuya. Apareció otra versión (acapella).' }])
  })

  it('sin otra versión de por medio, el texto es el de siempre', async () => {
    const l = lista(async () => TRUCHA, { tuya: () => tuya }), t = l.tema('Uno')
    l.control.ver([t]); await l.control.vacio()
    l.control.terminar()
    expect(t.calidad?.estado).toBe('sinMejor')
    expect(filaCalidad(t)?.sub).toBe('No se encontró una copia mejor que la tuya (MP3 192 kbps · nota C)')
    expect(entrada([t]).faltan[0].detalle).toBe('No se encontró una copia mejor que la tuya.')
  })
})
