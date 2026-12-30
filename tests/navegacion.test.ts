// La navegación después de las respuestas del autor a la auditoría de diseño (12/12, D188, D190, D191 y D193):
//  A. Lo que arregla todo junto está separado de las partes. Desde D252, Arreglar propone una cosa y abajo están las puertas, «Arreglar
//     todo junto» y lo demás; ningún número es un paso.
//  C. Un solo lugar dice qué anda mal: el Centro de problemas dejó de ser pantalla y cada problema se abre desde su renglón de
//     «Cómo está tu colección»; «Para revisar» se cuenta ahí con el mismo número que la barra (cierra M2).
//  D. «Espacio» es una parte de Arreglar y tiene su renglón en el Inicio, pero hacer lugar ya no es una promesa de PAILA.
//  F. El Historial tiene 6 pestañas: «Copias afuera» va con las playlists.
import { afterAll, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { ponerIdioma } from '@paila/shared/idioma'
import type { LibraryStats } from '@paila/shared/tableview'
import { NAV_GROUPS, NAV_TOP } from '../apps/paila/ui/src/nav'
import { DETALLE, HERRAMIENTAS, HERRAMIENTAS_A_MANO, PUERTA, SOLAPAS, SOLO_DJ, TAMBIEN, solapaDe } from '../apps/paila/ui/src/marco'
import { PROBLEMS } from '../apps/paila/ui/src/problems'
import { FILA_DE, problemasDe, type FilaInicio } from '../apps/paila/ui/src/ProblemCenter'
import { renglonEspacio } from '../apps/paila/ui/src/Estado.lista'
import { IR_A } from '../apps/paila/ui/src/atajos'

ponerIdioma('es')
afterAll(() => ponerIdioma('es'))
const raiz = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(raiz, f), 'utf8')
const sinComentarios = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('A · Arreglar: una propuesta, cuatro puertas y lo demás a la vista (D188, D252)', () => {
  it('cada parte tiene su puerta y al pie de ella sus pantallas con todo el detalle; nada de lo de antes queda sin entrada', () => {
    expect(PUERTA).toEqual({ llego: 'guardar', repetidos: 'repetidos', nombres: 'faltan', carpetas: 'lugar', mal: 'suenan' })
    expect(DETALLE).toMatchObject({ repetidos: ['dups'], nombres: ['tidy', 'albums'], carpetas: ['organize'], mal: ['wishlist'] })
    // la columna de antes tenía estas doce
    expect(['ordenar', ...Object.values(DETALLE).flat(), ...TAMBIEN].filter((p, i, a) => a.indexOf(p) === i).sort())
      .toEqual(['albums', 'comprimidos', 'dups', 'generos', 'ordenar', 'organize', 'servidor', 'silencios', 'sonido', 'space', 'tidy', 'wishlist'])
  })
  it('ninguna parte lleva número de paso', () => { expect(SOLAPAS.every((x) => !/\d/.test(x.label))).toBe(true) })
})

describe('C · un solo lugar dice qué anda mal (D190, M2)', () => {
  it('el Centro de problemas no es una pantalla: ni en la barra, ni en Ctrl+K, ni en los atajos, ni en App', () => {
    const paginas = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((i) => i.page as string)
    expect(paginas).not.toContain('problemas')
    expect(solapaDe('problemas' as never)).toBeNull()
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
    expect(leer('apps/paila/ui/src/Sidebar.tsx')).toMatch(/COLECCIONES[^\n]*'revisar'/)
    expect(leer('apps/paila/ui/src/App.tsx')).toContain("onRevisar={() => showLibrary('revisar')}")
  })
})

describe('D · Espacio a la vista, sin prometerlo (D191)', () => {
  const peso = (b: number) => `${Math.round(b / 1e9)} GB`
  it('es una parte de Arreglar y no está en las Herramientas', () => {
    expect(solapaDe('space')).toBe('arreglar')
    expect([...HERRAMIENTAS, ...HERRAMIENTAS_A_MANO]).not.toContain('space')
  })
  it('el renglón del Inicio dice cuánto se puede liberar, con las cuentas de la pantalla Espacio y de la Papelera', () => {
    expect(renglonEspacio({ count: 340, saving: 12e9 }, 3e9, peso)).toEqual({ titulo: 'Espacio', texto: 'unos 12 GB menos pasando 340 WAV y AIFF a FLAC, sin perder calidad · 3 GB en la papelera', hay: true })
    expect(renglonEspacio({ count: 1, saving: 1e9 }, 0, peso).texto).toBe('unos 1 GB menos pasando 1 WAV o AIFF a FLAC, sin perder calidad')
    expect(renglonEspacio({ count: 0, saving: 0 }, 0, peso)).toMatchObject({ texto: 'nada grande para liberar', hay: false })
    // llega con el resto del estado: el renglón nunca está «contando…» aparte (27/12)
    expect(renglonEspacio({ count: 2, saving: 2e9 }, null, peso).texto).toBe('unos 2 GB menos pasando 2 WAV y AIFF a FLAC, sin perder calidad')
    ponerIdioma('en')
    expect(renglonEspacio({ count: 2, saving: 2e9 }, 1e9, peso).texto).toBe('about 2 GB less by turning 2 WAV and AIFF files into FLAC, with no quality loss · 1 GB in the trash')
    ponerIdioma('es')
  })
  it('no es un pendiente: no entra en los grupos del estado (no cambia «Está todo al día»)', () => {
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

// Barra A (el autor, 13/12, D200 y D201): DJ pasó a ser la «Vista de DJ», Track ID y Separar voz los ve todo el mundo (también desde el
// clic derecho y la ficha) y en Pendrive y celular se puede elegir «Toda tu música». Con el rediseño, las playlists dejaron de ser una pestaña:
// están en el costado, y lo de armarlas y llevarlas, en Herramientas.
describe('playlists, la Vista de DJ y lo que se ve siempre (D200, D201)', () => {
  it('lo que estaba en la pestaña «Playlists» sigue a mano: las playlists en el costado, llevar y traer en Herramientas, y lo de DJ en su grupo del costado (D248)', () => {
    expect(solapaDe('playlists')).toBe('musica')
    expect(HERRAMIENTAS_A_MANO).toContain('carry')
    for (const p of ['requests', 'folderpl'] as const) expect(HERRAMIENTAS, p).toContain(p)
    expect([...SOLO_DJ].sort()).toEqual(['grilla', 'rekordbox', 'setbuilder'])
  })
  it('desde el costado se abren las fijadas y la pantalla con todas, que es donde se crean; traer una lista está solo en Herramientas', () => {
    const side = leer('apps/paila/ui/src/Sidebar.tsx')
    expect(side).not.toContain('requests')
    for (const x of ['<PlaylistList', 'item(NAV_PLAYLISTS, ']) expect(side).toContain(x)
    expect(leer('apps/paila/ui/src/PlaylistsPage.tsx')).toContain('<NuevaPlaylist ')
  })
  it('el interruptor se llama «Vista de DJ» y guarda en la misma clave de siempre', () => {
    const p = leer('packages/shared/profile.ts')
    expect(p).toMatch(/DJ_TOOLS_NAME = tr\(\{ es: 'Vista de DJ', en: 'DJ view' \}\)/)
    expect(p).toMatch(/DJ_TOOLS_SETTING = 'dj_tools'/)
    for (const f of ['apps/paila/ui/src/CommandPalette.tsx', 'apps/paila/ui/src/comandos.ts', 'apps/paila/ui/src/DjOffer.tsx', 'apps/paila/ui/src/Settings.textos.ts', 'apps/paila/ui/src/Recorrido.tsx', 'apps/paila/ui/src/nav.ts'])
      expect(sinComentarios(leer(f)), f).not.toMatch(/herramientas para DJ|DJ and production tools|DJ tools/i)
    expect(leer('apps/paila/ui/src/Biblioteca.tsx')).toContain('<VistaDj />')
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
  it('en Pendrive y celular, «Toda tu música» está a la vista, para el celular y para el pendrive', () => {
    expect(leer('apps/paila/ui/src/PendriveCelular.tsx')).toMatch(/<BotonFuente puesto=\{toda\} [^\n]*\{T\.toda\}<\/BotonFuente>/)
    expect(leer('apps/paila/ui/src/PendriveCelular.textos.ts')).toMatch(/toda: \{ es: 'Toda tu música', en: 'All your music' \}/)
  })
})
