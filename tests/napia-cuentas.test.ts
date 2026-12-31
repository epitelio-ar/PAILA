// NAPIA cuenta lo que pasó de verdad (E211, 25/12). Hasta la 1.1.14 figuraba como «llegó» lo que no estaba en tu carpeta (bajó, servía
// y no se pudo pasar) y, en la carpeta entera de un disco, lo que no se había podido revisar. Acá, con archivos de mentira y una revisión
// inventada (sin ffmpeg ni Soulseek): el control de calidad (core/sockseek/control.ts), el reparto (carpetas.ts), la carpeta entera
// (disco-correr.ts) y las cuentas del final (tanda.ts).
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import type { TandaItem, TrackProgress } from '@paila/shared/napia'
import { ControlCalidad } from '@paila/core/sockseek/control'
import type { Revision } from '@paila/core/sockseek/calidad'
import { bajarCarpetaEntera, listaDeDisco } from '@paila/core/sockseek/disco-correr'
import { conLaCarpeta, entradaDe, resumir } from '@paila/core/sockseek/tanda'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { ultimoDe } from '@paila/core/sockseek/enlace-armar'
import { finDe } from '@paila/core/sockseek/fines'
import { Apuntes, MAX_ACOUSTID, MAX_GRABACIONES } from '@paila/core/sockseek/apuntes'
import { esElPedido, preguntar, type RespuestaAcoustid } from '@paila/core/sockseek/huella'
import type { AcoustHit } from '@paila/core/online/sources'
import { sinConexion } from '@paila/core/sockseek/otra-vuelta'
import { formasDeBuscar } from '@paila/core/sockseek/formas-de-buscar'
import { motivoDe as motivoEnCurso } from '@paila/shared/napia-en-curso'
import { porMotivo } from '../apps/napia/ui/src/HistorialTanda'
import { contar, haciendo } from '../apps/napia/ui/src/grupos'
import { filaCalidad } from '../apps/napia/ui/src/Calidad'
import { tomarAlGuardar } from './archivo-tomado'

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-cuentas-'))
afterEach(() => { vi.restoreAllMocks() })
afterAll(() => { fs.rmSync(tmp, { recursive: true, force: true }) })

const BUENA: Revision = { nota: 'B', dice: 'MP3 · 320 kbps', es: 'MP3 de 320 kbps', motivo: null, effKbps: 320, marcas: [], recortes: 0, lufs: -9, duracion: 200, huella: null, ms: 1 }
const TRUCHA: Revision = { ...BUENA, nota: 'F', es: 'MP3 inflado', motivo: 'inflado' }
let n = 0
/** Una lista con su carpeta de trabajo y la de destino; `tema` deja un archivo recién bajado en la de trabajo. */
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
  return { control, trabajo, carpeta, indice, tema, enCarpeta }
}
const item = (): TandaItem => ({ id: 'x', list: { name: 'Mi lista', source: 'texto', tracks: [], skipped: [] }, estado: 'terminada', aBajar: null, reintento: false, resumen: null, folder: null, problema: null })
/** La carpeta de la lista no se deja escribir (el disco no está, otro programa la tiene). */
const carpetaTomada = (carpeta: string) => tomarAlGuardar((a) => a.startsWith(carpeta))

describe('lo que bajó y no se pudo pasar a tu carpeta', () => {
  it('no figura como llegado mientras no pasa; cuando se puede, pasa con el nombre de la lista y recién ahí llegó', async () => {
    const l = lista(), t = l.tema('Uno'), soltar = carpetaTomada(l.carpeta)
    l.control.ver([t]); await l.control.vacio()
    expect([t.state, t.calidad?.estado, t.sinPasar, l.enCarpeta()]).toEqual(['bajado', 'buena', true, []])
    // en pantalla: sigue en curso (sin pasar), no «llegó»; PAILA no lo ve como llegado; y no cuenta como bajado
    expect([contar([t]), haciendo([t]).pasando, ultimoDe(t)]).toEqual([{ elegir: 0, curso: 1, espera: 0, revisar: 0, listo: 0, escuchar: 0, falta: 0 }, 1, null])
    expect(resumir([t])).toMatchObject({ bajados: 0, noSePudieron: 1 })
    soltar()
    l.control.ver([t]) // el aviso siguiente de sockseek
    expect([t.sinPasar, l.enCarpeta(), path.dirname(t.path!)]).toEqual([undefined, ['A - Uno.mp3'], l.carpeta])
    expect([contar([t]).listo, resumir([t]).bajados, ultimoDe(t)?.estado]).toEqual([1, 1, 'llego'])
  })

  it('si al cerrar la lista sigue sin pasar, termina como «no se pudo», con el porqué: ni bajado ni «lo que llegó»', async () => {
    const l = lista(), t = l.tema('Uno'), otro = l.tema('Dos')
    l.control.ver([otro]); await l.control.vacio()
    carpetaTomada(l.carpeta)
    l.control.ver([otro, t]); await l.control.vacio()
    l.control.cerrar([otro, t], l.indice)
    expect([t.state, t.sinPasar, t.detail]).toEqual(['fallo', undefined, expect.stringMatching(/no se pudo pasar a tu carpeta/)])
    expect(filaCalidad(t)).toBeNull() // la fila dice «No se pudo» y el porqué, no la nota de un tema que llegó
    expect(resumir([otro, t])).toMatchObject({ bajados: 1, noSePudieron: 1 })
    const e = entradaDe(item(), [otro, t], '2026-12-25T10:00:00Z', '2026-12-25T10:05:00Z')!
    expect(e.llegaron.map((x) => x.title)).toEqual(['Dos'])
    expect(e.faltan).toEqual([{ artist: 'A', title: 'Uno', estado: 'fallo', detalle: expect.stringMatching(/no se pudo pasar/) }])
    // el archivo no se perdió: sigue en la carpeta de trabajo. Si la vez siguiente sockseek lo da por «ya estaba» (eso no está medido),
    // se revisa de nuevo y pasa con el nombre de la lista
    vi.restoreAllMocks()
    const otraVez = new ControlCalidad({ trabajo: l.trabajo, carpeta: l.carpeta, calidad: 'buena', revisar: async () => BUENA, arreglar: async (f) => `${f.artist} - ${f.title}.mp3`, esperaMirar: 1 })
    const ya: TrackProgress = { ...t, state: 'yaEstaba', detail: null, calidad: null }
    otraVez.ver([ya]); await otraVez.vacio()
    expect([ya.sinPasar, l.enCarpeta()]).toEqual([undefined, ['A - Dos.mp3', 'A - Uno.mp3']])
  })

  it('una copia de otra fuente que sirve y no pasa: la fila de la lista lo dice, se prueba de nuevo con cada aviso y el índice queda bien', async () => {
    let vez = 0
    const l = lista(async () => (++vez === 1 ? TRUCHA : BUENA)), t = l.tema('Uno'), viejo = t.path!
    l.control.ver([t]); await l.control.vacio()
    expect(t.calidad).toMatchObject({ estado: 'trucho', descartadas: 1 })
    l.control.empezarRonda([t])
    const deOtra = { ...l.tema('Uno', 'Uno (otra).mp3', 'Mi lista - otra fuente'), calidad: null }, soltar = carpetaTomada(l.carpeta)
    l.control.verOtraFuente([deOtra]); await l.control.vacio()
    expect([t.calidad?.estado, t.sinPasar, l.enCarpeta()]).toEqual(['reemplazado', true, ['descartados']])
    expect(contar([t])).toMatchObject({ curso: 1, listo: 0 })
    soltar()
    l.control.ver([t])
    expect([t.sinPasar, l.enCarpeta(), t.path]).toEqual([undefined, ['A - Uno.mp3', 'descartados'], path.join(l.carpeta, 'A - Uno.mp3')])
    expect(l.control.reparto.movidos.get(viejo)).toBe(t.path)
    expect(contar([t])).toMatchObject({ curso: 0, listo: 1 })
  })
})

describe('lo que llegó sin poder revisarse', () => {
  const temas = [{ n: 1, artist: 'Plan B', title: 'Love and Sex', duration: 30 }, { n: 2, artist: 'Plan B', title: 'Candy', duration: 30 }]
  const disco = listaDeDisco({ artista: 'Plan B', titulo: 'Love and Sex', edicion: { fuente: 'musicbrainz', id: 'mb-1', artista: 'Plan B', titulo: 'Love and Sex', anio: '2014', pais: 'US', formato: 'CD', temas: 2, tipo: 'Album' } }, temas)

  it('en la carpeta entera de un disco, como en una lista: llega, se dice por qué y se cuenta aparte (antes era uno más que «llegó»)', async () => {
    const datos = path.join(tmp, 'disco', 'datos'), carpeta = path.join(tmp, 'disco', 'NAPIA', 'Plan B - Love and Sex'), registro: unknown[][] = []
    const intento = await bajarCarpetaEntera(disco, {
      datos, carpeta, esperaMirar: 1,
      correr: (csv, trabajo) => {
        const dir = path.join(trabajo, path.basename(csv, '.csv')); fs.mkdirSync(dir, { recursive: true })
        fs.writeFileSync(path.join(dir, '01 - Love and Sex.mp3'), 'x'); fs.writeFileSync(path.join(dir, '02 - Candy.mp3'), 'ID3 a medio bajar')
        return { done: Promise.resolve({ cancelled: false }), cancel: async () => {} }
      },
      revisar: async (f) => { if (/Candy/.test(f)) throw new Error('Invalid data found when processing input'); return { motivo: null } },
      registro: (que, d) => { if (que === 'carpetaTema') registro.push([d!.tema, d!.como]) },
    })
    expect(intento).toMatchObject({ llegaron: 2, truchos: 0, de: 2 })
    expect(Object.keys(intento.sinRevisar ?? {})).toEqual(['plan b|candy'])
    expect(intento.sinRevisar!['plan b|candy']).toMatch(/dañado o incompleto/)
    expect(registro).toEqual([['Plan B - Love and Sex', 'llego'], ['Plan B - Candy', 'sinRevisar']])
    expect(fs.readdirSync(carpeta).sort()).toEqual(['01 - Love and Sex.mp3', '02 - Candy.mp3']) // llega igual (D235)
    // en la lista: la fila dice «Llegó sin revisar» y por qué, y el resumen lo cuenta
    const filas = conLaCarpeta(temas.map((t): TrackProgress => ({ artist: t.artist, title: t.title, state: 'cancelado', percent: null, detail: null, path: null, format: null })), intento, rutasTrabajo(datos, disco.name).indice)
    expect(filas.map((t) => [t.state, t.calidad?.estado ?? null])).toEqual([['bajado', null], ['bajado', 'sinRevisar']])
    expect(filaCalidad(filas[1])?.sub).toMatch(/^Llegó sin revisar: .*dañado o incompleto/)
    expect(resumir(filas)).toMatchObject({ bajados: 2, sinRevisar: 1 })
  })

  it('en una lista se cuenta aparte, en vivo y en el historial', async () => {
    const l = lista(async (f) => { if (/Dos/.test(f)) throw new Error('Invalid data found when processing input'); return BUENA })
    const uno = l.tema('Uno'), dos = l.tema('Dos')
    fs.writeFileSync(dos.path!, 'ID3 a medio bajar')
    l.control.ver([uno, dos]); await l.control.vacio()
    expect([uno.calidad?.estado, dos.calidad?.estado]).toEqual(['buena', 'sinRevisar'])
    expect(l.control.cuenta().sinRevisar).toBe(1)
    expect(resumir([uno, dos])).toMatchObject({ bajados: 2, sinRevisar: 1 })
    expect(entradaDe(item(), [uno, dos], '2026-12-25T10:00:00Z', '2026-12-25T10:05:00Z')).toMatchObject({ bajados: 2, sinRevisar: 1 })
  })
})

// E208 lo midió en una lista real: 99 archivos en «descartados» y el Historial decía «0 descartados»; esos temas iban además como «no
// encontrado» y PAILA los marcaba «No está en Soulseek». Las dos cosas salían del mismo renglón (control.ts, rendirse)
describe('lo que solo apareció en otra versión', () => {
  it('se encontró y se apartó: cuenta entre los descartados y no va como «no encontrado», tampoco a PAILA', async () => {
    const l = lista(), t = l.tema('Uno', 'A - Uno (Acapella).mp3')
    const nadie: TrackProgress = { artist: 'A', title: 'Nadie', state: 'noEncontrado', percent: null, detail: null, path: null, format: null }
    l.control.ver([t, nadie]); await l.control.vacio()
    l.control.terminar() // no apareció otra fuente
    expect(t.state).toBe('bajado')
    expect(t.calidad).toMatchObject({ estado: 'soloFalsa', motivo: 'otraVersion', otra: 'acapella', descartadas: 1 })
    expect([l.enCarpeta(), fs.readdirSync(path.join(l.carpeta, 'descartados'))]).toEqual([['descartados'], ['A - Uno (Acapella).mp3']])
    // la misma cuenta mientras baja y al terminar
    expect(l.control.cuenta()).toMatchObject({ descartados: 1, soloFalsa: 1, otraVersion: 1 })
    expect(resumir([t, nadie])).toMatchObject({ bajados: 0, noEncontrados: 1, descartados: 1, soloFalsa: 1 })
    const e = entradaDe(item(), [t, nadie], '2026-12-25T10:00:00Z', '2026-12-25T10:05:00Z')!
    expect(e).toMatchObject({ noEncontrados: 1, descartados: 1, soloFalsa: 1 })
    expect(e.faltan).toEqual([{ artist: 'A', title: 'Nadie', estado: 'noEncontrado', detalle: null }, { artist: 'A', title: 'Uno', estado: 'soloFalsa', motivo: 'otraVersion', detalle: expect.stringMatching(/otra versión \(acapella\).*«descartados»/) }])
    // a PAILA, como «No está en Soulseek», solo lo que nadie tenía
    expect(finDe(e).noConseguidos).toEqual([{ artist: 'A', title: 'Nadie' }])
    // con la conexión cortada no pasa a «no se pudo buscar»: se buscó y se encontró
    sinConexion([t, nadie], 'noConecta')
    expect([t.state, nadie.state]).toEqual(['bajado', 'fallo'])
    // en pantalla dice lo que pasó, y se puede ver lo que apareció
    expect(filaCalidad(t)).toMatchObject({ label: 'Otra versión', sub: expect.stringMatching(/^Solo se encontró otra versión \(acapella\), no la que pediste/) })
    expect(motivoEnCurso(t)).toMatch(/otra versión/)
    expect(contar([t])).toMatchObject({ falta: 1, listo: 0 })
    expect(porMotivo(e.faltan).map((g) => [g.motivo, g.temas.length])).toEqual([['noEncontrado', 1], ['otraVersion', 1]])
    expect(formasDeBuscar(e.faltan[1]).verLoQueAparecio).toBe(true)
  })

  it('si después llega la que se pidió, queda reemplazado y la cuenta lo dice', async () => {
    const l = lista(), t = l.tema('Uno', 'A - Uno (Acapella).mp3')
    l.control.ver([t]); await l.control.vacio()
    l.control.empezarRonda([t])
    l.control.verOtraFuente([{ ...l.tema('Uno', 'A - Uno.mp3', 'Mi lista - otra fuente'), calidad: null }]); await l.control.vacio()
    expect(t.calidad).toMatchObject({ estado: 'reemplazado', descartadas: 1 })
    expect(l.control.cuenta()).toMatchObject({ descartados: 1, reemplazados: 1, soloFalsa: 0, otraVersion: 0 })
    expect(resumir([t])).toMatchObject({ bajados: 1, descartados: 1, reemplazados: 1 })
  })
})

// Hasta el 25/12, de lo que contestaba AcoustID al revisar un archivo quedaba solo el sí o el no: para saber por qué se había apartado
// un tema había que preguntar de nuevo. Ahora queda anotado, y con eso no se decide nada distinto. Respuestas inventadas: acá no se le pregunta a nadie
describe('lo que contesta AcoustID al revisar un archivo', () => {
  const grab = (title: string, artista: string, id: string) => ({ source: 'acoustid' as const, id, title, credit: [{ name: artista, join: '' }], length: 201, release: 'Un disco' })
  const hit = (score: number, title: string, artista: string, id: string): AcoustHit => ({ score, recordings: [grab(title, artista, id)] })
  const RESPUESTAS: Record<string, AcoustHit[]> = { Uno: [hit(0.95, 'Uno', 'A', 'mb-1'), hit(0.5, 'Parecido', 'Beta', 'mb-1b')], Dos: [hit(0.93, 'Otra cosa', 'Zeta', 'mb-2')], Tres: [hit(0.4, 'Tres', 'A', 'mb-3')], Cinco: [] }
  const leer = (dir: string) => fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl')).flatMap((f) => fs.readFileSync(path.join(dir, f), 'utf8').trim().split('\n')).map((x) => JSON.parse(x) as Record<string, any>)

  it('queda en los apuntes, sin el nombre de quien lo compartía, y se decide lo mismo que sin anotar', async () => {
    const dir = path.join(tmp, `apuntes${++n}`), ap = new Apuntes({ carpeta: dir, sal: 'una-sal-de-prueba-0123456789' })
    const buscar = async (titulo: string) => { if (titulo === 'Cuatro') throw new TypeError('fetch failed'); return RESPUESTAS[titulo] }
    const decidir = async (anotar: boolean) => {
      const l = lista(async () => ({ ...BUENA, huella: 'AQAAhuella', duracion: 200.4 }), { reconocer: (_h, d, f) => preguntar(() => buscar(f.title), f, anotar ? (r) => ap.acoustid(f, d, r, f.fuente) : undefined) })
      const temas = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((x) => ({ ...l.tema(x), fuente: 'juanita_dj' }))
      l.control.ver(temas); await l.control.vacio()
      return temas.map((t) => [t.title, t.calidad?.motivo ?? t.calidad?.estado, l.enCarpeta().includes(`A - ${t.title}.mp3`)])
    }
    const sinAnotar = await decidir(false)
    expect(fs.existsSync(dir) ? leer(dir) : []).toEqual([])
    const anotando = await decidir(true)
    // lo mismo con y sin anotar, y lo que dice esElPedido de cada respuesta: solo «Dos» es otro tema
    expect(anotando).toEqual(sinAnotar)
    expect(anotando).toEqual([['Uno', 'buena', true], ['Dos', 'otraVersion', false], ['Tres', 'buena', true], ['Cuatro', 'buena', true], ['Cinco', 'buena', true]])
    const notas = leer(dir).filter((r) => r.ev === 'acoustid')
    expect(notas.map((r) => [r.tema, r.dijo, r.de, r.error ?? null])).toEqual([['A - Uno', 'es', 2, null], ['A - Dos', 'otro', 1, null], ['A - Tres', 'noSabe', 1, null], ['A - Cuatro', 'noSabe', null, 'TypeError'], ['A - Cinco', 'noSabe', 0, null]])
    for (const [i, t] of ['Uno', 'Dos', 'Tres'].entries()) expect(notas[i].dijo).toBe({ true: 'es', false: 'otro', null: 'noSabe' }[String(esElPedido(RESPUESTAS[t], 'A', t))])
    // la respuesta, entera: cada resultado con su puntaje y sus grabaciones
    expect(notas[0]).toMatchObject({ v: 1, dur: 200, resultados: [
      { puntaje: 0.95, de: 1, grabaciones: [{ id: 'mb-1', titulo: 'Uno', artistas: ['A'], dur: 201, disco: 'Un disco' }] },
      { puntaje: 0.5, de: 1, grabaciones: [{ id: 'mb-1b', titulo: 'Parecido', artistas: ['Beta'], dur: 201, disco: 'Un disco' }] }] })
    expect([notas[3].resultados, notas[4].resultados]).toEqual([null, []])
    // de quién vino va como código (el mismo en los cinco), nunca con su nombre
    expect(new Set(notas.map((r) => r.u)).size).toBe(1)
    expect(notas[0].u).toMatch(/^[0-9a-f]{12}$/)
    expect(fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('')).not.toContain('juanita')
  })

  it('preguntar: la falla de AcoustID sale como antes, anotar no cambia nada aunque falle, y una respuesta enorme se anota con tope', async () => {
    const vistos: RespuestaAcoustid[] = []
    await expect(preguntar(async () => { throw new Error('se cortó') }, { artist: 'A', title: 'Uno' }, (r) => vistos.push(r))).rejects.toThrow('se cortó')
    expect(vistos).toEqual([{ hits: null, dijo: null, error: 'Error' }])
    expect(await preguntar(async () => RESPUESTAS.Dos, { artist: 'A', title: 'Dos' }, () => { throw new Error('disco lleno') })).toBe(false)
    expect(await preguntar(async () => RESPUESTAS.Uno, { artist: 'A', title: 'Uno' })).toBe(true)
    const dir = path.join(tmp, `apuntes${++n}`), ap = new Apuntes({ carpeta: dir, sal: 'una-sal-de-prueba-0123456789' })
    const muchas: AcoustHit[] = Array.from({ length: 9 }, (_, i) => ({ score: 0.9, recordings: Array.from({ length: 30 }, (_x, j) => grab(`T${j}`, 'A', `mb-${i}-${j}`)) }))
    ap.acoustid({ artist: 'A', title: 'Uno' }, null, { hits: muchas, dijo: null })
    const [nota] = leer(dir)
    expect([nota.de, nota.resultados.length, nota.resultados[0].de, nota.resultados[0].grabaciones.length, nota.u, nota.dur]).toEqual([9, MAX_ACOUSTID, 30, MAX_GRABACIONES, null, null])
  })
})
