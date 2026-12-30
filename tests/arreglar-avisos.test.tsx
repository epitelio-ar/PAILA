// Lo que Arreglar dice antes de aplicar, con archivos y base de verdad (inventados) y la pantalla dibujada: las listas .m3u que dejan de
// encontrar temas, lo que la copia que queda toma de la que se va (y que el botón lo aplica de verdad, y se deshace), y los discos que
// esperan enteros. Además, el renglón de las tapas.
import path from 'node:path'
import fs from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApplyOptions, LecturaArreglar, Visto } from '@paila/shared/types'
import { loQueAplica, type FilaParte, type ParteConCambios } from '@paila/shared/arreglar-partes'
import type { LibraryStats } from '@paila/shared/tableview'
import { ponerIdioma } from '@paila/shared/idioma'
import { aplicarTodo } from '@paila/core/aplicar'
import { esperanRepetidos, lugaresDeHoy, planDeHoy } from '@paila/core/arreglar-hoy'
import { conSusTemas, leerListas } from '@paila/core/listas-rotas'
import { leerRevision } from '@paila/core/revision'
import { decidir, elegirCarpetas } from '@paila/core/revision-armar'
import { apagar, claveCambio } from '@paila/core/revision-apagados'
import { guardarRepetidos } from '@paila/core/repetidos-guardados'
import { armar, type Bib } from './arreglar-base'
import { vistosDe } from '../apps/paila/ui/src/aplicarOpciones'
import { grupoDe } from './repetidos-base'
import { ayudas, boton, cerrar, dibujar, respirar } from './pantalla-viva'

const estado = vi.hoisted(() => ({ tapas: 0, sinRevisar: 0, repetidos: { n: 0 } as { n: number | null; espera?: string } }))
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => ({ grupos: { sonido: { n: 0 }, tapas: { n: estado.tapas, aparte: estado.sinRevisar }, repetidos: estado.repetidos } }) }))
vi.mock('../apps/paila/ui/src/Tapas', () => ({ Tapa: () => null }))
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} })

const REGLA = { rule: '%artista%/%album%/%titulo%', dest: 'Biblioteca' }
type T = [string, Record<string, string>]
const disco = (carpeta: string, n: number, o: Record<string, string> = {}, desde = 1): T[] =>
  Array.from({ length: n }, (_, i): T => [`${carpeta}/0${i + desde} - Tema ${i + desde}.mp3`, { artist: 'Soda', title: `Tema ${i + desde}`, album: 'Salón', track: `${i + desde}`, date: '1984', ...o }])
const FLAC = (n: number, o: Record<string, string> = {}): T => [`Sueltos/FLAC/Tema ${n}.flac`, { artist: 'Soda', title: `Tema ${n}`, ...o }]
const mp3 = (n: number) => `Discos/Salón/0${n} - Tema ${n}.mp3`

let b: Bib, pedidas = 0
const leer = async (): Promise<LecturaArreglar> => {
  const plan = planDeHoy(b.db, b.d.organizer)
  return { revision: leerRevision(b.db, b.d.changes, b.d.organizer), hoy: lugaresDeHoy(b.db, plan), enRecibidos: 0, enRekordbox: [], esperanRepetidos: esperanRepetidos(plan) }
}
const raices = () => b.lib.roots().map((r) => ({ id: r.id, path: r.path, available: true, rules: [] }))
const paila = { onEstado: () => () => {}, arreglar: leer, armarRevision: async () => {}, coverThumb: async () => null, playerTracks: async () => [],
  listasDeMusica: async () => { pedidas++; return conSusTemas(b.db, await leerListas(raices()), raices()) } }
vi.stubGlobal('window', Object.assign(new EventTarget(), { paila }))
vi.stubGlobal('document', new EventTarget())
const { default: Arreglar } = await import('../apps/paila/ui/src/Arreglar')
const { default: ArreglarPuerta } = await import('../apps/paila/ui/src/ArreglarPuerta')
const { DiscosEsperan, NoToman } = await import('../apps/paila/ui/src/ArreglarAvisos')
const { GruposOrdenar } = await import('../apps/paila/ui/src/OrdenarGrupos')
const { preguntasDe } = await import('../apps/paila/ui/src/arreglarEspera')
const { resumenDe, sinSuCopia, tomasDe } = await import('../apps/paila/ui/src/arreglarHereda')
const { tomarPestana } = await import('../apps/paila/ui/src/albumsPestana')
const { armarArreglar } = await import('../apps/paila/ui/src/hooks/useArreglar')

let hecho: Awaited<ReturnType<typeof aplicarTodo>> | null = null
const onApply = async (vistos: Visto[], o?: ApplyOptions) => { hecho = await aplicarTodo(b.d, { ...o, vistos }); return hecho as never }
const puerta = (parte: ParteConCambios) => <ArreglarPuerta parte={parte} onApply={onApply} onStaged={() => {}} onGo={() => {}} onPlay={() => {}} />
const alDia = async () => { await armarArreglar(); await respirar(); cerrar() }
/** Leer las listas pasa por el disco: se dibuja hasta que deja de decir que está mirando. */
const ver = async (parte: ParteConCambios) => {
  let t = await dibujar(puerta(parte))
  for (let k = 0; k < 40 && /Mirando si alguna lista/.test(t); k++) { await new Promise((si) => setTimeout(si, 25)); t = await dibujar(puerta(parte)) }
  return t
}
const quedarse = (pares: [string, string][]) => {
  const ids = pares.map((p) => p.map(b.id))
  guardarRepetidos(b.db, ids.map((x) => grupoDe(b.db, x)))
  for (const c of leerRevision(b.db, b.d.changes, b.d.organizer).decidir) if (c.tipo === 'par') decidir(b.d, c.clave, { quedaId: c.items.find((i) => ids.some((x) => x[0] === i.id))!.id })
}
const lista = (rel: string, temas: string[]) => { fs.mkdirSync(path.dirname(b.M(rel)), { recursive: true }); fs.writeFileSync(b.M(rel), `#EXTM3U\n${temas.join('\n')}\n`) }
afterEach(() => { cerrar(); ponerIdioma('es'); hecho = null })

describe('la copia que queda toma el lugar de la que se va', () => {
  it('se lee antes, el botón lo aplica entero y Deshacer deja todo como estaba', async () => {
    b = await armar([...disco('Discos/Salón', 3), FLAC(1)])
    lista('Listas/Salón entero.m3u', [1, 2, 3].map((n) => `../${mp3(n)}`)); lista('Listas/Otra.m3u', [`../${mp3(3)}`])
    const antes = b.disco()
    quedarse([[FLAC(1)[0], mp3(1)]]); await alDia()
    const t = await ver('repetidos')
    expect(t).toContain('El FLAC toma el lugar del MP3 en el disco «Salón»: número y año.')
    expect(t).toContain('y 1 toma su lugar en el disco'); expect(boton(/^Mandar/)!.texto).toBe('Mandar 1 copia a la papelera')
    expect(t).toMatch(/1 lista tuya deja de encontrar 1 tema/)
    expect(ayudas()).toContain('Salón entero.m3u: 1 de 3'); expect(ayudas()).not.toContain('Otra')
    await boton(/^Mandar 1 copia a la papelera$/)!.apretar(); await vi.waitFor(() => expect(hecho).toBeTruthy(), 20_000)
    expect(hecho!.failed).toEqual([])
    expect(b.nombres()).toEqual(['Discos/Salón/01 - Tema 1.flac', 'Discos/Salón/02 - Tema 2.mp3', 'Discos/Salón/03 - Tema 3.mp3', 'Listas/Otra.m3u', 'Listas/Salón entero.m3u'])
    expect({ ...(b.db.prepare('SELECT album, track, year FROM files WHERE rel_path = ?').get('Discos/Salón/01 - Tema 1.flac') as object) }).toEqual({ album: 'Salón', track: '1', year: '1984' })
    await b.hist.undo('aplicar', hecho!.tanda!)
    expect(b.disco()).toEqual(antes)
  }, 90_000)
  it('el botón manda lo suyo y lo heredado (loQueAplica), y destildar un dato lo saca de lo que manda; también con «no tocar mis carpetas»', async () => {
    b = await armar([...disco('Discos/Salón', 3), FLAC(1)]); elegirCarpetas(b.d, null)
    quedarse([[FLAC(1)[0], mp3(1)]])
    const f1 = b.id(FLAC(1)[0]), mandar = async () => {
      await alDia(); expect(await ver('repetidos')).toContain('toma el lugar del MP3')
      let vistos: Visto[] = []
      const p = b.partes().repetidos
      cerrar(); await dibujar(<ArreglarPuerta parte="repetidos" onApply={async (v) => { vistos = v; return 'x' }} onStaged={() => {}} onGo={() => {}} onPlay={() => {}} />)
      await boton(/^Mandar/)!.apretar(); await respirar()
      expect(vistos).toEqual(vistosDe(loQueAplica(p)))
      return vistos.filter((v) => v.fileId === f1).length
    }
    expect(await mandar()).toBe(4) // disco, número, año y su lugar
    apagar(b.db, [claveCambio(f1, 'year')])
    expect(await mandar()).toBe(3)
  }, 60_000)
  it('varias juntas, en un renglón; lo destildado no se promete', () => {
    const f = (id: number, campo: string, x: Partial<FilaParte> = {}) => ({ clave: `${campo}|${id}`, fileId: id, rel: `S/${id}.flac`, campo, antes: null, despues: 'x', on: true, ...x }) as FilaParte
    const papelera = [1, 2].map((n) => f(n + 10, 'papelera', { rel: `D/${n}.mp3`, antes: `S/${n}.flac`, despues: null }))
    const hereda = [1, 2].flatMap((n) => [f(n, 'album', { despues: 'Salón' }), f(n, 'track'), f(n, 'cover', { on: n === 1 }), f(n, 'mover', { despues: `D/${n}.flac` })])
    expect(resumenDe([...tomasDe(papelera, hereda).values()])).toEqual({ cuantas: 2, lugar: true, discos: ['Salón'], datos: ['track', 'cover'], formatos: null })
    expect(resumenDe([...tomasDe(papelera, hereda.map((x) => ({ ...x, on: false }))).values()])).toBeNull()
    // sin cambiar de lugar, el disco se nombra como un dato más
    expect(resumenDe([...tomasDe(papelera.slice(0, 1), hereda.slice(0, 2)).values()])).toMatchObject({ lugar: false, discos: [], datos: ['album', 'track'] })
    // la que se fue en un Aplicar cortado: lo que falta no se esconde
    expect(sinSuCopia(papelera.slice(0, 1), hereda).map((x) => x.fileId)).toEqual([2, 2, 2, 2])
  })
  it('con «no tocar mis carpetas», «Arreglar todo junto» avisa que Rekordbox pierde a la que toma el lugar', async () => {
    b = await armar([...disco('Discos/Salón', 3), FLAC(1)]); elegirCarpetas(b.d, null)
    b.db.prepare("INSERT INTO rb_ids (file_id, track_id, source) VALUES (?, '1', 'rekordbox')").run(b.id(FLAC(1)[0]))
    quedarse([[FLAC(1)[0], mp3(1)]])
    const t = await dibujar(<GruposOrdenar rev={(await leer()).revision} onTildar={() => {}} onCambiarCarpetas={() => {}} />)
    expect(t).toMatch(/1 tema que está en Rekordbox cambia de lugar/)
  }, 60_000)
  it('son de discos distintos: lo dice y nombra los discos', async () => {
    const t = await dibujar(<NoToman cuales={[{ fileId: 1, rel: 'Sueltos/Tema 1.flac', discos: ['El último concierto', 'Salón'] }]} />)
    expect(t).toMatch(/Tema 1\.flac no toma ningún disco: las copias que se van son de discos distintos \(«El último concierto» y «Salón»\)/)
    expect(await dibujar(<NoToman />)).toBe('')
  })
})

describe('las listas .m3u', () => {
  it('sin listas rotas no dice nada, y en los nombres ni las mira', async () => {
    b = await armar([...disco('Rock/Salón', 2), ['Rock/x.mp3', { artist: 'Virus', title: 'Otro' }]])
    elegirCarpetas(b.d, REGLA); await alDia()
    expect(await ver('carpetas')).not.toMatch(/lista/)
    pedidas = 0; cerrar(); await ver('nombres'); expect(pedidas).toBe(0)
  }, 60_000)
  it('varias: cuántas, cuántos temas entre todas y cuáles; con las listas sin leer, lo dice', async () => {
    b = await armar([...disco('Rock/Salón', 2)])
    lista('Listas/A.m3u', [1, 2].map((n) => `../Rock/Salón/0${n} - Tema ${n}.mp3`)); lista('Listas/B.m3u8', ['../Rock/Salón/01 - Tema 1.mp3'])
    elegirCarpetas(b.d, REGLA); await alDia()
    expect(await ver('carpetas')).toMatch(/2 listas tuyas dejan de encontrar temas: 3 entre todas/)
    expect(ayudas()).toContain('A.m3u: 2 de 2 · B.m3u8: 1 de 1')
    const bien = paila.listasDeMusica; paila.listasDeMusica = async () => { throw new Error('x') }
    cerrar(); expect(await ver('carpetas')).toMatch(/No pude mirar si alguna lista/); paila.listasDeMusica = bien
  }, 60_000)
})

describe('un disco que espera entero', () => {
  it('cuántos esperan, por qué y dónde se decide; afuera cuentan como que esperan', async () => {
    b = await armar([...disco('Rock/Salón', 8), ...disco('Celular', 4), ['Rock/x.mp3', { artist: 'Virus', title: 'Otro', album: 'Uno' }]])
    guardarRepetidos(b.db, [1, 2, 3, 4].map((n) => grupoDe(b.db, [b.id(`Rock/Salón/0${n} - Tema ${n}.mp3`), b.id(`Celular/0${n} - Tema ${n}.mp3`)])))
    elegirCarpetas(b.d, REGLA); await alDia()
    const r = leerRevision(b.db, b.d.changes, b.d.organizer)
    expect(preguntasDe(r.esperan!.discos[0], r)).toEqual([{ tipo: 'par', parte: 'repetidos' }])
    const t = await ver('carpetas')
    expect(t).toMatch(/4 temas esperan: a «Salón» le faltan 4 respuestas\. Un disco se muda entero\. Decidirlo en Temas repetidos/)
    expect(boton(/^Mover /)!.texto).toBe('Mover 1 tema')
    cerrar(); expect(await arreglar()).toMatch(/1 para mover · 4 esperan/)
  }, 60_000)
  it('si ya elegiste los repetidos y falta aplicarlos, lo dice: no son respuestas ni nombres; cuenta una vez', async () => {
    b = await armar([...disco('Rock/Salón', 5), ...[1, 2, 3].map((n) => FLAC(n))])
    elegirCarpetas(b.d, REGLA)
    quedarse([1, 2, 3].map((n) => [FLAC(n)[0], `Rock/Salón/0${n} - Tema ${n}.mp3`])); await alDia()
    const t = await ver('carpetas')
    expect(t).toMatch(/2 temas esperan: antes van a la papelera las 3 copias que ya elegiste de «Salón»\. Un disco se muda entero\..*Ir a Temas repetidos/)
    expect(t).not.toMatch(/respuesta|aplicá los nombres/); expect(boton(/^Mover /)).toBeFalsy()
    cerrar(); expect(await arreglar()).toMatch(/2.esperan/)
    cerrar(); ponerIdioma('en'); expect(await ver('carpetas')).toMatch(/2 tracks are waiting: first the 3 copies you already chose from &quot;Salón&quot; go to the trash\. An album moves all at once\./)
  }, 60_000)
  it('si es por dos que irían al mismo lugar, se decide ahí mismo', async () => {
    b = await armar([...disco('Rock/Salón', 3), ['Celular/x.mp3', { artist: 'Soda', title: 'Tema 2', album: 'Salón' }]])
    elegirCarpetas(b.d, REGLA); await alDia()
    expect(await ver('carpetas')).toMatch(/2 temas esperan: a «Salón» le falta 1 respuesta\. Un disco se muda entero\. Decidirlo acá/)
  }, 60_000)
  it('varios discos van en un renglón; en «Arreglar todo junto» la pregunta está más abajo; sin ninguno, nada', async () => {
    const d = (disco: string, k: number) => ({ disco, carpeta: `R/${disco}`, ids: Array.from({ length: k }, (_, i) => i + k * 10), faltan: 1 }), rev = { decidir: [], decidirN: { par: 2, quien: 1, choque: 0 } }
    expect(await dibujar(<DiscosEsperan discos={[d('A', 3), d('B', 4)]} rev={rev} parte="carpetas" onGo={() => {}} />)).toMatch(/7 temas esperan: a «A» y «B» les falta 1 respuesta a cada uno\./)
    cerrar(); expect(await dibujar(<DiscosEsperan discos={[d('A', 3), { ...d('B', 4), faltan: 3 }]} rev={rev} parte="llego" onGo={() => {}} />)).toMatch(/a «A» le falta 1 respuesta, a «B» le faltan 3 respuestas\./)
    cerrar(); expect(await dibujar(<DiscosEsperan discos={[1, 2, 3, 4].map((k) => d(`D${k}`, k))} rev={rev} parte="llego" onGo={() => {}} />)).toMatch(/10 temas esperan: a «D1» y «D2» les falta 1 respuesta a cada uno y a otros 2 discos les faltan respuestas\. .*Ver/)
    cerrar(); expect(await dibujar(<DiscosEsperan discos={[d('A', 3)]} rev={rev} parte="carpetas" onGo={() => {}} />)).toMatch(/Decidirlo en Arreglar todo junto/) // no se sabe cuál es
    cerrar(); expect(await dibujar(<DiscosEsperan discos={[d('A', 3)]} rev={rev} parte={null} onGo={() => {}} />)).toMatch(/Se decide más abajo, en «Para decidir vos»/)
    cerrar(); expect(await dibujar(<DiscosEsperan discos={[]} rev={rev} parte="carpetas" onGo={() => {}} />)).toBe('')
  })
})

const stats = { music: { total: 100, byGrade: { A: 100 }, problems: {} }, counts: {} } as unknown as LibraryStats
const arreglar = (onGo: (p: string) => void = () => {}) => dibujar(<Arreglar stats={stats} scan={{} as never} onGo={onGo} onStaged={() => {}} onProblem={() => {}} onRevisar={() => {}} />)

describe('las tapas para poner o sin revisar', () => {
  it('se nombran con su número, en singular y en inglés; sin ninguno, nada', async () => {
    b = await armar([['Rock/x.mp3', { artist: 'Virus', title: 'Otro' }]]); await alDia()
    estado.tapas = 0; expect(await arreglar()).not.toMatch(/tapa para poner|sin revisar/)
    estado.tapas = 1; cerrar(); expect(await arreglar()).toMatch(/1 disco con tapa para poner Ver/)
    estado.tapas = 1234; cerrar(); expect(await arreglar()).toMatch(/1\.234 discos con tapa para poner Ver/)
    // sin revisar no es «sin tapa»: decía «22 discos sin tapa» con las 22 a la vista (30/12)
    estado.tapas = estado.sinRevisar = 22; cerrar(); let t = await arreglar(); expect(t).toMatch(/ 22 discos con la tapa sin revisar Ver/); expect(t).not.toMatch(/sin tapa|para poner/)
    estado.tapas = 25; cerrar(); expect(await arreglar()).toMatch(/3 discos con tapa para poner · 22 discos con la tapa sin revisar Ver/)
    ponerIdioma('en'); cerrar(); t = await arreglar(); expect(t).toMatch(/3 albums with a cover to add · 22 albums whose covers haven't been checked|3 albums with a cover to add · 22 albums whose covers haven&#x27;t been checked/); estado.tapas = estado.sinRevisar = 0
  }, 60_000)
  it('«Ver» lleva a Discos, en su solapa de tapas', async () => {
    b = await armar([['Rock/x.mp3', { artist: 'Virus', title: 'Otro' }]]); await alDia()
    estado.tapas = 3
    const fue: string[] = []; let dentro: unknown
    const Mirada = () => { const x = Arreglar({ stats, scan: {} as never, onGo: (p) => fue.push(p), onStaged: () => {}, onProblem: () => {}, onRevisar: () => {} }); dentro = x; return x }
    await dibujar(<Mirada />)
    const buscar = (x: unknown): (() => void) | undefined => {
      if (Array.isArray(x)) { for (const y of x) { const f = buscar(y); if (f) return f } return undefined }
      const e = x as { props?: Record<string, unknown> } | null
      return !e?.props ? undefined : e.props['data-ir'] === 'albums' ? e.props.onClick as () => void : buscar(e.props.children)
    }
    buscar(dentro)!(); estado.tapas = 0
    expect(fue).toEqual(['albums']); expect(tomarPestana()).toBe('tapas')
  }, 60_000)
})

describe('mientras PAILA todavía escucha', () => {
  it('no dice que no hay repetidos, y al terminar mira de nuevo sin salir y volver', async () => {
    b = await armar([['Rock/x.mp3', { artist: 'Virus', title: 'Otro' }]]); await alDia()
    const pedidos: boolean[] = [], antes = paila.arreglar
    Object.assign(window.paila, { arreglar: (armarla: boolean) => { pedidos.push(armarla); return antes() } })
    estado.repetidos = { n: null, espera: 'escuchando' }
    expect(await arreglar()).toMatch(/Tengo temas repetidos ?Todavía estoy escuchando tu música/)
    await respirar(); pedidos.length = 0
    estado.repetidos = { n: 0 }
    expect(await arreglar()).toMatch(/Tengo temas repetidos ?No encontré ninguno/); await respirar()
    expect(pedidos).toContain(true)
    Object.assign(window.paila, { arreglar: antes })
  }, 60_000)
})
