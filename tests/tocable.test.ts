// Lo que se ve tocable hace algo (prueba con la persona 2, 01/11: tocaba las notas de Análisis, el disco y el artista en Escuchando, y
// el tema que suena en la cola, y no pasaba nada). Acá: la búsqueda "nota:F" que usan las notas de Análisis, y que esas
// pantallas tengan sus partes tocables conectadas.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { queryTracks, type TableQuery } from '@paila/shared/tableview'
import type { Track } from '@paila/shared/types'

const tema = (id: number, title: string, grade: string | null, kind = 'musica') =>
  ({ id, title, artist: 'Sumo', album: 'Divididos por la felicidad', genre: null, rel: `${title}.mp3`, kind, grade, size: 1, ext: 'mp3' }) as unknown as Track
const temas = [tema(1, 'Mañana en el Abasto', 'F'), tema(2, 'La rubia tarada', 'A+'), tema(3, 'Divina TV Führer', 'A'), tema(4, 'Heroína', 'F', 'sets'), tema(5, 'Sin nota', null)]
const q = (query: string, extra: Partial<TableQuery> = {}): number[] =>
  queryTracks(temas, { kind: 'todo', problem: null, query, plIds: null, sort: { key: 'order', dir: 1 }, ...extra }, false).map((t) => t.id)
const src = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')

describe('buscar por nota', () => {
  it('"nota:F" deja solo los temas con esa nota, en todas las colecciones', () => {
    expect(q('nota:F')).toEqual([1, 4])
    expect(q('grade:f')).toEqual([1, 4])
  })
  it('"nota:A" no trae los A+ (y "nota:A+" solo esos)', () => {
    expect(q('nota:A')).toEqual([3])
    expect(q('nota:A+')).toEqual([2])
  })
  it('se suma a las palabras, a la colección y a los problemas', () => {
    expect(q('nota:F abasto')).toEqual([1])
    expect(q('nota:F', { kind: 'musica' })).toEqual([1])
  })
  it('una palabra parecida que no es una nota se busca como texto', () => {
    expect(q('nota:Z')).toEqual([])
    expect(q('sumo')).toEqual([1, 2, 3, 4, 5])
  })
})

describe('las partes tocables están conectadas', () => {
  it('Escuchando: el título abre la ficha; la tapa y el disco, el disco (o la ficha si no tiene); el artista, su pantalla', () => {
    const s = src('Escuchando.tsx')
    expect(s).toContain('className="esc-tapa" onClick={disco ?? ficha}')
    expect(s).toMatch(/<h2[^\n]*onClick=\{ficha\}>\{d\.title\}/)
    // desde el 15/12 llevan exacto a ese artista o disco, en orden (buscarEn.ts)
    expect(s).toMatch(/irAlArtista\(d\.artist\)/)
    expect(s).toMatch(/irAlDisco\(track\.album!, track\.albumArtist, track\.id\)/)
  })
  it('la cola: lo que suena abre su ficha', () => {
    expect(src('PlayerQueue.tsx')).toMatch(/<Row id=\{q\.current\}[^>]*onClick=\{onOpenTrack/)
  })
  it('la barra de abajo ya no vuelve de Escuchando: ahí no es tocable', () => {
    expect(src('Player.tsx')).toMatch(/const tocable = track \? !expanded/)
  })
  it('con Escuchando abierto, la barra de abajo no repite controles, línea de tiempo ni volumen', () => {
    const s = src('Player.tsx')
    expect(s).toMatch(/\{!expanded && <div className="player-ctl">/)
    expect(s).toMatch(/\{!expanded && <div className="player-linea">/)
    expect(s).toMatch(/\{!expanded && <>\{calidad\}\{pulso\}<span className="player-vol">\{volumen\}<\/span><\/>\}/)
    // y cada cosa se dibuja una sola vez
    for (const una of ['className="player-ctl"', 'ondaBar(false)', 'className="player-vol"']) expect(s.split(una), una).toHaveLength(2)
  })
  it('Separar voz: la fila (que se ilumina al pasar el mouse) hace sonar el tema', () => {
    expect(src('SepararVoz.tsx')).toMatch(/className="box-row"[^\n]*onClick=\{\(e\) => \{ if \(!\(e\.target as HTMLElement\)\.closest\('button'\)\) onPlay\?\.\(t\.id\) \}\}/)
    expect(src('App.tsx')).toMatch(/<SepararVoz onPlay=\{playId\} \/>/)
  })
  it('NAPIA: cada fila tiene qué hacer (tu copia, buscarlo de otra forma o verlo en PAILA)', () => {
    // desde el 14/12 las filas están en Temas.tsx y Bajada le pasa qué hacer con cada una
    const s = fs.readFileSync('apps/napia/ui/src/Bajada.tsx', 'utf8'), temas = fs.readFileSync('apps/napia/ui/src/Temas.tsx', 'utf8')
    // desde el 15/12 (1.1.6) al lado va la X para sacar de la lista lo que todavía no empezó
    expect(temas).toMatch(/accion=\{<>\{accionDe\(t\)\}/)
    expect(s).toMatch(/accionDe=\{accionDe\}/)
    expect(s).toMatch(/reintentar\(\[t\]\)/)
    expect(s).toMatch(/verEnPaila\(status\.folder!\)/)
  })
  it('App escucha las búsquedas que piden las otras pantallas', () => {
    expect(src('App.tsx')).toMatch(/alBuscar\(\(\{ q, sort \}\) => \{ ir\(`\?\$\{q\}`\); if \(sort\) setSort\(sort\) \}\)/)
  })
  it('la tabla: el disco y el artista de cada fila llevan a ese disco o artista (el autor, 15/12)', () => {
    const s = src('columnasTabla.tsx')
    expect(s).toMatch(/onIr=\{\(\) => irAlDisco\(t\.album!, t\.albumArtist, t\.id\)\}/)
    expect(s).toMatch(/onIr=\{\(\) => irAlArtista\(d\.artist\)\}/)
    expect(s).toMatch(/<div className="t2" data-col="artist">\{celdaArtista\(t\)\}<\/div>/)
    expect(src('Detail.tsx')).toMatch(/irAlDisco\(t\.album!, t\.albumArtist, t\.id\)/)
    expect(src('Home.tsx')).toMatch(/irAlDisco\(dsc\.album, dsc\.artist, dsc\.trackId\)/)
  })
})

describe('Organizar ya no pide aplicar los nombres primero (la vuelta 3, resuelta en la etapa 2 del MASTERPLAN-5)', () => {
  it('mira cómo van a quedar los temas y suma lo que mueve a la lista única: el orden lo pone Aplicar', () => {
    expect(src('App.tsx')).not.toMatch(/pendientesQueMueven/)
    expect(src('Organize.tsx')).toMatch(/window\.paila\.sumarMover\(/)
    expect(src('Organize.tsx')).not.toMatch(/organizeApply/)
  })
})

describe('El pie de la barra lateral: Configuración, Historial, Papelera y tus discos', () => {
  it('los tres botones llevan su nombre, y cada disco dice cuál es y se puede expulsar si es externo', () => {
    expect(src('Sidebar.tsx')).toMatch(/<span className="side-pie-label">\{it\.label\}<\/span>/)
    const s = src('DiscosPie.tsx')
    expect(s).toMatch(/d\?\.nombre/)
    expect(s).toMatch(/sel\.conectado && sel\.externo && <Boton[^>]*onClick=\{\(\) => void expulsar\(sel\)\}/)
    expect(s).toMatch(/window\.paila\.openFolder\(sel\.carpeta\)/)
    // expulsar pasa por el candado de operaciones y la pausa del análisis
    expect(fs.readFileSync('apps/paila/electron/ipc/discos.ts', 'utf8')).toMatch(/return c\.withPaused\(async \(\) => \{/)
  })
})

describe('La barra de arriba: una cosa por vez, sin cartelitos para cerrar', () => {
  it('aplicar bien no deja cartel de resultado ni «Terminó»: la barra dice «Listo» con Deshacer', () => {
    const s = src('ChangesBar.tsx')
    // «Listo» se va solo, con la ventana cerrada y solo si se hizo todo; con algo sin hacer, espera a que lo mires
    expect(s).toMatch(/const todoBien = !!recibo && recibo\.aplicados === recibo\.pedidos && !recibo\.sinPoderBorrar\?\.length/)
    expect(s).toMatch(/if \(!todoBien \|\| abierta\) return; const t = setTimeout\(olvidar, 12_000\)/)
  })
  it('los avisos van abajo, arriba del reproductor (no tapan Aplicar)', () => {
    expect(src('styles/ventana.css')).toMatch(/\.avisos-lado \{ position: fixed; right: 16px; bottom: calc\(var\(--h-abajo\) \+ 14px\)/)
  })
  it('las pantallas que proponen se enteran cuando cambian los Cambios pendientes', () => {
    for (const f of ['DiscoAnioPista.tsx', 'Genres.tsx', 'OfficialNames.tsx', 'Tidy.tsx']) expect(src(f)).toMatch(/useAlCambiarCambios\(/)
    expect(src('hooks/useChanges.ts')).toMatch(/window\.dispatchEvent\(new Event\(CAMBIOS\)\)/)
  })
})

describe('Organizar (repaso del 01/11)', () => {
  it('la vista previa se calcula sola, separa carpetas de nombres y se puede ordenar sin renombrar', () => {
    const s = src('Organize.tsx')
    expect(s).not.toMatch(/T\.vistaPrevia\}/) // ya no hay botón "Ver vista previa"
    expect(s).toMatch(/window\.paila\.organizePlan\(\{ rule, dest: dest\.trim\(\), soloCarpetas \}\)/)
    expect(s).toMatch(/T\.resumen2\(n\(mudan\.length\), n\(renombran\.length\)/)
    expect(s).toMatch(/checked=\{!soloCarpetas\}/)
    expect(s).toMatch(/\{personalizar && \(avanzado \|\| !forma\) && \(<>/) // la regla con códigos, solo al personalizar (y en avanzado o sin piezas)
    expect(s).not.toMatch(/useJob\('organize'\)/) // ya no mueve sola: suma a la lista única y el avance es el de Aplicar (MASTERPLAN-5, etapa 2)
  })
})
