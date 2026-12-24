// «Qué se llevan de tu carpeta» en NAPIA (D215, 20/12/2026): el nombre legible de cada tema (sin número de pista salvo que choque),
// el registro con renglones rotos y fechas más adelante que el reloj, el historial completo de más nuevo a más viejo y agrupado por
// día, el ranking (un mismo tema aunque cambien las mayúsculas; a igual cantidad, el más reciente primero), el buscador, el registro
// leído de a lo nuevo, la lista guardada y cuándo se vuelve a leer, y los tiempos con 100.000 bajadas y 200.000 archivos. Lógica:
// core/sockseek/compartidos.ts y apps/napia/ui/src/compartidosFilas.ts; la máquina, apps/napia/electron/compartidos.ts. Qué se
// comparte de verdad: tests/napia-compartido-reglas.test.ts.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it, vi } from 'vitest'
import { historialDe, leerRegistroSubidas } from '@paila/core/sockseek/compartidos'
import { leerSubidas } from '@paila/core/sockseek/compartir'
import { armarVista } from '@paila/core/sockseek/compartido-vista'
import { nombresDeCarpeta, temaLegible, tituloDeArchivo, type HistorialCompartido, type ListaCompartida } from '@paila/shared/napia-compartidos'
import { cercania, filasHistorial, filasLista, filasRanking, formatoDe, hastaMedianoche, indiceLista, indiceTemas } from '../apps/napia/ui/src/compartidosFilas'

const canales = vi.hoisted(() => new Map<string, (...a: unknown[]) => unknown>())
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: (c: string, fn: (...a: unknown[]) => unknown) => { canales.set(c, fn) } }))
const { crearLista, historialAlDia, registerCompartidos, registroLeido } = await import('../apps/napia/electron/compartidos')

/** Un renglón como lo anota sockseek, con la hora local de la PC (los días se agrupan por la hora de la PC). */
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z')
const renglon = (d: Date, bytes: number, tema: string) => `${iso(d)}\t${bytes}\t${tema}`
const dia = (d: number, h: number, m = 0) => new Date(2026, 11, d, h, m)
const AHORA = dia(22, 15).getTime()

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-compartidos-'))
afterAll(() => fs.rmSync(tmp, { recursive: true, force: true }))

describe('el nombre legible', () => {
  it('sin número de pista (1 o 2 cifras con separador) ni extensión; un número que es parte del nombre queda', () => {
    expect(tituloDeArchivo('03 - Té para tres.flac')).toBe('Té para tres')
    expect(tituloDeArchivo('1-03 Persiana americana.mp3')).toBe('Persiana americana')
    expect(tituloDeArchivo('07. Zamba de mi esperanza.m4a')).toBe('Zamba de mi esperanza')
    expect(tituloDeArchivo('02_Libertango.wav')).toBe('Libertango')
    expect(tituloDeArchivo('01 Intro.flac')).toBe('Intro')
    expect(tituloDeArchivo('5) Canción.mp3')).toBe('Canción')
    for (const queda of ['99 Luftballons', '10 Years', '1999', '311 - Amber', '2.0 Remix', 'Soda Stereo - Té para tres', '05', '2-4-6-8 Motorway', '24-7', '1-800-273-8255 - Logic', '1_2_3 go']) expect(tituloDeArchivo(`${queda}.mp3`), queda).toBe(queda)
  })
  it('dos de la misma carpeta que quedarían iguales llevan su número', () => {
    expect(nombresDeCarpeta(['01 - Preludio.flac', '07 - Preludio.flac', '02 - Allemande.flac'])).toEqual(['01 - Preludio', '07 - Preludio', 'Allemande'])
  })
  it('las carpetas sin la compartida (la primera de la ruta que anota sockseek)', () => {
    expect(temaLegible('Biblioteca\\Soda Stereo\\Canción Animal\\03 - Té para tres.flac')).toEqual({ titulo: 'Té para tres', donde: 'Soda Stereo › Canción Animal' })
    expect(temaLegible('Biblioteca\\suelto.mp3')).toEqual({ titulo: 'suelto', donde: '' })
  })
})

describe('el registro y el historial', () => {
  const texto = [
    renglon(dia(20, 10), 4_000_000, 'Musica\\Piazzolla\\Libertango.flac'),
    'renglón roto',
    '',
    '2026-13-99T99:99:99Z\t1\tMusica\\fecha mala.mp3',
    renglon(dia(21, 9), 5_000_000, 'Musica\\Gardel\\Volver.mp3'),
    renglon(dia(21, 23, 50), 4_000_000, 'Musica\\PIAZZOLLA\\libertango.flac'), // el mismo, con otras mayúsculas
    renglon(dia(21, 8), 3_000_000, 'Musica\\Gardel\\Mi Buenos Aires querido.mp3'), // el reloj saltó: fuera de orden
    renglon(dia(22, 0, 10), 5_000_000, 'Musica\\Gardel\\Volver.mp3'),
    renglon(dia(23, 9), 1, 'Musica\\Gardel\\Del futuro.mp3'), // más adelante que el reloj
  ].join('\r\n')

  it('los renglones rotos se saltean y se cuentan (los vacíos no)', () => {
    const r = leerRegistroSubidas(texto)
    expect(r.subidas).toHaveLength(6)
    expect(r.rotos).toBe(2)
    expect(leerSubidas(texto)).toEqual(r.subidas) // lo de antes sigue igual
  })

  it('lo más nuevo primero, cada tema una vez (sin mirar mayúsculas), desde cuándo y lo que todavía no pasó aparte', () => {
    const r = leerRegistroSubidas(texto)
    const h = historialDe(r.subidas, r.rotos, true, AHORA)
    expect(h.fecha).toEqual([dia(22, 0, 10), dia(21, 23, 50), dia(21, 9), dia(21, 8), dia(20, 10)].map((d) => d.getTime()))
    expect(h.temas.map((t) => t.titulo)).toEqual(['Volver', 'libertango', 'Mi Buenos Aires querido'])
    expect(h.cual).toEqual([0, 1, 0, 2, 1])
    expect(h.desde).toBe(dia(20, 10).getTime())
    expect(h.total).toEqual({ temas: 5, bytes: 21_000_000 })
    expect({ rotos: h.rotos, futuras: h.futuras, proxima: h.proxima }).toEqual({ rotos: 2, futuras: 1, proxima: dia(23, 9).getTime() })
    expect(historialDe(r.subidas, 0, true, dia(23, 10).getTime()).total.temas).toBe(6) // llegó la hora
  })

  it('el ranking: más veces primero; a igual cantidad, el que se llevaron más recién', () => {
    const h = historialDe(leerRegistroSubidas(texto).subidas, 0, true, AHORA)
    expect(h.ranking.cual.map((k) => h.temas[k].titulo)).toEqual(['Volver', 'libertango', 'Mi Buenos Aires querido'])
    expect(h.ranking.veces).toEqual([2, 2, 1])
    expect(h.ranking.ultima).toEqual([dia(22, 0, 10).getTime(), dia(21, 23, 50).getTime(), dia(21, 8).getTime()])
  })

  it('agrupado por día de la PC, con cuántas bajadas y cuánto; el buscador no mira tildes ni mayúsculas', () => {
    const h = historialDe(leerRegistroSubidas(texto).subidas, 0, true, AHORA)
    expect(filasHistorial(h)).toEqual([
      { dia: new Date(2026, 11, 22).getTime(), temas: 1, bytes: 5_000_000 }, { i: 0, n: 1, bytes: 5_000_000 },
      { dia: new Date(2026, 11, 21).getTime(), temas: 3, bytes: 12_000_000 }, { i: 1, n: 1, bytes: 4_000_000 }, { i: 2, n: 1, bytes: 5_000_000 }, { i: 3, n: 1, bytes: 3_000_000 },
      { dia: new Date(2026, 11, 20).getTime(), temas: 1, bytes: 4_000_000 }, { i: 4, n: 1, bytes: 4_000_000 },
    ])
    expect(filasHistorial(h, 'piazzolla')).toEqual([
      { dia: new Date(2026, 11, 21).getTime(), temas: 1, bytes: 4_000_000 }, { i: 1, n: 1, bytes: 4_000_000 },
      { dia: new Date(2026, 11, 20).getTime(), temas: 1, bytes: 4_000_000 }, { i: 4, n: 1, bytes: 4_000_000 },
    ])
    expect(filasHistorial(h, 'buenos  aires')).toEqual([{ dia: new Date(2026, 11, 21).getTime(), temas: 1, bytes: 3_000_000 }, { i: 3, n: 1, bytes: 3_000_000 }])
    expect(filasHistorial(h, 'nadie')).toEqual([])
    expect(filasRanking(h)).toEqual([0, 1, 2])
    expect(filasRanking(h, 'gardel')).toEqual([0, 2])
    expect(cercania(new Date(2026, 11, 22).getTime(), AHORA)).toBe('hoy')
    expect(cercania(new Date(2026, 11, 21).getTime(), dia(22, 0, 1).getTime())).toBe('ayer')
    expect(cercania(new Date(2026, 11, 20).getTime(), AHORA)).toBeNull()
    expect(hastaMedianoche(dia(22, 23, 59).getTime())).toBe(60_000)
  })

  it('las bajadas seguidas del mismo archivo en el mismo día van en un renglón, sin perder la cuenta', () => {
    const s = [
      ...[5, 4, 3, 2, 1].map((m) => ({ fecha: dia(21, 10, m), bytes: 10, tema: 'Musica\\Bach\\01 - Preludio.flac' })),
      { fecha: dia(21, 9).getTime(), bytes: 7, tema: 'Musica\\Bach\\02 - Allemande.flac' },
      { fecha: dia(20, 23).getTime(), bytes: 10, tema: 'Musica\\Bach\\01 - Preludio.flac' }, // otro día: aparte
    ].map((x) => ({ ...x, fecha: +x.fecha }))
    const h = historialDe(s, 0, true, AHORA)
    expect(filasHistorial(h)).toEqual([
      { dia: new Date(2026, 11, 21).getTime(), temas: 6, bytes: 57 }, { i: 0, n: 5, bytes: 50 }, { i: 5, n: 1, bytes: 7 },
      { dia: new Date(2026, 11, 20).getTime(), temas: 1, bytes: 10 }, { i: 6, n: 1, bytes: 10 },
    ])
    expect(h.total.temas).toBe(7)
  })

  it('sin registro: vacío; con todo roto: cero bajadas y los rotos contados', () => {
    expect(historialDe([], 0, false, AHORA)).toMatchObject({ hay: false, desde: null, total: { temas: 0, bytes: 0 }, temas: [] })
    expect(historialDe([], 3, true, AHORA)).toMatchObject({ hay: true, rotos: 3, total: { temas: 0 } })
  })
})

describe('con 100.000 bajadas y 200.000 archivos', () => {
  it('se lee, se arma y cada tecla del buscador compara texto ya preparado', () => {
    const t0 = Date.parse('2026-01-01T12:00:00Z')
    const lineas: string[] = []
    for (let i = 0; i < 100_000; i++) lineas.push(`${new Date(t0 + i * 300_000).toISOString().replace(/\.\d{3}Z$/, 'Z')}\t${4_000_000 + i}\tBiblioteca\\Artista ${i % 700}\\Disco ${i % 40}\\${String(i % 14).padStart(2, '0')} - Tema ${i % 5000}.flac`)
    const ms = (f: () => unknown) => { const a = performance.now(); f(); return performance.now() - a }
    let r!: ReturnType<typeof leerRegistroSubidas>, h!: HistorialCompartido, indice!: string[]
    const leer = ms(() => { r = leerRegistroSubidas(lineas.join('\n') + '\n') })
    const armar = ms(() => { h = historialDe(r.subidas, r.rotos, true, t0 + 400 * 86_400_000) })
    const preparar = ms(() => { indice = indiceTemas(h.temas) })
    let buscadas: ReturnType<typeof filasHistorial> = []
    const tecla = Math.max(...['t', 'te', 'tem', 'tema 4999'].map((b) => ms(() => { buscadas = filasHistorial(h, b, indice) })))
    const vista = ms(() => armarVista({ carpeta: 'X', temas: 1, existe: true, subidas: r.subidas, registro: null, ahora: t0 + 99_999 * 300_000 }))
    const carpetas = Array.from({ length: 10_000 }, (_, c) => ({ donde: `Artista ${c % 900} › Disco ${c}`, archivos: Array.from({ length: 20 }, (_, a) => `${String(a + 1).padStart(2, '0')} - Tema ${c}-${a}.flac`) }))
    const l: ListaCompartida = { carpeta: 'D:\\Biblioteca', existe: true, total: 200_000, tope: null, ms: 0, leida: 0, nada: null, prendido: true, soulseek: null, pendiente: null, viejo: false, ocultosSinMirar: false, sinLeer: 0, carpetas }
    let il!: ReturnType<typeof indiceLista>
    const prepararLista = ms(() => { il = indiceLista(l) })
    const teclaLista = Math.max(...['t', 'te', 'tema 9999-19'].map((b) => ms(() => filasLista(l, b, il))))
    console.log(`100.000 bajadas (${h.temas.length} temas distintos): leer ${leer.toFixed(0)} ms · armar ${armar.toFixed(0)} ms · preparar la búsqueda ${preparar.toFixed(0)} ms · cada tecla ${tecla.toFixed(0)} ms · vista de hoy ${vista.toFixed(0)} ms`)
    console.log(`200.000 archivos: preparar la búsqueda ${prepararLista.toFixed(0)} ms (una vez) · cada tecla ${teclaLista.toFixed(0)} ms`)
    expect(h.total.temas).toBe(100_000)
    expect(buscadas.filter((f) => 'i' in f)).toHaveLength(20)
    expect(filasLista(l, 'tema 9999-19', il)).toHaveLength(2)
    expect(tecla).toBeLessThan(150) // holgado para una PC ocupada: lo medido va arriba
    expect(teclaLista).toBeLessThan(250)
  })
})

describe('en la máquina', () => {
  it('el registro: de a lo nuevo (el renglón a medio escribir espera), entero de nuevo si se achica o cambia el principio', () => {
    const log = path.join(tmp, 'compartir-subidas.log')
    expect(registroLeido(log)).toEqual({ hay: false, subidas: [], rotos: 0 })
    fs.writeFileSync(log, renglon(dia(21, 9), 5_000_000, 'Biblioteca\\Gardel\\Volver.mp3') + '\nroto\n')
    expect(registroLeido(log)).toMatchObject({ hay: true, rotos: 1, subidas: [{ tema: 'Biblioteca\\Gardel\\Volver.mp3' }] })
    const h1 = historialAlDia(log, AHORA)
    expect(historialAlDia(log, AHORA)).toBe(h1) // sin cambios, el mismo armado
    fs.appendFileSync(log, renglon(dia(21, 10), 1, 'Biblioteca\\suelto.mp3') + '\n' + renglon(dia(21, 11), 1, 'Biblioteca\\a medio'))
    expect(registroLeido(log).subidas).toHaveLength(2) // el último todavía no terminó de escribirse
    fs.appendFileSync(log, '.mp3\n')
    expect(registroLeido(log).subidas.map((s) => s.tema)).toEqual(['Biblioteca\\Gardel\\Volver.mp3', 'Biblioteca\\suelto.mp3', 'Biblioteca\\a medio.mp3'])
    expect(historialAlDia(log, AHORA)).not.toBe(h1)
    fs.writeFileSync(log, renglon(dia(20, 9), 2, 'Biblioteca\\otro.mp3') + '\n') // empezó de nuevo
    expect(registroLeido(log)).toMatchObject({ rotos: 0, subidas: [{ tema: 'Biblioteca\\otro.mp3' }] })
  })

  it('el registro con 100.000 renglones: la primera vez entero, después solo lo nuevo', () => {
    const log = path.join(tmp, 'grande.log')
    const t0 = Date.parse('2026-01-01T12:00:00Z')
    fs.writeFileSync(log, Array.from({ length: 100_000 }, (_, i) => `${new Date(t0 + i * 60_000).toISOString().replace(/\.\d{3}Z$/, 'Z')}\t1000\tBiblioteca\\A ${i % 300}\\T ${i % 9000}.mp3`).join('\n') + '\n')
    let a = performance.now(); registroLeido(log); const primera = performance.now() - a
    fs.appendFileSync(log, `${iso(dia(22, 10))}\t1\tBiblioteca\\nuevo.mp3\n`)
    a = performance.now(); const r = registroLeido(log); const despues = performance.now() - a
    a = performance.now(); historialAlDia(log, AHORA); const armar = performance.now() - a
    a = performance.now(); historialAlDia(log, AHORA); const otraVez = performance.now() - a
    console.log(`registro de 100.000: primera leída ${primera.toFixed(0)} ms · después de una bajada ${despues.toFixed(1)} ms · armar el historial ${armar.toFixed(0)} ms · pedirlo otra vez ${otraVez.toFixed(2)} ms`)
    expect(r.subidas).toHaveLength(100_001)
    expect(despues).toBeLessThan(100)
    expect(otraVez).toBeLessThan(40)
  })

  it('la lista: guardada hasta Actualizar, hasta que sockseek vuelve a leer la carpeta o cambia lo privado; nada si no se comparte', async () => {
    let veces = 0
    const listar = async () => { veces++; return { carpetas: [{ donde: '', archivos: ['a.mp3'] }], total: 1, tope: null, ms: 1, leida: Date.now(), ocultosSinMirar: false, sinLeer: 0 } }
    const x = { carpeta: tmp, existe: true, nada: null as ListaCompartida['nada'], reglas: { completas: true, fuera: [] as string[] | null }, prendido: true, soulseek: null as ListaCompartida['soulseek'], pendiente: null }
    const lista = crearLista(() => x, listar)
    registerCompartidos({ registro: () => path.join(tmp, 'compartir-subidas.log'), lista })
    expect(await canales.get('napia:listaCompartida')!({}, false)).toMatchObject({ carpeta: tmp, total: 1, nada: null, viejo: false })
    await lista.lista(); expect(veces).toBe(1)
    await canales.get('napia:listaCompartida')!({}, true); expect(veces).toBe(2) // Actualizar
    await new Promise((r) => setTimeout(r, 5)); x.soulseek = { temas: 1, cuando: Date.now() }; await lista.lista(); expect(veces).toBe(3) // sockseek la volvió a leer
    await lista.lista(); expect(veces).toBe(3)
    x.reglas = { completas: true, fuera: ['X:\\privada'] }; await lista.lista(); expect(veces).toBe(4) // cambió lo privado
    x.nada = 'sin-base'
    expect(await lista.lista()).toMatchObject({ nada: 'sin-base', total: 0, carpetas: [] })
    expect(await lista.temas(x)).toBe(0) // el número de arriba dice lo mismo
    expect(veces).toBe(4)
    x.carpeta = null as unknown as string
    expect(await lista.lista()).toMatchObject({ carpeta: null, total: 0 })
    expect(await lista.temas(x)).toBeNull()
  })

  it('un recorrido que terminó con la carpeta desaparecida no queda guardado', async () => {
    const dir = path.join(tmp, 'se-va'); fs.mkdirSync(dir)
    let veces = 0
    const listar = async () => { veces++; fs.rmSync(dir, { recursive: true, force: true }); return { carpetas: [], total: 0, tope: null, ms: 1, leida: Date.now(), ocultosSinMirar: false, sinLeer: 1 } }
    const lista = crearLista(() => ({ carpeta: dir, existe: true, nada: null, reglas: { completas: true, fuera: [] }, prendido: true, soulseek: null, pendiente: null }), listar)
    await lista.lista(); await lista.lista()
    expect(veces).toBe(2)
    expect(formatoDe('03 - Té para tres.flac')).toBe('FLAC')
  })
})
