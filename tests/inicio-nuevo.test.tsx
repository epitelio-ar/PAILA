// El Inicio (D251), dibujado de verdad y con sus botones apretados: ofrece seguir sin que suene solo, «Llegó» suma el número de la
// Bandeja, el renglón de abajo dice los mismos números que Arreglar, y lo que no tiene nada para mostrar no aparece.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FilaRevision, LecturaArreglar } from '@paila/shared/types'
import { ponerIdioma } from '@paila/shared/idioma'
import type { LibraryStats } from '@paila/shared/tableview'
import { boton, cerrar, dibujar, respirar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
const estado = vi.hoisted(() => ({ repetidos: { n: 0 } as { n: number | null; espera?: string } }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => ({ grupos: { sonido: { n: 1182 }, repetidos: estado.repetidos } }) }))
vi.mock('../apps/paila/ui/src/hooks/useBigTable', () => ({ toTrack: (t: unknown) => t }))
vi.mock('../apps/paila/ui/src/RecoveryNotice', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/InicioRecien', () => ({ default: () => null })) // tiene la suya: primera-pantalla.test.tsx
vi.mock('../apps/paila/ui/src/Tapas', () => ({ Tapa: () => null }))
const guardado = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado.get(k) ?? null, setItem: (k: string, v: string) => void guardado.set(k, v), removeItem: (k: string) => void guardado.delete(k) })

const mover = (id: number): FilaRevision => ({ clave: `mover|${id}`, fileId: id, id: -id, rel: `Recibidos/${id}.mp3`, campo: 'mover', antes: null, despues: `Biblioteca/A/${id}.mp3`, on: true, huella: `h${id}` })
const lectura = (movs: FilaRevision[]) => ({ revision: { grupos: { rep: [], net: [], tap: [], nom: [], mov: movs }, decidir: [], decidirN: { par: 0, quien: 0, choque: 0 }, internet: { elegido: 'no', buscando: false } }, hoy: movs.map((f) => ({ fileId: f.fileId, despues: f.despues, huella: `hoy${f.fileId}` })), enRecibidos: movs.length, enRekordbox: [] }) as unknown as LecturaArreglar
let movs: FilaRevision[] = [], llego: unknown[] = [], temas = [1, 2, 3], discos: unknown[] = []
let avisarEstado: () => void = () => {}
const ventana = Object.assign(new EventTarget(), { paila: {
  onEstado: (cb: () => void) => { avisarEstado = cb; return () => { avisarEstado = () => {} } },
  arreglar: async () => lectura(movs), inboxResults: async () => llego, inboxState: async () => ({ processed: 1, folder: 'x' }), onInboxUpdate: () => () => {}, recentAlbums: async () => discos,
  playerTracks: async (ids: number[]) => ids.filter((i) => temas.includes(i)).map((id) => ({ id, title: `Tema ${id}`, artist: 'Banda', album: 'Disco', rel: `${id}.mp3` })), playerNoSuenan: async () => [3],
} })
vi.stubGlobal('window', ventana)
const { default: Home } = await import('../apps/paila/ui/src/Home')
const { armarArreglar } = await import('../apps/paila/ui/src/hooks/useArreglar')
const { decir, dicho } = await import('../apps/paila/ui/src/arreglarDicho')
const { NADA_DICHO, decirNoMeInteresa } = await import('@paila/shared/arreglar-propone')

const nada = () => {}, seguir = vi.fn()
const inicio = (x: { total?: number; playingId?: number; playlists?: unknown[] } = {}) => dibujar(<Home stats={{ music: { total: x.total ?? 100, byGrade: { A: 100 }, problems: {} }, counts: {}, discos: 190 } as unknown as LibraryStats} scan={{ running: false } as never}
  playlists={(x.playlists ?? []) as never} playingId={x.playingId ?? null} onGo={nada} onSeguir={seguir} onStaged={nada} onOpenPlaylist={nada} onPlayPlaylist={nada} onPlayAlbum={nada} />)
const quedo = () => { guardado.set('paila.seguir.lista', JSON.stringify({ ids: [1, 2, 3, 4], label: 'la playlist «pop»' })); guardado.set('paila.seguir.lugar', JSON.stringify({ id: 2, segundo: 61, total: 200 })) }
beforeEach(async () => { guardado.clear(); seguir.mockClear(); movs = []; llego = []; discos = []; temas = [1, 2, 3]; decir(NADA_DICHO); await armarArreglar(); await respirar() })
afterEach(() => { cerrar(); ponerIdioma('es') })

describe('Seguí escuchando', () => {
  it('ofrece lo último con su botón, no suena solo, y sigue en su lista y su segundo', async () => {
    quedo()
    expect(await inicio()).toMatch(/Seguí escuchando Disco Banda · Tema 2/)
    expect(seguir).not.toHaveBeenCalled()
    void boton(/^\s*Seguir$/)!.apretar()
    expect(seguir.mock.calls[0][0]).toMatchObject({ kind: 'play', id: 2, ids: [1, 2], desde: 61, label: 'la playlist «pop»', todo: true })
  })
  it('si ese tema ya no está, ofrece otro de la lista; sin ninguno, no aparece', async () => {
    quedo(); temas = [1]
    expect(await inicio()).toMatch(/Seguí escuchando Disco Banda · Tema 1/)
    cerrar(); temas = []
    expect(await inicio()).not.toMatch(/Seguí escuchando/)
  })
  it('con algo sonando dice eso, y no ofrece cortarlo', async () => {
    quedo()
    expect(await inicio({ playingId: 1 })).toMatch(/Está sonando Disco Banda · Tema 1/)
    expect(boton(/^\s*Seguir$/)).toBeUndefined()
  })
})

describe('Llegó, el renglón de abajo y lo vacío', () => {
  it('al terminar de buscar repetidos, el renglón de abajo se pone al día solo', async () => {
    estado.repetidos = { n: null, espera: 'calculando' }
    expect(await inicio()).not.toMatch(/recién llegad/)
    movs = [mover(1), mover(2)]; estado.repetidos = { n: 2 }
    await inicio(); await respirar()
    expect(await inicio()).toMatch(/2 recién llegados para guardar/)
    // el número de siempre no cambió, pero el proceso principal avisa que terminó
    movs = [mover(1), mover(2), mover(3)]; avisarEstado(); await respirar()
    expect(await inicio()).toMatch(/3 recién llegados para guardar/)
    estado.repetidos = { n: 0 }
  })
  it('los renglones suman el número de la Bandeja', async () => {
    const r = (decision: string, k: number, artist: string) => ({ path: `${decision}${k}`, decision, artist })
    llego = [r('falta', 1, 'Angelov'), r('falta', 2, 'Angelov'), r('sin-pareja', 3, 'West Code'), r('no-sirve', 4, 'Z')]
    const t = await inicio()
    expect(t).toMatch(/Llegó 3 .*Ver la Bandeja 3 temas nuevos Angelov, West Code/)
  })
  it('dice lo que propone Arreglar con su número; con «No me interesa» en todo, nada para arreglar', async () => {
    movs = [mover(1), mover(2)]; await armarArreglar(); await respirar()
    expect(await inicio()).toMatch(/2 recién llegados para guardar · 1\.182 temas podrían sonar mejor/)
    cerrar(); decir(decirNoMeInteresa(decirNoMeInteresa(dicho(), 'llego', true), 'mal', true))
    const t = await inicio()
    expect(t).toMatch(/no veo nada para arreglar/); expect(t).not.toMatch(/recién llegados|sonar mejor/)
  })
  it('sin nada guardado, ni llegado, ni playlists: solo el renglón de abajo', async () => {
    const t = await inicio()
    for (const no of ['Seguí escuchando', 'Llegó ', 'Llegaron hace poco', 'Tus playlists']) expect(t).not.toContain(no)
    expect(boton(/^Arreglar$/)).toBeDefined()
  })
  it('discos, con cuántos hay, y las cuatro playlists más largas', async () => {
    discos = [{ trackId: 1, album: 'Pet Sounds', artist: 'The Beach Boys', year: '1966', grade: null }]
    const t = await inicio({ playlists: [5, 9, 0, 3, 7, 8].map((count, id) => ({ id, name: `L${count}`, kind: 'list', count })) })
    expect(t).toMatch(/Todos tus discos \(190\).*Pet Sounds.*The Beach Boys · 1966/)
    expect(t).toMatch(/L9 9 temas.*L8 8 temas.*L7 7 temas.*L5 5 temas/); expect(t).not.toMatch(/L3|L0/)
  })
  it('sin música, por dónde empezar y lo que ya espera en la Bandeja; en inglés', async () => {
    llego = [{ path: 'a', decision: 'falta' }, { path: 'b', decision: 'sin-pareja' }]
    expect(await inicio({ total: 0 })).toMatch(/Todavía no hay música en tu carpeta.*Llegaron 2 temas: verlos en la Bandeja/)
    cerrar(); ponerIdioma('en'); quedo()
    expect(await inicio()).toMatch(/Resume/)
  })
})
