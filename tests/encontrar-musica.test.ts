// La primera pantalla encuentra la música sola (D239): mira la carpeta Música y los discos enchufados, solo nombres, con tope de tiempo y de
// cantidad, y un disco que no contesta no la traba. Las carpetas son inventadas: ninguna es de nadie.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { mirarLugar, type Entrada, type PedidoMirar } from '@paila/core/encontrar-musica'
import { encontrarMusica, type Arrancar } from '@paila/core/encontrar-hilos'
import type { TareaEncontrar } from '@paila/core/encontrarworker'
import { leerDiscos, leerUnidades } from '@paila/core/pendrives'
import { conCualEmpezar, masDe, type LugarConMusica } from '@paila/shared/musica-encontrada'

/** Un disco de mentira: «Carpeta/Otra» → cuántos temas (o los nombres de los archivos). */
type Arbol = Record<string, number | string[]>
const RAIZ = path.resolve('/disco-de-mentira')
function disco(arbol: Arbol, { niega = [] as string[] } = {}) {
  const dirs = new Map<string, Map<string, boolean>>([['', new Map()]])
  for (const [rel, que] of Object.entries(arbol)) {
    const partes = rel.split('/').filter(Boolean)
    partes.forEach((p, i) => {
      dirs.get(partes.slice(0, i).join('/'))!.set(p, true)
      const yo = partes.slice(0, i + 1).join('/')
      if (!dirs.has(yo)) dirs.set(yo, new Map())
    })
    const archivos = typeof que === 'number' ? Array.from({ length: que }, (_, i) => `tema ${i}.mp3`) : que
    for (const a of archivos) dirs.get(partes.join('/'))!.set(a, false)
  }
  const leidas: string[] = []
  const leer = (dir: string): Entrada[] => {
    const rel = path.relative(RAIZ, dir).split(path.sep).join('/')
    leidas.push(rel)
    if (niega.includes(rel)) throw new Error('EPERM')
    return [...dirs.get(rel)!].map(([name, esDir]) => ({ name, isDirectory: () => esDir, isFile: () => !esDir }))
  }
  return { leer, leidas }
}
const pedido = (o: Partial<PedidoMirar> = {}): PedidoMirar => ({ ruta: RAIZ, disco: true, tiempo: 5000, tope: 20_000, ...o })
const que = (arbol: Arbol, o: Partial<PedidoMirar> = {}) => mirarLugar(pedido(o), { leer: disco(arbol).leer }).map((h) => [path.relative(RAIZ, h.ruta).split(path.sep).join('/'), h.temas])

describe('qué carpeta de un disco se propone', () => {
  it('la que tiene la música, contada con todo lo que tiene adentro', () => {
    expect(que({ 'Música vieja/Los Faroles/Andén': 12, 'Música vieja/Marga Luz': 8, Fotos: 0 })).toEqual([['Música vieja', 20]])
  })
  it('baja hasta la que dice que es música, no hasta un solo disco', () => {
    expect(que({ 'Backup 2019/Música/Los Faroles/Andén': 12, 'Backup 2019/Papeles': 0 })).toEqual([['Backup 2019/Música', 12]])
    expect(que({ 'Varios/Los Faroles/Andén': 12 })).toEqual([['Varios/Los Faroles', 12]])
    expect(que({ 'Discos/Los Faroles/Andén': 12 })).toEqual([['Discos', 12]])
  })
  it('un pendrive con los discos sueltos, o con temas en la raíz, se propone entero', () => {
    expect(que({ A: 10, B: 11, C: 9, D: 10, E: 12 })).toEqual([['', 52]])
    expect(que({ '': 30, 'Los Faroles': 10 })).toEqual([['', 40]])
  })
  it('el disco del sistema nunca se propone entero, ni uno con programas', () => {
    expect(que({ '': 90, 'mp3 viejos': 60 }, { sistema: true })).toEqual([['mp3 viejos', 60]])
    expect(que({ A: 10, B: 11, C: 9, D: 10, E: 12, 'Program Files/Algo': 3 }).every(([r]) => r !== '')).toBe(true)
  })
  it('cuatro sonidos sueltos en un disco no son tu música; en la carpeta Música, un tema solo cuenta', () => {
    expect(que({ Videos: 4 })).toEqual([])
    expect(que({ '': 1 }, { disco: false })).toEqual([['', 1]])
  })
  it('una carpeta de samples no se propone como tu música; adentro de tu música, se cuenta', () => {
    expect(que({ Samples: 900, 'Música vieja': 40 })).toEqual([['Música vieja', 40]])
    expect(que({ 'Mi música/Samples': 900, 'Mi música/Marga Luz': 40 })).toEqual([['Mi música', 940]])
  })
  it('lo que copió Rekordbox a un pendrive queda avisado; tus carpetas del mismo disco, no', () => {
    const h = mirarLugar(pedido(), { leer: disco({ 'Contents/Marga Luz/Humo': 40, 'Música/Los Faroles': 60, 'PIONEER/rekordbox': 3 }).leer })
    expect(h.map((x) => [x.temas, x.rekordbox])).toEqual([[60, false], [40, true]])
  })
})

describe('dónde no entra', () => {
  it('ni al sistema, ni a los programas, ni a los juegos, ni a la papelera, ni a las otras personas de la compu', () => {
    const d = disco({ 'Windows/Media': 50, 'Program Files/Algo': 50, ProgramData: 50, 'Users/otra persona/Music': 50, '$Recycle.Bin/x': 50, 'SteamLibrary/juego': 50, '.oculta': 50, _PAILA: 50, Musica: 60 })
    expect(mirarLugar(pedido({ sistema: true }), { leer: d.leer }).map((h) => h.temas)).toEqual([60])
    expect(d.leidas.sort()).toEqual(['', 'Musica'])
  })
  it('un disco de otra compu enchufado sí se mira entre sus usuarios: ahí puede estar tu música de antes', () => {
    expect(que({ 'Users/vos/Music/Los Faroles': 30 })).toEqual([['Users/vos/Music', 30]])
  })
  it('una carpeta con .dll es de un programa: sus sonidos no son temas', () => {
    expect(que({ Editor: ['editor.exe', 'motor.dll'], 'Editor/sonidos': 80, Musica: 10 })).toEqual([['Musica', 10]])
  })
  it('lo que ya se cuenta por otro lado no se cuenta dos veces', () => {
    expect(que({ Musica: 30, 'Musica vieja': 20 }, { saltear: [path.join(RAIZ, 'Musica')] })).toEqual([['Musica vieja', 20]])
  })
  it('una carpeta que no deja entrar se saltea; si no deja entrar al disco, se sabe', () => {
    expect(mirarLugar(pedido(), { leer: disco({ Musica: 10, Privada: 10 }, { niega: ['Privada'] }).leer })[0].temas).toBe(10)
    expect(() => mirarLugar(pedido(), { leer: disco({ Musica: 10 }, { niega: [''] }).leer })).toThrow('EPERM')
  })
})

describe('los topes', () => {
  it('por cantidad: deja de contar y dice que hay más', () => {
    const arbol = Object.fromEntries(Array.from({ length: 50 }, (_, i) => [`Musica/disco ${i}`, 10]))
    const [h] = mirarLugar(pedido({ tope: 100 }), { leer: disco(arbol).leer })
    expect(h).toMatchObject({ temas: 100, mas: true })
    expect(mirarLugar(pedido(), { leer: disco(arbol).leer })[0]).toMatchObject({ temas: 500, mas: false })
  })
  it('por tiempo: lo que lleva contado, y mira primero donde el nombre dice que hay música', () => {
    let t = 0
    const d = disco({ ...Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`aaa ${i}/adentro`, 0])), 'zzz musica/uno': 20, 'zzz musica/dos': 20 })
    const [h] = mirarLugar(pedido({ tiempo: 400 }), { leer: (x) => { t += 100; return d.leer(x) }, ahora: () => t })
    expect(h).toMatchObject({ temas: 40, mas: true })
  })
  it('manda lo que lleva, para que valga si el disco se queda callado', () => {
    let t = 0
    const llegaron: number[] = [], d = disco({ 'Musica/a': 10, 'Musica/b': 10, 'Musica/c': 10 })
    mirarLugar(pedido(), { leer: (x) => { t += 400; return d.leer(x) }, ahora: () => t, parcial: (h) => llegaron.push(h[0]?.temas ?? 0) })
    expect(llegaron).toEqual([0, 0, 10, 20, 30])
  })
})

describe('la búsqueda entera', () => {
  const E = { ruta: path.resolve('/E'), nombre: 'TOSHIBA', externo: true }, D = { ruta: path.resolve('/D'), nombre: '', externo: false }
  const MUSICA = path.resolve('/casa/Music')
  const hallazgo = (ruta: string, temas: number, mas = false, rekordbox = false) => ({ ruta, temas, mas, rekordbox })
  /** Hilos de mentira: qué contesta cada uno (o nada: el disco dormido). */
  const hilos = (r: Record<string, Parameters<Parameters<Arrancar>[1]>[0][]>, visto: { cortados: number; tareas: TareaEncontrar[] } = { cortados: 0, tareas: [] }): Arrancar => (t, alContestar) => {
    visto.tareas.push(t)
    for (const m of r[t.que === 'discos' ? 'discos' : t.ruta] ?? []) setTimeout(() => alContestar(m), 1)
    return () => { visto.cortados++ }
  }
  const LIMITES = { total: 60, cada: 30, tope: 100 }

  it('la carpeta Música primero, los discos por cantidad y el pendrive de Rekordbox al final', async () => {
    const r = await encontrarMusica({ musica: MUSICA, discos: true }, hilos({
      discos: [{ fin: true, discos: [D, E] }], [MUSICA]: [{ fin: true, hallazgos: [hallazgo(MUSICA, 60)] }],
      [D.ruta]: [{ fin: true, hallazgos: [hallazgo(D.ruta, 900, false, true)] }], [E.ruta]: [{ fin: true, hallazgos: [hallazgo(path.join(E.ruta, 'Música vieja'), 11_400, true)] }],
    }), { ...LIMITES, total: 5000 })
    expect(r.lugares.map((l) => [l.tipo, l.temas, l.disco?.nombre])).toEqual([['musica', 60, undefined], ['carpeta', 11_400, 'TOSHIBA'], ['disco', 900, '']])
    expect(r).toMatchObject({ sinMirar: [], discosVistos: true })
  })
  it('un disco que no contesta no la traba: se dice cuál, se corta su hilo y lo demás vale', async () => {
    const visto = { cortados: 0, tareas: [] as TareaEncontrar[] }
    const r = await encontrarMusica({ musica: MUSICA, discos: true }, hilos({ discos: [{ fin: true, discos: [D, E] }], [MUSICA]: [{ fin: true, hallazgos: [hallazgo(MUSICA, 60)] }], [D.ruta]: [{ fin: false, hallazgos: [hallazgo(D.ruta, 30, true)] }] }, visto), LIMITES)
    expect(r.sinMirar).toEqual([E.ruta])
    expect(r.lugares.map((l) => [l.temas, l.mas])).toEqual([[60, false], [30, true]]) // el que se calló a mitad de camino: más de 30
    expect(visto.cortados).toBe(4)
  })
  it('si el sistema no dice qué discos hay, no se dice que no hay música en los discos', async () => {
    expect(await encontrarMusica({ musica: MUSICA, discos: true }, hilos({ [MUSICA]: [{ fin: true, hallazgos: [] }] }), LIMITES)).toEqual({ lugares: [], hayMas: false, sinMirar: [], discosVistos: false })
    expect(await encontrarMusica({ musica: MUSICA, discos: true }, hilos({ discos: [{ fin: true, error: 'no' }], [MUSICA]: [{ fin: true, error: 'EPERM' }] }), LIMITES)).toEqual({ lugares: [], hayMas: false, sinMirar: [MUSICA], discosVistos: false })
  })
  it('con más lugares de los que entran, quedan los de más temas y se avisa', async () => {
    const r = await encontrarMusica({ musica: MUSICA, discos: true }, hilos({ discos: [{ fin: true, discos: [D, E] }], [MUSICA]: [{ fin: true, hallazgos: [hallazgo(MUSICA, 7)] }],
      [D.ruta]: [{ fin: true, hallazgos: [1, 2, 3].map((i) => hallazgo(path.join(D.ruta, `${i}`), i * 100)) }], [E.ruta]: [{ fin: true, hallazgos: [hallazgo(path.join(E.ruta, 'x'), 150)] }] }), { ...LIMITES, total: 5000 })
    expect([r.hayMas, r.lugares.map((l) => l.temas)]).toEqual([true, [7, 300, 200, 150]])
  })
  it('lo que ya es de la biblioteca no se vuelve a proponer', async () => {
    const visto = { cortados: 0, tareas: [] as TareaEncontrar[] }
    await encontrarMusica({ musica: MUSICA, discos: true, yaEstan: [path.dirname(MUSICA), path.join(E.ruta, 'Rock')], sistema: D.ruta }, hilos({ discos: [{ fin: true, discos: [E] }], [E.ruta]: [{ fin: true, hallazgos: [] }] }, visto), LIMITES)
    expect(visto.tareas.map((t) => (t.que === 'mirar' ? [t.ruta, t.saltear] : t.que))).toEqual(['discos', [E.ruta, [path.dirname(MUSICA), path.join(E.ruta, 'Rock'), MUSICA]]])
  })
  it('en la prueba con personas no pregunta por los discos', async () => {
    const visto = { cortados: 0, tareas: [] as TareaEncontrar[] }
    const r = await encontrarMusica({ musica: MUSICA, discos: false }, hilos({ [MUSICA]: [{ fin: true, hallazgos: [hallazgo(MUSICA, 9)] }] }, visto), LIMITES)
    expect(visto.tareas).toHaveLength(1)
    expect(r).toMatchObject({ discosVistos: true, lugares: [{ temas: 9 }] })
  })
})

describe('con carpetas de verdad (inventadas)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-encontrar-'))
  afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
  it('cuenta por el nombre: ni los abre ni les mira el tamaño', () => {
    fs.mkdirSync(path.join(dir, 'Música vieja', 'Ñandú'), { recursive: true })
    for (let i = 0; i < 6; i++) fs.writeFileSync(path.join(dir, 'Música vieja', 'Ñandú', `${i}.flac`), '')
    fs.writeFileSync(path.join(dir, 'Música vieja', 'tapa.jpg'), '')
    expect(mirarLugar({ ruta: dir, disco: true, tiempo: 5000, tope: 100 })).toEqual([{ ruta: path.join(dir, 'Música vieja'), temas: 6, mas: false, rekordbox: false }])
  })
})

describe('lo que se dice', () => {
  it('«más de» nunca dice más de lo que contó', () => {
    expect([11_483, 20_000, 940, 57, 7].map(masDe)).toEqual([11_000, 20_000, 900, 50, 7])
  })
  const l = (tipo: LugarConMusica['tipo'], temas: number, rekordbox = false): LugarConMusica => ({ ruta: `${tipo}${temas}`, tipo, temas, mas: false, disco: null, rekordbox })
  it('viene elegida la carpeta Música, salvo que esté casi vacía y haya música en otro lado', () => {
    expect(conCualEmpezar([l('musica', 2140), l('carpeta', 11_000)])?.temas).toBe(2140)
    expect(conCualEmpezar([l('musica', 3), l('carpeta', 11_000)])?.temas).toBe(11_000)
    expect(conCualEmpezar([l('musica', 3), l('disco', 900, true)])?.temas).toBe(3)
    expect(conCualEmpezar([l('disco', 900, true)])?.temas).toBe(900)
    expect(conCualEmpezar([])).toBeNull()
  })
  it('los discos que dice Windows: los de adentro y los de afuera', () => {
    const texto = 'C|NVMe|Fixed|\r\nE|USB|Fixed|TOSHIBA|2\r\n|x|y|z\r\n'
    expect(leerDiscos(texto)).toEqual([{ ruta: 'C:\\', nombre: '', externo: false }, { ruta: 'E:\\', nombre: 'TOSHIBA|2', externo: true }])
    expect(leerUnidades(texto)).toEqual([{ ruta: 'E:\\', nombre: 'TOSHIBA|2' }])
  })
})
