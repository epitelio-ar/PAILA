// NAPIA, «Elegir cuál» (E185, 30/12): un tema que alguien tiene, pero no como se pidió. Qué versiones se muestran y cómo se dice en qué
// difieren; que la elegida entre primera en la fila sin tocar lo que baja; y, con el sockseek de mentira, que baje ese archivo y ningún
// otro aunque sea de menos calidad, que se revise igual si es trucho, y que si esa persona ya no está se diga y se pueda elegir otra.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { candidatosRed, type Candidato } from '@paila/core/sockseek/mirado'
import { dirigirElegidos, elegidaEsOtra, idDe, opcionesDeElegida, sumarElegida, versionesDe } from '@paila/core/sockseek/versiones'
import { Tanda, entradaDe } from '@paila/core/sockseek/tanda'
import { ELEGIDA_NO_SE_PIDIO, ELEGIDA_SE_CORTO, ELEGIDA_SE_FUE, sePuedeElegir, yaNoSirve } from '@paila/shared/napia-en-curso'
import { duracionDe, enQueDifiere, formatoDe } from '@paila/shared/napia-versiones'
import type { NapiaList } from '@paila/shared/napia'
import { LENTITUD, escalar } from '@paila/core/sockseek/lentitud'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import { bajarContinua } from './fixtures/napia-continua'
import { OPCIONES, hacerAudios } from './fixtures/napia-lista'

const c = (usuario: string, archivo: string, x: Partial<Candidato> = {}): Candidato => ({ usuario, archivo, calidad: 'mp3', lugar: true, ...x })
const pedido = { artist: 'DJ Terraza', title: 'Sudestada', duration: 221, calidad: 'buena' as const }

describe('las versiones que hay', () => {
  it('la búsqueda trae los kbps y la duración que dice cada archivo', () => {
    const r = candidatosRed(JSON.stringify([{ User: { Username: 'ana', HasFreeUploadSlot: true }, File: { Filename: 'm\\Sudestada.mp3', Bitrate: 192, Length: 221 } }, { User: { Username: 'beto' }, File: { Filename: 'm\\Sudestada.flac' } }]))
    expect(r[0]).toMatchObject({ kbps: 192, duracion: 221 })
    expect(r[1]).not.toHaveProperty('kbps')
  })
  it('dicen formato, duración y en qué difieren, la más parecida primero', () => {
    const v = versionesDe([c('beto', 'x\\Sudestada.flac', { calidad: 'flac', duracion: 312 }), c('ana', 'x\\Sudestada.mp3', { kbps: 192, duracion: 222 })], pedido)
    expect(v.map((x) => [formatoDe(x), duracionDe(x), enQueDifiere(x)])).toEqual([
      ['MP3 192', '3:42', 'es la duración que pediste, con menos calidad'], ['FLAC', '5:12', 'dura 1:31 más: puede ser otra versión'],
    ])
  })
  it('la misma versión en varias personas es una sola, y se baja de quien tiene lugar', () => {
    const v = versionesDe([c('ana', 'a\\S.mp3', { kbps: 192, duracion: 221, lugar: false }), c('beto', 'b\\S.mp3', { kbps: 192, duracion: 223 })], pedido)
    expect(v).toHaveLength(1)
    expect(v[0]).toMatchObject({ personas: 2, conLugar: true, id: 'beto|b\\S.mp3' })
  })
  it('sin saber la duración no se inventa; si el nombre dice que es otra, se dice y va al final', () => {
    const v = versionesDe([c('ana', 'a\\Sudestada (Remix).flac', { calidad: 'flac', duracion: 221 }), c('beto', 'b\\Sudestada.mp3', { kbps: 128 })], pedido)
    expect(v.map(enQueDifiere)).toEqual(['con menos calidad que la que pediste', 'dice «remix»: es otra versión'])
    expect(versionesDe([c('a', 'S.flac', { calidad: 'flac', duracion: 221 })], { ...pedido, duration: null }).map(enQueDifiere)).toEqual(['con la calidad que pediste'])
  })
  it('lo que ya se probó y no estaba no se ofrece de nuevo; nunca más de seis', () => {
    const muchas = Array.from({ length: 20 }, (_, i) => c(`u${i}`, `S${i}.mp3`, { kbps: 100 + i, duracion: 221 }))
    expect(versionesDe(muchas, pedido)).toHaveLength(6)
    expect(versionesDe([muchas[0]], pedido, new Set([idDe(muchas[0])]))).toEqual([])
  })
})

describe('la elegida en la tanda', () => {
  const lista: NapiaList = { name: 'Fiesta', source: 'texto', skipped: [], tracks: ['Sudestada', 'Volver'].map((title) => ({ artist: 'A', title, album: 'Disco', duration: 200, tapa: 't' })) }
  const otra: NapiaList = { ...lista, name: 'Auto' }
  const armada = () => { const t = new Tanda(); const a = t.sumar(lista), b = t.sumar(otra); t.empezar(a.id, 'C:\\N\\Fiesta'); return { t, a, b } }
  const mp3 = c('ana', 'x\\01 Sudestada.mp3', { kbps: 192 })

  it('va primera en la fila, detrás de la que baja, y no la toca', () => {
    const { t, a, b } = armada(), it1 = sumarElegida(t, a.id, { artist: 'A', title: 'Sudestada' }, mp3)!
    expect(t.items.map((i) => i.id)).toEqual([a.id, it1.id, b.id])
    expect(t.actual?.id).toBe(a.id)
    expect(it1).toMatchObject({ reintento: true, eleccion: true, list: { name: 'Fiesta', tracks: [{ album: 'Disco', duration: 200, tapa: 't', origen: { artist: 'A', title: 'Sudestada' }, elegido: { usuario: 'ana', dice: 'MP3 192' } }] } })
  })
  it('dos elegidas se bajan juntas; elegir otra versión del mismo tema cambia la elección', () => {
    const { t, a } = armada()
    sumarElegida(t, a.id, { artist: 'A', title: 'Sudestada' }, mp3)
    sumarElegida(t, a.id, { artist: 'A', title: 'Volver' }, c('beto', 'x\\Volver.flac', { calidad: 'flac' }))
    sumarElegida(t, a.id, { artist: 'A', title: 'Sudestada' }, c('caro', 'x\\S.flac', { calidad: 'flac' }))
    const mias = t.items.filter((i) => i.eleccion)
    expect(mias).toHaveLength(1)
    expect(mias[0].list.tracks.map((x) => `${x.title}:${x.elegido!.dice}:${x.elegido!.usuario}`)).toEqual(['Volver:FLAC:beto', 'Sudestada:FLAC:caro'])
  })
  it('dos archivos que se llaman igual van en pasadas distintas (sockseek los nombra por el archivo)', () => {
    const { t, a } = armada()
    sumarElegida(t, a.id, { artist: 'A', title: 'Sudestada' }, c('ana', 'x\\Track 01.mp3'))
    sumarElegida(t, a.id, { artist: 'A', title: 'Volver' }, c('beto', 'y\\Track 01.mp3'))
    expect(t.items.filter((i) => i.eleccion)).toHaveLength(2)
  })
  it('elegida desde la búsqueda a fondo, cuenta como el tema que se pidió', () => {
    const { t, a } = armada()
    t.sumar({ ...lista, tracks: [{ artist: 'A', title: 'Sudest', album: null, duration: null, origen: { artist: 'A', title: 'Sudestada' } }], de: a.id }, { reintento: true, ronda: 0 })
    expect(sumarElegida(t, a.id, { artist: 'A', title: 'Sudest' }, mp3)!.list.tracks[0]).toMatchObject({ title: 'Sudestada', duration: 200, origen: { artist: 'A', title: 'Sudestada' } })
  })
  it('con dos listas que se llaman igual, va con la suya; si la lista ya no está, no se pierde callado', () => {
    const { t, a } = armada(), igual = t.sumar({ ...lista, tracks: [{ artist: 'A', title: 'Sudestada', album: 'Otro disco', duration: 99 }] })
    expect(sumarElegida(t, igual.id, { artist: 'A', title: 'Sudestada' }, mp3)!.list).toMatchObject({ de: igual.id, tracks: [{ album: 'Otro disco' }] })
    expect(sumarElegida(t, a.id, { artist: 'A', title: 'Sudestada' }, mp3)!.list).toMatchObject({ de: a.id, tracks: [{ album: 'Disco' }] })
    expect(sumarElegida(t, 'no está', { artist: 'A', title: 'Sudestada' }, mp3)).toBeNull()
  })
  it('con lo elegido la calidad pedida ya no manda; con lo demás, sí', () => {
    const o = { ...OPCIONES('sinperdida'), notaMinima: 'A' as const }
    expect(opcionesDeElegida({ eleccion: true }, o)).toMatchObject({ calidad: 'cualquiera', notaMinima: null })
    expect(opcionesDeElegida({}, o)).toBe(o)
  })
  it('otra versión se queda con su nombre: no se le pone el del tema pedido', () => {
    const f = (archivo: string) => [{ artist: 'A', title: 'Sudestada', elegido: { usuario: 'u', archivo, dice: '' } }]
    expect([elegidaEsOtra(f('x\\Sudestada (Remix).mp3'), f('')[0]), elegidaEsOtra(f('x\\Sudestada.mp3'), f('')[0])]).toEqual([true, false])
  })
})

describe('bajar la elegida (sockseek de mentira)', () => {
  let dir = '', a: ReturnType<typeof hacerAudios>
  beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-elegida-')); a = hacerAudios(dir) })
  afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }) })
  const bajar = (nombre: string, fuentes: Parameters<typeof bajarContinua>[2], usuario: string, archivo: string) => bajarContinua(path.join(dir, nombre), 'cualquiera', fuentes, {
    jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, eleccion: true, dirigir: dirigirElegidos([{ artist: 'A', title: 'Uno', elegido: { usuario, archivo, dice: 'MP3' } }]),
  })

  it('baja ese archivo, de esa persona, y queda marcado', async () => {
    const m = a('m320.mp3'), r = await bajar('ok', { Uno: [['ana', m], ['beto', m]] }, 'beto', `x\\${path.basename(m)}`)
    expect(r.porTitulo('Uno')).toMatchObject({ state: 'bajado', fuente: 'beto', elegido: true })
    expect(r.corridas).toHaveLength(1)
    const t = new Tanda(), it1 = t.sumar({ name: 'L', source: '', skipped: [], tracks: [] })
    expect(entradaDe(it1, r.tracks, '2026-12-30T00:00:00.000Z', '')?.llegaron[0]).toMatchObject({ title: 'Uno', elegido: true })
  }, 60_000)

  /** Dos elegidos de a uno por vez: el primero se queda clavado, la corrida se relanza y el segundo todavía no se había pedido. */
  const dosElegidos = async (modo: 'muda' | 'lenta') => {
    const uno = path.join(dir, `uno-${modo}.mp3`), dos = path.join(dir, `dos-${modo}.mp3`), otro = path.join(dir, `dos-de-otro-${modo}.mp3`)
    for (const f of [uno, dos, otro]) fs.copyFileSync(a('m320.mp3'), f)
    const e = (title: string, usuario: string, f: string) => ({ artist: 'A', title, elegido: { usuario, archivo: `x\\${path.basename(f)}`, dice: 'MP3' } })
    return bajarContinua(path.join(dir, modo), 'cualquiera', { Uno: [['ana', uno, modo]], Dos: [['zoe', otro], ['beto', dos]] }, {
      jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, eleccion: true, dirigir: dirigirElegidos([e('Uno', 'ana', uno), e('Dos', 'beto', dos)]),
    })
  }
  it('si la corrida se clava y se relanza, el otro elegido también va derecho a su archivo: nunca por el nombre', async () => {
    const r = await dosElegidos('muda')
    expect(r.corridas).toHaveLength(2)
    expect(r.porTitulo('Dos')).toMatchObject({ state: 'bajado', fuente: 'beto', archivo: 'x\\dos-muda.mp3', elegido: true })
    for (const x of r.entradas) expect(x).not.toMatch(/A,(Uno|Dos)/)
  }, 60_000)

  it('la que baja lento no se corta mientras lleguen datos, y mientras tanto no se la da por ida', async () => {
    const f = path.join(dir, 'tortuga.mp3'); fs.copyFileSync(a('m320.mp3'), f)
    const r = await bajarContinua(path.join(dir, 'tortuga'), 'cualquiera', { Uno: [['ana', f, 'tortuga']] }, {
      jobs: 1, lentitud: escalar(LENTITUD, 0.005), atasco: { espera: 400 }, eleccion: true, dirigir: dirigirElegidos([{ artist: 'A', title: 'Uno', elegido: { usuario: 'ana', archivo: 'x\\tortuga.mp3', dice: 'MP3' } }]),
    })
    expect(r.porTitulo('Uno')).toMatchObject({ state: 'bajado', fuente: 'ana', elegido: true })
    expect(r.corridas).toHaveLength(1)
  }, 60_000)
  it('si de verdad se cortó, lo dice sin culpar a nadie y esa misma se puede elegir de nuevo', async () => {
    const r = await dosElegidos('muda'), t = r.porTitulo('Uno')
    expect(t).toMatchObject({ state: 'fallo', motivo: ELEGIDA_SE_CORTO, detail: 'No terminó de llegar. Pedila de nuevo o elegí otra.' })
    expect([sePuedeElegir(t), yaNoSirve(t)]).toEqual([true, false])
  }, 60_000)

  it('parada y seguida, con otra copia apartada de antes: va derecho al archivo elegido', async () => {
    const inflado = a('inflado.mp3'), bueno = path.join(dir, 'elegido-despues.mp3'), base = path.join(dir, 'seguida')
    fs.copyFileSync(a('m320.mp3'), bueno)
    let llego = false
    const antes = await bajarContinua(base, 'cualquiera', { Uno: [['ana', inflado], ['beto', bueno]] }, {
      jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, frenar: () => llego, alEvento: (e) => { if (e.tipo === 'fin') llego = true },
    })
    expect(antes.porTitulo('Uno').fuente).toBe('ana')
    const r = await bajarContinua(base, 'cualquiera', { Uno: [['zoe', a('m320.mp3')], ['beto', bueno]] }, {
      jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, eleccion: true, dirigir: dirigirElegidos([{ artist: 'A', title: 'Uno', elegido: { usuario: 'beto', archivo: 'x\\elegido-despues.mp3', dice: 'MP3' } }]),
    })
    expect(r.porTitulo('Uno')).toMatchObject({ state: 'bajado', fuente: 'beto', elegido: true })
    expect(r.entradas).toEqual(['"slsk://beto/x/elegido-despues.mp3"'])
  }, 60_000)

  it('con el índice tomado no se puede pedir ese archivo: queda sin bajar y se dice, no baja otro por el nombre', async () => {
    const m = a('m320.mp3'), base = path.join(dir, 'tomado'), { indice } = rutasTrabajo(path.join(base, 'datos'), 'Lista')
    fs.mkdirSync(path.dirname(indice), { recursive: true })
    fs.writeFileSync(indice, 'filepath,artist,album,title,length,tracktype,state,failurereason\nC:/x/de otro.mp3,,,m320,-1,0,1,0\n', { mode: 0o444 }) // no se deja escribir
    const r = await bajarContinua(base, 'cualquiera', { Uno: [['ana', m]] }, {
      jobs: 1, lentitud: escalar(LENTITUD, 0.02), atasco: { espera: 1500 }, eleccion: true, dirigir: dirigirElegidos([{ artist: 'A', title: 'Uno', elegido: { usuario: 'ana', archivo: 'x\\m320.mp3', dice: 'MP3' } }]),
    })
    expect(r.porTitulo('Uno')).toMatchObject({ state: 'fallo', motivo: ELEGIDA_NO_SE_PIDIO })
    expect([sePuedeElegir(r.porTitulo('Uno')), yaNoSirve(r.porTitulo('Uno'))]).toEqual([true, false])
    expect(r.corridas).toHaveLength(0)
    fs.chmodSync(indice, 0o666)
  }, 60_000)

  it('si esa persona ya no está, lo dice, no baja otro y se puede elegir de nuevo', async () => {
    const m = a('m320.mp3'), r = await bajar('sefue', { Uno: [['ana', m]] }, 'nadie', 'x\\otro.mp3')
    expect(r.porTitulo('Uno')).toMatchObject({ state: 'fallo', motivo: ELEGIDA_SE_FUE, detail: 'Esa persona ya no está, o no lo mandó. Elegí otra.' })
    expect([sePuedeElegir(r.porTitulo('Uno')), yaNoSirve(r.porTitulo('Uno'))]).toEqual([true, true])
    expect(r.corridas).toHaveLength(1)
  }, 60_000)

  it('si es trucha se aparta igual, no se busca otra sola, y se puede elegir de nuevo', async () => {
    const inflado = a('inflado.mp3'), r = await bajar('trucha', { Uno: [['ana', inflado], ['beto', a('m320.mp3')]] }, 'ana', `x\\${path.basename(inflado)}`)
    expect(r.porTitulo('Uno').calidad?.estado).toBe('soloFalsa')
    expect(sePuedeElegir(r.porTitulo('Uno'))).toBe(true)
    expect(r.corridas).toHaveLength(1)
    expect(fs.readdirSync(path.join(r.carpeta, 'descartados')).length).toBeGreaterThan(0)
  }, 60_000)
})
