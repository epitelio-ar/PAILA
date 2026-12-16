// La navegación después de las respuestas del autor a la auditoría de diseño (12/12, D188, D190, D191 y D193):
//  A. «Ordenar todo» y «Sonido de un vistazo» van arriba y sin número; debajo, «Por partes», numeradas desde 1.
//  C. Un solo lugar dice qué anda mal: el Centro de problemas dejó de ser pantalla y cada problema se abre desde su renglón de
//     «Cómo está tu colección»; «Para revisar» se cuenta ahí con el mismo número que la barra (cierra M2).
//  D. «Espacio» es la última parte de Ordenar y tiene su renglón en el Inicio, pero hacer lugar ya no es una promesa de PAILA.
//  F. El Historial tiene 6 pestañas: «Copias afuera» va con las playlists.
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { ponerIdioma } from '@paila/shared/idioma'
import type { LibraryStats } from '@paila/shared/tableview'
import { NAV_GROUPS, NAV_TOP } from '../apps/paila/ui/src/nav'
import { HERRAMIENTAS, SECCIONES, barraDe } from '../apps/paila/ui/src/secciones'
import { PROBLEMS } from '../apps/paila/ui/src/problems'
import { FILA_DE, problemasDe, type FilaInicio } from '../apps/paila/ui/src/ProblemCenter'
import { renglonEspacio } from '../apps/paila/ui/src/Estado.lista'
import { IR_A } from '../apps/paila/ui/src/atajos'

ponerIdioma('es')
afterAll(() => ponerIdioma('es'))
const raiz = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(raiz, f), 'utf8')
const sec = (id: string) => SECCIONES.find((s) => s.id === id)!
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('A · lo que hace todo junto va arriba y sin número (D188)', () => {
  it('Ordenar: «Ordenar todo» arriba; por partes, Duplicados es el 1 y Espacio el último', () => {
    const b = barraDe(sec('ordenar'), false)
    expect(b.todo).toBe('ordenar')
    expect(b.partes.map((p) => `${p.num} ${p.page}`)).toEqual(['1 dups', '2 tidy', '3 generos', '4 albums', '5 organize', '6 space']) // por lo que se arregla (D189)
  })
  it('Sonido: «Sonido de un vistazo» arriba; por partes, del 1 al 4', () => {
    const b = barraDe(sec('sonido'), true)
    expect(b.todo).toBe('sonido')
    expect(b.partes.map((p) => `${p.num} ${p.page}`)).toEqual(['1 wishlist', '2 inbox', '3 volumen', '4 silencios'])
  })
  it('donde no hay un orden (Inicio, Playlists) no hay «todo junto» ni números', () => {
    for (const id of ['inicio', 'llevar']) {
      const b = barraDe(sec(id), true)
      expect(b.todo, id).toBeNull()
      expect(b.partes.every((p) => p.num == null), id).toBe(true)
    }
  })
  it('la barra dice «Por partes» en los dos idiomas', () => {
    expect(leer('apps/paila/ui/src/Sidebar.tsx')).toMatch(/porPartes: \{ es: 'Por partes', en: 'Part by part' \}/)
  })
})

describe('C · un solo lugar dice qué anda mal (D190, M2)', () => {
  it('el Centro de problemas no es una pantalla: ni en la barra, ni en Ctrl+K, ni en los atajos, ni en App', () => {
    const paginas = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((i) => i.page as string)
    expect(paginas).not.toContain('problemas')
    expect(sec('inicio').partes).toEqual(['home'])
    expect(IR_A.map((a) => a.page as string)).not.toContain('problemas')
    const ui = fs.readdirSync(path.join(raiz, 'apps/paila/ui/src')).filter((f) => /\.tsx?$/.test(f))
    const quedan = ui.filter((f) => /['"]problemas['"]|Centro de problemas|Problem center/.test(leer(`apps/paila/ui/src/${f}`).replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')))
    expect(quedan).toEqual([])
  })
  it('cada problema tiene su renglón del Inicio, y ninguno se pierde ni se repite', () => {
    for (const p of PROBLEMS) expect(FILA_DE[p.key], p.key).toBeTruthy()
    const problems = Object.fromEntries(PROBLEMS.map((p, i) => [p.key, { count: i + 1, bytes: 10 }])) as LibraryStats['music']['problems']
    const stats = { music: { problems } } as LibraryStats
    const filas: FilaInicio[] = ['escuchar', 'repetidos', 'internet', 'nombres', 'tapas', 'carpetas', 'sonido', 'espacio']
    const vistos = filas.flatMap((f) => problemasDe(f, stats, true).map((p) => p.key))
    expect([...vistos].sort()).toEqual(PROBLEMS.map((p) => p.key).sort())
    // el número de cada problema es el de la biblioteca (el mismo que filtra la tabla de Tu música)
    expect(problemasDe('nombres', stats, true)).toMatchObject([{ key: 'no_tags', count: problems.no_tags.count }])
    // de mayor a menor, y sin lo de DJ con las herramientas apagadas
    const son = problemasDe('sonido', stats, false).map((p) => p.count)
    expect(son).toEqual([...son].sort((a, b) => b - a))
    expect(problemasDe('escuchar', stats, false).map((p) => p.key)).not.toContain('bpm_doubtful')
    expect(problemasDe('escuchar', stats, true).map((p) => p.key)).toContain('bpm_doubtful')
  })
  it('un problema sin casos no aparece', () => {
    const problems = Object.fromEntries(PROBLEMS.map((p) => [p.key, { count: 0, bytes: 0 }])) as LibraryStats['music']['problems']
    expect(problemasDe('sonido', { music: { problems } } as LibraryStats, true)).toEqual([])
  })
  it('«Para revisar» se cuenta en el renglón Duplicados con el mismo número que la barra (la misma cuenta de la biblioteca)', () => {
    expect(leer('apps/paila/ui/src/Estado.tsx')).toContain('stats.counts.revisar?.n')
    expect(leer('apps/paila/ui/src/Sidebar.tsx')).toContain('p.counts[k]?.n')
    expect(leer('apps/paila/ui/src/App.tsx')).toContain("onRevisar={() => showLibrary('revisar')}")
  })
})

describe('D · Espacio a la vista, sin prometerlo (D191)', () => {
  const peso = (b: number) => `${Math.round(b / 1e9)} GB`
  it('es la última parte de Ordenar y ya no está en las Herramientas plegadas', () => {
    expect(sec('ordenar').partes.at(-1)).toBe('space')
    expect(HERRAMIENTAS).not.toContain('space')
  })
  it('el renglón del Inicio dice cuánto se puede liberar, con las cuentas de la pantalla Espacio y de la Papelera', () => {
    expect(renglonEspacio({ count: 340, saving: 12e9 }, 3e9, peso)).toEqual({ titulo: 'Espacio', texto: 'unos 12 GB menos pasando 340 WAV y AIFF a FLAC, sin perder calidad · 3 GB en la papelera', hay: true })
    expect(renglonEspacio({ count: 1, saving: 1e9 }, 0, peso).texto).toBe('unos 1 GB menos pasando 1 WAV o AIFF a FLAC, sin perder calidad')
    expect(renglonEspacio({ count: 0, saving: 0 }, 0, peso)).toMatchObject({ texto: 'nada grande para liberar', hay: false })
    expect(renglonEspacio(null, null, peso).texto).toBe('contando…')
    ponerIdioma('en')
    expect(renglonEspacio({ count: 2, saving: 2e9 }, 1e9, peso).texto).toBe('about 2 GB less by turning 2 WAV and AIFF files into FLAC, with no quality loss · 1 GB in the trash')
    ponerIdioma('es')
  })
  it('no es un pendiente: no entra en los grupos del estado (no cambia «Seguir» ni «Está todo al día»)', () => {
    expect(leer('packages/shared/types/estado.ts')).not.toMatch(/GRUPOS_ESTADO[^\n]*espacio/)
  })
  it('hacer lugar no figura entre las promesas de PAILA (README, guía y descripción del programa)', () => {
    for (const f of ['README.es.md', 'README.md', 'AGENTS.es.md', 'AGENTS.md', 'apps/paila/package.json', 'docs/publicar.md']) {
      if (f.startsWith('docs/') && !fs.existsSync(f)) continue // el repo público no lleva docs/publicar.md
      expect(leer(f), f).not.toMatch(/mejorar y hacer lugar|improve and free up space|duplicados y hacer lugar\.|duplicates and free up space\./)
    }
  })
})

describe('F · el Historial entra en un renglón (D193)', () => {
  it('6 pestañas: las copias afuera van con las playlists', () => {
    const src = leer('apps/paila/ui/src/History.tsx')
    const filtros = src.slice(src.indexOf('const FILTERS'), src.indexOf('const undoLabel'))
    expect(filtros.match(/\{ key: '/g)).toHaveLength(6)
    expect(filtros).toMatch(/key: 'pl'.*'copia'\]/)
    expect(leer('apps/paila/ui/src/History.textos.ts')).toMatch(/fPlaylists: \{ es: 'Playlists y copias', en: 'Playlists and copies' \}/)
  })
})

// Barra A (el autor, 13/12, D200 y D201): la pestaña 3 es «Playlists» (armar y llevar), DJ pasa a ser la «Vista de DJ», Track ID y
// Separar voz los ve todo el mundo (también desde el clic derecho y la ficha) y en Llevar se puede elegir «Toda tu música».
describe('barra A · Playlists, la Vista de DJ y lo que se ve siempre (D200, D201)', () => {
  it('la pestaña 3 se llama «Playlists» en los dos idiomas y reparte sus partes en «Armar» y «Llevar», sin números', () => {
    const src = leer('apps/paila/ui/src/secciones.ts')
    expect(src).toMatch(/id: 'llevar', label: tr\(\{ es: 'Playlists', en: 'Playlists' \}\)/)
    expect(src).toMatch(/titulo: tr\(\{ es: 'Armar', en: 'Build' \}\), partes: \['playlists', 'requests', 'setbuilder'\]/)
    expect(src).toMatch(/titulo: tr\(\{ es: 'Llevar', en: 'Take along' \}\), partes: \['carry', 'rekordbox'\]/)
    const con = barraDe(sec('llevar'), true), sin = barraDe(sec('llevar'), false)
    expect(con.partes.map((p) => [p.page, p.grupo ?? ''])).toEqual([['playlists', 'Armar'], ['requests', ''], ['setbuilder', ''], ['carry', 'Llevar'], ['rekordbox', '']])
    expect(sin.partes.map((p) => p.page)).toEqual(['playlists', 'requests', 'carry'])
    expect(con.partes.every((p) => p.num == null)).toBe(true)
  })
  it('las playlists tienen dos lugares con papeles distintos: en Tu música se escuchan; traer una lista está solo en la pestaña 3', () => {
    const side = leer('apps/paila/ui/src/Sidebar.tsx')
    expect(side).not.toContain('data-page="requests"')
    expect(side).toMatch(/Acá las playlists son para escuchar y mirar/)
    expect(sec('musica').partes).toEqual(['library', 'escuchando'])
  })
  it('el interruptor se llama «Vista de DJ» y guarda en la misma clave de siempre', () => {
    const p = leer('packages/shared/profile.ts')
    expect(p).toMatch(/DJ_TOOLS_NAME = tr\(\{ es: 'Vista de DJ', en: 'DJ view' \}\)/)
    expect(p).toMatch(/DJ_TOOLS_SETTING = 'dj_tools'/)
    for (const f of ['apps/paila/ui/src/CommandPalette.tsx', 'apps/paila/ui/src/DjOffer.tsx', 'apps/paila/ui/src/Settings.textos.ts', 'apps/paila/ui/src/Recorrido.tsx', 'apps/paila/ui/src/nav.ts'])
      expect(sinComentarios(leer(f)), f).not.toMatch(/herramientas para DJ|DJ and production tools|DJ tools/i)
    expect(leer('apps/paila/ui/src/TrackTable.tsx')).toContain('<VistaDj />')
  })
  it('Track ID y Separar voz no dependen de la Vista de DJ y se entra desde el clic derecho y la ficha', () => {
    const acc = leer('apps/paila/ui/src/temaAcciones.tsx')
    expect(acc).toMatch(/queEs: \{ es: '¿Qué tema es\?', en: 'What track is this\?' \}/)
    expect(acc).toMatch(/separar: \{ es: 'Separar voz', en: 'Separate vocals' \}/)
    expect(leer('apps/paila/ui/src/TrackTable.tsx')).toMatch(/onContextMenu=.*abrirMenuTema\(/)
    expect(leer('apps/paila/ui/src/MenuTema.tsx')).toContain('onClick={hacer(() => queTemaEs(ids))}')
    expect(leer('apps/paila/ui/src/Detail.tsx')).toContain('<AccionesTema ids={[t.id]} />')
    expect(leer('apps/paila/ui/src/TrackId.tsx')).toContain('alPedirTrackId(')
  })
  it('en Llevar, «Toda tu música» está de entrada, antes que las playlists, para el celular y para el pendrive', () => {
    for (const f of ['apps/paila/ui/src/Carry.tsx', 'apps/paila/ui/src/CarryPhone.tsx']) expect(leer(f), f).toMatch(/<option value=\{TODA_LA_MUSICA\}>\{T\.todaN\(todos\)\}<\/option>\s*\{(selection|lists)/)
    expect(leer('apps/paila/ui/src/CarryPhone.textos.ts')).toMatch(/toda: \{ es: 'Toda tu música', en: 'All your music' \}/)
  })
})
