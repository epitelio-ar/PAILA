// Las notas del autor con «Opinar» en la 1.1.0 instalada (14/12) y lo que se veía en sus capturas: la oreja cortada al abrir
// el Inicio, la grilla de un tema o un disco sin armar playlist, «Análisis: listo» con el análisis andando (y lo mismo en otras
// filas), el rótulo del espectrograma cortado arriba y «Pendrive F:» para el SSD de la música. Bitácora:
// docs/pruebas/2026-12-14-notas-1.1.0.md.
import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { enCadaIdioma, ponerIdioma } from '@paila/shared/idioma'
import type { EstadoColeccion, GrupoCuenta, GrupoEstado, ScanStatus } from '@paila/shared/types'
import { idsDeGrilla, nombreDeGrilla } from '@paila/core/gridrun'
import { nombreUnidad, unidadesConRekordbox } from '@paila/core/unidades-rekordbox'
import { avanceAnalisis } from '../apps/paila/ui/src/avanceAnalisis'
import { alDia, juntarNombres, renglones } from '../apps/paila/ui/src/Estado.lista'
import { T as TG } from '../apps/paila/ui/src/grilla.textos'
import { T as TR } from '../apps/paila/ui/src/TraerRekordbox.textos'
import { alturaEspectro, rotuloAbajo } from '../apps/paila/ui/src/Detail'
import { seCortaDeVerdad } from '@paila/shared/corte'

ponerIdioma('es')
afterAll(() => ponerIdioma('es'))
const ROOT = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')
const ui = (f: string) => leer(`apps/paila/ui/src/${f}`)

describe('2. la grilla de un tema, un disco o lo seleccionado, sin armar playlist', () => {
  it('los temas sueltos llegan tal cual (sin repetidos) y la tanda lleva su nombre', () => {
    const nada = () => { throw new Error('no') }
    expect(idsDeGrilla({ ids: [3, 5, 3], nombre: 'x' }, nada, nada)).toEqual([3, 5])
    expect(idsDeGrilla(null, nada, nada)).toBeNull()
    expect(idsDeGrilla('musica', () => [1, 2], nada)).toEqual([1, 2])
    expect(idsDeGrilla(7, nada, (id) => [id])).toEqual([7])
    expect(nombreDeGrilla({ ids: [1], nombre: 'Migajas' }, 'tu Música', () => null)).toBe('Migajas')
    expect(nombreDeGrilla(null, 'tu Música', () => null)).toBeNull()
    expect(nombreDeGrilla(4, 'tu Música', () => 'pop')).toBe('pop')
  })
  it('la ficha y Escuchando calculan la de su tema ahí mismo; «las que faltan» dice que abre otra pantalla', () => {
    const g = ui('grilla.tsx')
    expect(g).toMatch(/\{T\.faltaFicha\}<div className="grilla-analizar"><AnalizarEste id=\{id\} nombre=\{nombre\} \/> <AnalizarFaltan \/><\/div>/)
    expect(g).toContain('{T.sinGrillaTema} <AnalizarEste id={id} nombre={nombre} /> <AnalizarFaltan />')
    expect(g).toContain('window.paila.gridRun(grillaDeUnTema(id, nombre), false, false)')
    expect(ui('Detail.tsx')).toContain('<FichaGrilla id={t.id} nombre={t.title ?? undefined} />')
    enCadaIdioma(() => {
      // analiza ahí: sin puntos suspensivos; abre Grilla antes de analizar: con puntos suspensivos
      expect(TG.analizarEste).not.toMatch(/…$/)
      expect(TG.analizarFaltan).toMatch(/…$/)
    })
    expect(TG.analizarEste).toBe('Analizar la de este tema')
  })
  it('el clic derecho de Tu música ofrece la grilla de lo seleccionado y la del disco (con la vista de DJ)', () => {
    const menu = ui('MenuTema.tsx')
    expect(menu).toContain('{djTools && desde !== \'barra\' && <button role="menuitem" title={A.grillaTip} onClick={hacer(() => void analizarGrilla({ ids, nombre: nombreElegidos(ids, tema ? { id: tema.id, titulo: tema.title } : undefined) }))}>')
    expect(menu).toContain('{djTools && uno && tema && disco && <button role="menuitem" title={A.grillaTip} onClick={hacer(() => void grillaDelDisco({ id: tema.id, titulo: tema.title, disco }))}>')
    expect(ui('temaAcciones.tsx')).toContain('const ids = await window.paila.playerAlbum(tema.id)')
    expect(ui('TrackTable.tsx')).toContain("abrirMenuTema({ x: e.clientX, y: e.clientY, ids: dragIds(t.id), desde: 'tabla', de: e.currentTarget })")
  })
})

const g = (n: number | null, o: Partial<GrupoCuenta> = {}): GrupoCuenta => ({ n, filas: n ? [{ ids: [1], texto: 'x' }] : [], dejados: 0, ...o })
const estado = (grupos: Partial<Record<GrupoEstado, GrupoCuenta>> = {}, o: Partial<EstadoColeccion> = {}) => ({
  total: 3111, escuchados: 3110, hayVeredicto: true, regla: { rule: '%artista%/%titulo%', dest: 'Biblioteca' },
  grupos: { repetidos: g(0), internet: g(0), nombres: g(0), tapas: g(0), carpetas: g(0), sonido: g(0), ...grupos }, ...o,
}) as EstadoColeccion

const va = (van: number, de: number) => avanceAnalisis({ job: 'analysis', running: true, paused: false, probed: van, toProbe: de } as ScanStatus)

describe('3. ningún «listo» con trabajo pendiente en «Cómo está tu colección»', () => {
  it('con el análisis andando («15 de 16» arriba), Análisis dice por dónde va, no «listo»', () => {
    const r = renglones(estado(), { analizando: va(15, 16) })
    expect(r[0]).toMatchObject({ clave: 'escuchar', como: 'espera', texto: 'analizando: 15 de 16 temas' })
    // la primera escucha de una biblioteca: el mismo avance que la tira, no lo último que se contó
    expect(renglones(estado({}, { escuchados: 1200 }), { analizando: va(300, 1911) })[0].texto).toBe('analizando: 300 de 1.911 temas')
    expect(renglones(estado(), { analizando: va(0, 0) })[0].texto).toBe('analizando…')
  })
  it('sin el análisis andando, «listo» solo si no falta ninguno; si falta alguno, el número de verdad', () => {
    expect(renglones(estado({}, { escuchados: 3111 }))[0]).toMatchObject({ como: 'hecho', texto: 'listo' })
    expect(renglones(estado())[0]).toMatchObject({ como: 'falta', texto: '3.110 de 3.111 temas · falta escuchar 1' }) // sin tilde: falta uno
  })
  it('Duplicados y Sonido salen de lo escuchado: con el análisis andando, su «0» es «por ahora»', () => {
    const r = renglones(estado(), { analizando: va(15, 16) })
    expect(r.find((x) => x.clave === 'repetidos')).toMatchObject({ como: 'espera', texto: 'sin duplicados por ahora: falta escuchar 1 tema' })
    expect(r.find((x) => x.clave === 'sonido')).toMatchObject({ como: 'espera', texto: 'nada suena mal por ahora: falta escuchar 1 tema' })
    // con algo para hacer se dice el número de siempre (no es un «listo»)
    expect(renglones(estado({ sonido: g(915) }), { analizando: va(15, 16) }).find((x) => x.clave === 'sonido')).toMatchObject({ como: 'falta', texto: '915 temas suenan peor de lo que podrían' })
  })
  it('Tapas, Nombres y tags, Duplicados y Carpetas: con su trabajo andando dicen qué hacen, no «todas puestas»', () => {
    const r = renglones(estado(), { grupos: { tapas: 'buscando tapas…', internet: 'buscando en internet…', carpetas: 'aplicando cambios…' } })
    expect(r.find((x) => x.clave === 'tapas')).toMatchObject({ como: 'espera', texto: 'buscando tapas…' })
    expect(r.find((x) => x.clave === 'carpetas')).toMatchObject({ como: 'espera', texto: 'aplicando cambios…' })
    expect(juntarNombres(r).find((x) => x.clave === 'nombres')).toMatchObject({ como: 'espera', texto: 'buscando en internet…' })
    // lo dejado como está se sigue diciendo
    expect(renglones(estado({ tapas: g(0, { dejados: 2 }) }), { grupos: { tapas: 'buscando tapas…' } }).find((x) => x.clave === 'tapas')!.texto).toBe('buscando tapas… · 2 dejados como están')
  })
  it('«Está todo al día» solo sin nada andando ni contándose', () => {
    expect(alDia(renglones(estado({}, { escuchados: 3111 })))).toBe(true)
    expect(alDia(renglones(estado(), { analizando: va(15, 16) }))).toBe(false)
    expect(alDia(renglones(estado(), { grupos: { tapas: 'buscando tapas…' } }))).toBe(false)
    expect(alDia(renglones(estado({ tapas: g(null, { espera: 'calculando' }) })))).toBe(false)
    expect(alDia(renglones(estado({ carpetas: g(24) })))).toBe(false)
    expect(ui('Estado.tsx')).toContain('{alDia(lista) && <div className="estado-pie">')
  })
  it('se arma con la tira de arriba y los trabajos en curso', () => {
    const e = ui('hooks/useTrabajando.ts')
    expect(e).toContain('analizando: avanceAnalisis(scan)')
    expect(ui('Estado.tsx')).toContain('useTrabajando(scan)')
    expect(ui('App.tsx')).toMatch(/<ArreglarPagina [^>]*scan=\{s\} /)
    for (const k of ['covers', 'names', 'mb', 'dups', 'apply', 'inbox']) expect(e).toContain(`useJob('${k}')`)
    expect(ui('ComoEsta.tsx')).toMatch(/<Estado [^>]*scan=\{scan\} /)
  })
  it('lo que se dice mientras está en los dos idiomas', () => {
    ponerIdioma('en')
    try {
      expect(renglones(estado(), { analizando: va(15, 16) })[0].texto).toBe('analyzing: 15 of 16 tracks')
      expect(renglones(estado(), { analizando: va(14, 16) }).find((x) => x.clave === 'repetidos')!.texto).toBe('no duplicates so far: 2 tracks still to listen to')
    } finally { ponerIdioma('es') }
  })
})

describe('4. el rótulo del espectrograma no se corta arriba', () => {
  it('con la línea pegada al borde de arriba (~22 kHz, como un CD), el rótulo va abajo de la línea', () => {
    expect(alturaEspectro(22100, 22050)).toBe(0)
    expect(rotuloAbajo(alturaEspectro(22100, 22050))).toBe(true)
    expect(rotuloAbajo(alturaEspectro(21000, 24000))).toBe(true) // 48 kHz: 12,5 % desde arriba
    expect(rotuloAbajo(alturaEspectro(16000, 22050))).toBe(false) // un MP3 de 128: el rótulo arriba, como siempre
    expect(ui('Detail.tsx')).toContain("${rotuloAbajo(alturaEspectro(a.cutoff, nyq)) ? ' abajo' : ''}")
    expect(leer('apps/paila/ui/src/styles/marco.css')).toContain('.espectro-linea.abajo span { bottom: auto; top: 3px; }')
  })
  it('un FLAC de 24 bits que llega hasta arriba no sale en rojo «se corta»; uno armado de un MP3, sí', () => {
    // 24 bits / 44,1 kHz (2117 kbps) que llega hasta 22 kHz: no se corta en nada
    expect(seCortaDeVerdad(1411, 2117, 22050, 44100)).toBe(false)
    expect(seCortaDeVerdad(128, 900, 16000, 44100)).toBe(true) // un FLAC que era un MP3 de 128
    // 24 bits / 48 kHz que llega a 22,05 kHz (lo más alto que mide el análisis): no se corta nada, verde (ver tests/calidad-tope.test.ts)
    expect(seCortaDeVerdad(1411, 1777, 22050, 48000)).toBe(false)
    expect(seCortaDeVerdad(320, 320, 20000, 44100)).toBe(false)
  })
})

describe('5. «Traer tus playlists»: la unidad con su nombre de verdad, solo si tiene la carpeta de Rekordbox', () => {
  it('solo las que tienen PIONEER/rekordbox/export.pdb, con su nombre («SSD EXTERNO (F:)», no «Pendrive F:»)', async () => {
    const hay = new Set(['F:\\PIONEER\\rekordbox\\export.pdb', 'G:\\PIONEER\\rekordbox\\export.pdb'])
    const nombres: Record<string, string> = { 'E:\\': 'HP_TOOLS', 'F:\\': 'SSD EXTERNO', 'G:\\': '' }
    const r = await unidadesConRekordbox((p) => hay.has(path.win32.normalize(p)), async (root) => nombres[root] ?? '', 'EFG')
    expect(r).toEqual([{ root: 'F:\\', label: 'SSD EXTERNO (F:)' }, { root: 'G:\\', label: 'G:' }])
    // un disco que no se puede leer o sin nombre no frena a los demás
    const r2 = await unidadesConRekordbox((p) => { if (p.startsWith('E')) throw new Error('sin disco'); return hay.has(path.win32.normalize(p)) }, async () => { throw new Error('vol') }, 'EF')
    expect(r2).toEqual([{ root: 'F:\\', label: 'F:' }])
    expect(nombreUnidad('H', '  PIONEER USB ')).toBe('PIONEER USB (H:)')
  })
  it('el botón dice «Desde SSD EXTERNO (F:)» y su ayuda dice qué encontró', () => {
    expect(TR.desdeUnidad('SSD EXTERNO (F:)')).toBe('Desde SSD EXTERNO (F:)')
    expect(TR.hayExport('SSD EXTERNO (F:)')).toMatch(/^SSD EXTERNO \(F:\) tiene un export de Rekordbox para las CDJ \(la carpeta PIONEER\)/)
    expect(ui('TraerRekordbox.textos.ts')).not.toMatch(/Pendrive \$\{d\}/)
    expect(leer('apps/paila/electron/ipc/imports.ts')).toContain("pedido('traer:pendrives', () => (process.platform === 'win32' ? unidadesConRekordbox() : []))")
  })
})
