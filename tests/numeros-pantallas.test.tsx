// E206: lo que dicen y hacen las pantallas que muestran estas cantidades, dibujadas de verdad y con sus botones apretados: «Anotar los N»
// de Discos completos, los discos de Sonido que se ponen al día al aplicar, y el «Tenés N cambios sin aplicar» del Inicio.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { AlbumReport, AlbumsSummary, PendingChange, ResumenSonido } from '@paila/shared/types'
import type { LibraryStats } from '@paila/shared/tableview'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

const avisos = vi.hoisted(() => [] as string[])
vi.mock('../apps/paila/ui/src/toast', () => ({ toast: (t: string) => { avisos.push(t) }, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/jobs', () => ({ useJob: () => null, JobPanel: () => null }))
// las partes que no tienen que ver con los números, y piden lo suyo
vi.mock('../apps/paila/ui/src/NapiaBanda', () => ({ default: () => null, useEstadoNapia: () => null }))
vi.mock('../apps/paila/ui/src/RastroBajadas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/InboxPlan', () => ({ InboxAddModal: () => null }))
vi.mock('../apps/paila/ui/src/ListaFaltan', () => ({ DiscosQueFaltan: (p: { grupos: { nombre: string }[] }) => `Discos: ${p.grupos.map((g) => g.nombre).join(', ')}.` }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => null }))
vi.mock('../apps/paila/ui/src/RecoveryNotice', () => ({ default: () => null }))
const { default: AlbumsComplete } = await import('../apps/paila/ui/src/AlbumsComplete')
const { default: Sonido } = await import('../apps/paila/ui/src/Sonido')
const { default: Home } = await import('../apps/paila/ui/src/Home')

const ventana = new EventTarget()
const poner = (paila: Record<string, unknown>) => { (globalThis as { window?: unknown }).window = Object.assign(ventana, { paila }) }
beforeEach(() => { avisos.length = 0; vi.useFakeTimers() })
afterEach(() => { cerrar(); vi.useRealTimers() })

describe('Discos completos: «Anotar los N»', () => {
  const disco = (key: string, status: AlbumReport['status'], faltan: string[]): AlbumReport => ({ key, dir: key, artist: 'La Banda', album: key, year: null, tracks: 3, status, edition: null, manual: false,
    missing: faltan.map((title, i) => ({ disc: 1, pos: i + 1, title, artist: 'La Banda', length: null })), repeated: [], extra: [], options: [], bigger: null })
  it('dice los que faltan anotar, los anota al apretarlo, y después el botón se va', async () => {
    const porAnotar: Record<string, number> = { a: 1, b: 2 }, pedidos: string[][] = []
    poner({
      albumsReport: async (): Promise<AlbumsSummary> => ({ reports: [disco('a', 'faltan', ['1', '2', '3']), disco('b', 'faltan', ['4', '5']), disco('c', 'completo', [])], skipped: 0, discogs: false, deezer: true, porAnotar: { ...porAnotar } }),
      albumsPending: async () => 0,
      albumsToWanted: async (ks: string[]) => { pedidos.push(ks); const k = ks.reduce((a, x) => a + (porAnotar[x] ?? 0), 0); for (const x of ks) porAnotar[x] = 0; return k },
    })
    const pantalla = <AlbumsComplete onGo={() => {}} />
    await dibujar(pantalla)
    const b = boton(/^Anotar /)!
    expect(b.texto).toContain('Anotar los 3 que faltan') // no los 5: dos ya estaban anotados
    await b.apretar()
    expect(pedidos).toEqual([['a', 'b']])
    expect(avisos).toEqual([expect.stringMatching(/^3 temas anotados/)])
    await dibujar(pantalla)
    expect(boton(/^Anotar /)).toBeUndefined()
  })

  it('un disco sin lista de internet va con los que les faltan temas, según lo que anotaste, y no cuenta como mirado si no lo tenés', async () => {
    const anotado = (key: string, status: AlbumReport['status'], tracks: number, faltan: string[]): AlbumReport => ({ ...disco(key, status, faltan), tracks, segunAnotado: true })
    poner({
      albumsReport: async (): Promise<AlbumsSummary> => ({ reports: [disco('Con Lista', 'faltan', ['1', '2']), anotado('No Lo Tengo', 'faltan', 0, ['3']), anotado('Raro', 'no_encontrado', 3, ['4', '5'])], skipped: 0, discogs: false, deezer: true, porAnotar: {} }),
      albumsPending: async () => 0,
    })
    const t = await dibujar(<AlbumsComplete onGo={() => {}} />)
    expect(t).toMatch(/3 discos para revisar · de 2 discos tuyos y 1 que solo anotaste para conseguir/)
    expect(t).toContain('Faltan temas: 3') // cada disco en una sola parte: 3 = 2 tuyos + 1 anotado
    expect(t).not.toContain('No aparece en internet: 1')
    expect(t).toMatch(/Con Lista\s+Faltan temas \(2\)/)
    expect(t).toMatch(/No Lo Tengo\s+Falta 1, según lo que anotaste/)
    expect(t).toMatch(/Raro\s+No aparece en internet\s+Faltan 2, según lo que anotaste/)
  })
})

describe('Discos completos: dos discos con la misma edición', () => {
  it('el que no lleva la cuenta dice en cuál está, y no figura como completo ni con temas que faltan', async () => {
    const d = (album: string, faltan: string[], mas: Partial<AlbumReport>): AlbumReport => ({ key: album, dir: album, artist: 'La Banda', album, year: null, tracks: 3, status: 'faltan', edition: null, manual: false,
      missing: faltan.map((title, i) => ({ disc: 1, pos: i + 1, title, artist: 'La Banda', length: null })), repeated: [], extra: [], options: [], bigger: null, ...mas })
    poner({ albumsReport: async (): Promise<AlbumsSummary> => ({ reports: [d('El Disco', ['1', '2'], {}), d('El Dizco', [], { enOtroDisco: { disco: 'El Disco', n: 2 } })], skipped: 0, discogs: false, deezer: true, porAnotar: {} }), albumsPending: async () => 0 })
    const t = await dibujar(<AlbumsComplete onGo={() => {}} />)
    expect(t).toMatch(/1 disco para revisar · de 2 discos tuyos/)
    expect(t).toContain('Faltan temas: 1')
    expect(t).toContain('Se cuentan en otro disco: 1') // las partes suman los 2
    expect(t).toMatch(/El Dizco\s+Se cuenta en «El Disco»/)
    expect(t).not.toContain('Completo')
  })
})

describe('Sonido: los discos que te faltan', () => {
  it('se ponen al día al aplicar o deshacer; lo que propone la misma pantalla no la vuelve a pedir', async () => {
    let discos = ['Uno', 'Dos'], resumenes = 0
    const resumen = { suenanMal: { n: 0, ejemplos: [] }, noSeMandan: { n: 0, grupos: [] }, faltan: { n: 0, van: 0, ejemplos: [] }, bandeja: null, llegaron: { mejores: [], enLista: 0, nuevos: 0, otros: [], otrosN: 0, revisando: 0 } } as unknown as ResumenSonido
    poner({ sonidoResumen: async () => { resumenes++; return resumen }, faltanGrupos: async () => discos.map((nombre) => ({ nombre })), onInboxUpdate: () => () => {} })
    const pantalla = <Sonido onGo={() => {}} onStaged={() => { ventana.dispatchEvent(new CustomEvent('paila:cambios', { detail: 'proponer' })) }} onApply={async () => ''} />
    // siempre el mismo elemento, para que `onStaged` no cambie de un dibujo al otro
    expect(await dibujar(pantalla)).toContain('Discos: Uno, Dos.')
    expect(resumenes).toBe(1)
    discos = ['Dos']
    ventana.dispatchEvent(new CustomEvent('paila:cambios')); await respirar()
    expect(await dibujar(pantalla)).toContain('Discos: Dos.')
  })
})

describe('Inicio: «Tenés N cambios sin aplicar»', () => {
  const fila = (id: number, mas: Partial<PendingChange> = {}): PendingChange => ({ id, fileId: Math.abs(id), rel: `A/${Math.abs(id)}.mp3`, field: 'title', before: 'a', after: 'b', ...mas })
  const inicio = (pendientes: PendingChange[]) => {
    poner({ inboxResults: async () => [], onInboxUpdate: () => () => {}, recentAlbums: async () => [], backups: async () => [], backupDir: async () => null, updates: async () => null, onUpdates: () => () => {}, trashSummary: async () => null, trashUsage: async () => null })
    const stats = { music: { total: 0, byGrade: {} } } as unknown as LibraryStats, nada = () => {}
    return dibujar(<Home stats={stats} scan={{ running: false } as never} playlists={[]} pendientes={pendientes} playingId={null} upNext={[]} onGo={nada} onOpenPlaylist={nada} onPlayPlaylist={nada} onPlayAlbum={nada} onProblem={nada} onRevisar={nada} />)
  }
  // lo que Ordenar armó sola, lo que falló y lo sin tildar no son «cambios sin aplicar»: la barra de arriba tampoco los cuenta (E201 f)
  const APARTE = [fila(-2, { field: 'papelera', sola: true }), fila(-4, { field: 'mover', sola: true }), fila(30, { error: 'x' }), fila(-40, { field: 'limpieza', fileId: 0, sinTildar: true })]
  it('sin ningún tema, avisa lo que llegó a la Bandeja y espera pasar a tu Música', async () => {
    const r = (decision: string) => ({ path: decision, decision })
    const vacio = (llego: unknown[]) => { poner({ inboxResults: async () => llego, onInboxUpdate: () => () => {}, recentAlbums: async () => [], backups: async () => [], backupDir: async () => null, updates: async () => null, onUpdates: () => () => {}, trashSummary: async () => null, trashUsage: async () => null }); const nada = () => {}; return dibujar(<Home stats={{ music: { total: 0, byGrade: {} } } as unknown as LibraryStats} scan={{ running: false } as never} playlists={[]} pendientes={[]} playingId={null} upNext={[]} onGo={nada} onOpenPlaylist={nada} onPlayPlaylist={nada} onPlayAlbum={nada} onProblem={nada} onRevisar={nada} />) }
    expect(await vacio([r('sin-pareja'), r('falta'), r('no-sirve')])).toContain('Llegaron 2 temas: verlos en la Bandeja')
    cerrar()
    expect(await vacio([r('no-sirve')])).not.toMatch(/Lleg(ó|aron) \d/)
  })
  it('es el número de la barra', async () => {
    expect(await inicio([...APARTE, fila(10), fila(11)])).toMatch(/2 cambios sin aplicar/)
  })
  it('y si no hay ninguno de esos, no aparece', async () => {
    expect(await inicio(APARTE)).not.toMatch(/sin aplicar/)
  })
})
