// Arreglar y sus puertas, dibujadas de verdad y con el botón apretado: el número de la puerta es el de adentro, el botón dice y manda
// solo lo tildado de su parte (con el lugar y la huella de hoy), y doble clic aplica una vez. Aplicar con archivos de verdad:
// tests/arreglar-hoy.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ApplyOptions, ApplyResult, FilaRevision, LecturaArreglar, Visto } from '@paila/shared/types'
import { repartir, type ParteConCambios } from '@paila/shared/arreglar-partes'
import { ponerIdioma } from '@paila/shared/idioma'
import type { LibraryStats } from '@paila/shared/tableview'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => ({ grupos: { sonido: { n: 1182 } } }) }))
vi.mock('../apps/paila/ui/src/Tapas', () => ({ Tapa: () => null }))
const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) })

const fila = (id: number, campo: string, rel: string, x: Partial<FilaRevision> = {}): FilaRevision => ({ clave: `${campo}|${id}`, fileId: id, id: campo === 'mover' ? -id : id, rel, campo, antes: null, despues: 'x', on: true, huella: `h${id}`, ...x })
let revision: LecturaArreglar['revision']
const nueva = (): LecturaArreglar['revision'] => ({
  grupos: { rep: [], net: [], tap: [], nom: [fila(1, 'title', 'Recibidos/a.mp3'), fila(5, 'year', 'B/e.mp3')],
    mov: [fila(1, 'mover', 'Recibidos/a.mp3', { despues: 'Biblioteca/A/nombre nuevo.mp3' }), fila(2, 'mover', 'Recibidos/b.mp3', { despues: 'Biblioteca/A/b.mp3' }), fila(3, 'mover', 'Recibidos/c.mp3', { despues: 'Biblioteca/A/c.mp3', on: false }), fila(4, 'mover', 'B/d.mp3', { despues: 'Biblioteca/D/d.mp3' })] },
  decidir: [], decidirN: { par: 22, quien: 0, choque: 0 }, carpetas: 'regla', regla: { rule: '%artista%/%titulo%', dest: 'Biblioteca' }, formaHoy: null, listos: 0, enRekordbox: 0, internet: { elegido: 'no', buscando: false },
}) as unknown as LecturaArreglar['revision']
const hoy = [{ fileId: 1, despues: 'Biblioteca/A/a.mp3', huella: 'hoy1' }, { fileId: 2, despues: 'Biblioteca/A/b.mp3', huella: 'hoy2' }, { fileId: 3, despues: 'Biblioteca/A/c.mp3', huella: 'hoy3' }, { fileId: 4, despues: 'Biblioteca/D/d.mp3', huella: 'hoy4' }]
const leer = async (): Promise<LecturaArreglar> => ({ revision, hoy, enRecibidos: 4, enRekordbox: [] })
const decidido: [string, unknown][] = []
const ventana = Object.assign(new EventTarget(), { paila: { onEstado: () => () => {}, arreglar: leer, armarRevision: async () => {}, coverThumb: async () => null, playerTracks: async () => [], decidirRevision: async (clave: string, e: unknown) => { decidido.push([clave, e]) } } })
vi.stubGlobal('window', ventana)
vi.stubGlobal('document', new EventTarget())
const { default: Arreglar } = await import('../apps/paila/ui/src/Arreglar')
const { default: ArreglarPuerta, anotarDescartada } = await import('../apps/paila/ui/src/ArreglarPuerta')
const { armarArreglar } = await import('../apps/paila/ui/src/hooks/useArreglar')
const { decir, dicho } = await import('../apps/paila/ui/src/arreglarDicho')
const { NADA_DICHO, decirAhoraNo } = await import('@paila/shared/arreglar-propone')

const stats = { music: { total: 100, byGrade: { A: 100 }, problems: {} }, counts: {} } as unknown as LibraryStats
const arreglar = () => dibujar(<Arreglar stats={stats} scan={{} as never} onGo={() => {}} onStaged={() => {}} onProblem={() => {}} onRevisar={() => {}} />)
const puerta = (parte: ParteConCambios, onApply: (v: Visto[], o?: ApplyOptions) => Promise<ApplyResult | string> = async () => 'x') =>
  <ArreglarPuerta parte={parte} onApply={onApply} onStaged={() => {}} onGo={() => {}} onPlay={() => {}} />
const preparar = async () => { revision = nueva(); decir(NADA_DICHO); await armarArreglar(); await respirar() }
afterEach(() => { cerrar(); ponerIdioma('es') })

describe('un mismo dato, un mismo número', () => {
  it('Arreglar propone lo que llegó, y las puertas dicen lo de adentro', async () => {
    await preparar()
    const t = await arreglar()
    expect(t).toContain('Te llegaron 2 temas.')
    expect(t).toMatch(/22 para escuchar y elegir/); expect(t).toMatch(/1\.182 podrían sonar mejor/)
    expect(t).toMatch(/2 para completar o corregir/); expect(t).toMatch(/1 para mover/)
    cerrar(); await dibujar(puerta('llego')); expect(boton(/^Guardar /)!.texto).toBe('Guardar 2 temas')
    cerrar(); await dibujar(puerta('nombres')); expect(boton(/^Aplicar /)!.texto).toBe('Aplicar 2 cambios')
    cerrar(); await dibujar(puerta('carpetas')); expect(boton(/^Mover /)!.texto).toBe('Mover 1 tema')
  })
  it('«Ahora no» pasa a la que sigue y lo que llegó sigue a la vista', async () => {
    await preparar(); await arreglar()
    decir(decirAhoraNo(dicho(), { partes: repartir(revision, hoy), mal: 1182 }, 'llego'))
    cerrar()
    const t = await arreglar()
    expect(t).not.toContain('Te llegaron'); expect(t).toMatch(/2 temas que llegaron esperan su carpeta/)
  })
})

describe('lo que espera se dice aparte', () => {
  it('afuera, lo que se puede hacer hoy y los que esperan; adentro, el mismo número en el botón', async () => {
    revision = { ...nueva(), decidirN: { par: 0, quien: 2, choque: 3 } } as never; decir(NADA_DICHO); await armarArreglar(); await respirar()
    const t = await arreglar()
    expect(t).toMatch(/2 para completar o corregir · 2 esperan/); expect(t).toMatch(/1 para mover · 3 esperan/)
    cerrar(); expect(await dibujar(puerta('carpetas'))).toMatch(/3 esperan que los decidas vos/); expect(boton(/^Mover /)!.texto).toBe('Mover 1 tema')
  })
  it('los dañados se nombran con su número; sin dañados, nada', async () => {
    await preparar()
    const con = (n: number) => dibujar(<Arreglar stats={{ ...stats, music: { ...stats.music, problems: { damaged: { count: n, bytes: 0 } } } } as never} scan={{} as never} onGo={() => {}} onStaged={() => {}} onProblem={() => {}} onRevisar={() => {}} />)
    expect(await con(0)).not.toMatch(/dañad/); cerrar()
    expect(await con(3)).toMatch(/3 archivos dañados/)
  })
  it('lo que llegó y espera que lo decidas no se cuenta otra vez al pie', async () => {
    revision = nueva(); await armarArreglar(); await respirar()
    expect(await dibujar(puerta('llego'))).toMatch(/1 tema más está en Recibidos/)
    const choque = { tipo: 'choque', clave: 'choque|6', fileId: 6, rel: 'Recibidos/f.mp3', conId: 9, con: 'Biblioteca/F/f.mp3', destino: 'Biblioteca/F/f (2).mp3' }
    revision = { ...nueva(), decidir: [choque], decidirN: { par: 0, quien: 0, choque: 1 } } as never; await armarArreglar(); await respirar(); cerrar()
    const t = await dibujar(puerta('llego')); expect(t).toMatch(/1 espera que lo decidas vos/); expect(t).not.toMatch(/en Recibidos y todavía/); cerrar()
  })
  it('elegir con cuál quedarse en «Las carpetas» dice qué va a pasar y dónde se aplica, hasta que se aplica', async () => {
    const choque = { tipo: 'choque', clave: 'choque|4', fileId: 4, rel: 'Sueltos/d.mp3', conId: 9, con: 'Biblioteca/D/d.mp3', destino: 'Biblioteca/D/d (2).mp3' }
    revision = { ...nueva(), decidir: [choque], decidirN: { par: 0, quien: 0, choque: 1 } } as never; await armarArreglar(); await respirar()
    expect(await dibujar(puerta('carpetas'))).not.toMatch(/Ya elegiste/)
    anotarDescartada('carpetas', choque as never, { quedaId: 9 })
    const r = nueva()
    revision = { ...r, decidirN: { par: 0, quien: 0, choque: 0 }, grupos: { ...r.grupos, mov: r.grupos.mov.filter((f) => f.fileId !== 4), rep: [fila(4, 'papelera', 'Sueltos/d.mp3', { antes: 'Biblioteca/D/d.mp3', despues: null })] } } as never
    await armarArreglar(); await respirar()
    cerrar(); expect(await dibujar(puerta('carpetas'))).toMatch(/Ya elegiste: la otra copia va a la papelera cuando lo apliques en «Temas repetidos»/)
    revision = { ...revision, grupos: { ...revision.grupos, rep: [] } }; await armarArreglar(); await respirar()
    cerrar(); expect(await dibujar(puerta('carpetas'))).not.toMatch(/Ya elegiste/)
  })
})

describe('el botón manda solo lo suyo, una vez', () => {
  it('los tildados de su parte, con la huella del lugar de hoy; lo de las otras partes no va', async () => {
    await preparar()
    const mando: [Visto[], ApplyOptions | undefined][] = []
    let soltar = () => {}
    const onApply = (v: Visto[], o?: ApplyOptions) => { mando.push([v, o]); return new Promise<ApplyResult>((si) => { soltar = () => si({ applied: 2, failed: [], batchId: 1 } as unknown as ApplyResult) }) }
    await dibujar(puerta('llego', onApply))
    const b = boton(/^Guardar /)!
    void b.apretar(); void b.apretar(); await respirar()
    expect(mando).toHaveLength(1)
    expect(mando[0][0].map((v) => [v.fileId, v.huella])).toEqual([[1, 'hoy1'], [2, 'hoy2']])
    expect(mando[0][1]).toEqual({ parte: true })
    soltar(); await respirar()
  })
  it('sin nada para hacer lo dice y no hay botón', async () => {
    revision = { ...nueva(), grupos: { rep: [], net: [], tap: [], nom: [], mov: [] } as never, decidirN: { par: 0, quien: 0, choque: 0 } }
    await armarArreglar(); await respirar()
    for (const x of ['llego', 'repetidos', 'nombres', 'carpetas'] as const) { cerrar(); await dibujar(puerta(x)); expect(boton(/^(Guardar|Aplicar|Mover|Sacar) \d/), x).toBeUndefined() }
  })
})

describe('temas repetidos', () => {
  it('una carta por tema con la razón corta; elegir manda la respuesta una sola vez y no mueve nada', async () => {
    const item = (id: number, rel: string, grade: string) => ({ id, rel, kbps: 320, duration: 180, grade })
    revision = { ...nueva(), decidirN: { par: 1, quien: 0, choque: 0 }, decidir: [{ tipo: 'par', clave: 'par|7,8', keep: null, porQue: 'suenan parecido, pero no idéntico: puede ser otra mezcla; mismo código de grabación y mismo sonido', items: [item(7, 'Biblioteca/Katy Perry/I Kissed A Girl.flac', 'A'), item(8, 'Recibidos/x/I Kissed A Girl.mp3', 'B')] }] }
    await armarArreglar(); await respirar()
    let aplico = 0
    const t = await dibujar(puerta('repetidos', async () => { aplico++; return 'x' }))
    expect(t).toContain('1 para escuchar y elegir'); expect(t).toContain('Suenan parecido. Escuchalas'); expect(t).toContain('FLAC, suena mejor'); expect(t).toContain('en Recibidos')
    expect(t).toMatch(/van a la papelera y se puede deshacer/); expect(t).not.toContain('código de grabación')
    const b = boton(/^Quedarme con esta$/)!
    void b.apretar(); void b.apretar(); await respirar()
    expect(decidido).toEqual([['par|7,8', { quedaId: 7 }]]); expect(aplico).toBe(0)
  })
})
