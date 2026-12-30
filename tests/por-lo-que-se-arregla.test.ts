// B · Ordenar por lo que se arregla (D189, el autor 12/12): «Completar desde internet» deja de ser una pantalla. Cada cosa se busca
// y se revisa en el mismo lugar: Nombres y tags (nombres oficiales; disco, año y pista), Géneros y Tapas, con la franja de internet
// adentro. Bitácora: docs/pruebas/2026-12-13-b-por-lo-que-se-arregla.md.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { ARREGLAR, solapaDe } from '../apps/paila/ui/src/marco'
import { NAV_GROUPS, NAV_TOP, PAGINA_DE_TRABAJO, alIrATrabajo } from '../apps/paila/ui/src/nav'
import { PAGINA, TITULO } from '../apps/paila/ui/src/Estado.lista'
import { pestanaNombresDe, tomarPestanaNombres } from '../apps/paila/ui/src/albumsPestana'

const UI = 'apps/paila/ui/src/'
const src = (f: string) => fs.readFileSync(UI + f, 'utf8')

describe('Ordenar va por lo que se arregla', () => {
  it('por partes: Duplicados · Nombres y tags · Géneros · Tapas · Carpetas · Espacio, sin una parte de internet', () => {
    // cada una se abre desde su puerta o al pie de Arreglar; el servidor casero vino de «Llevar la música» (D249)
    for (const p of ['ordenar', 'dups', 'tidy', 'generos', 'albums', 'organize', 'space', 'silencios', 'servidor'] as const) expect(ARREGLAR, p).toContain(p)
    const nombre = (page: string) => [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].find((i) => i.page === page)!.label
    expect(['dups', 'tidy', 'generos', 'albums', 'organize', 'space'].map(nombre)).toEqual(['Duplicados', 'Nombres y tags', 'Géneros', 'Tapas', 'Carpetas', 'Espacio'])
    expect(solapaDe('generos')).toBe('arreglar')
  })

  it('la pantalla «Completar desde internet» ya no existe, ni sus secciones plegadas', () => {
    expect(fs.existsSync(UI + 'Online.tsx')).toBe(false)
    expect(fs.existsSync(UI + 'Plegable.tsx')).toBe(false)
    expect(src('App.tsx')).not.toMatch(/\bonline:/)
    expect(src('App.tsx')).toMatch(/tidy: \(\) => <NombresYTags /)
    expect(src('App.tsx')).toMatch(/generos: \(\) => <Genres /)
  })

  it('el cartelito de cada búsqueda lleva a la pantalla de lo que arregla, en su pestaña', () => {
    expect(PAGINA_DE_TRABAJO.names).toBe('tidy')
    expect(PAGINA_DE_TRABAJO.mb).toBe('tidy')
    expect(PAGINA_DE_TRABAJO.genres).toBe('generos')
    expect(PAGINA_DE_TRABAJO.isrc).toBe('requests') // los ISRC son de una lista traída, no de internet en general
    expect(pestanaNombresDe('mb')).toBe('datos')
    alIrATrabajo('mb', 'home')
    expect(tomarPestanaNombres()).toBe('datos')
    expect(tomarPestanaNombres()).toBeNull()
    alIrATrabajo('mb', 'tidy') // ya estás ahí: no te cambia la pestaña
    expect(tomarPestanaNombres()).toBeNull()
  })

  it('«Cómo está tu colección»: «Nombres oficiales» lleva a Nombres y tags', () => {
    expect(PAGINA.internet).toBe('tidy')
    expect(TITULO.internet).toBe('Nombres oficiales')
  })
})

describe('se busca y se revisa en el mismo lugar', () => {
  it('las tres búsquedas usan la misma franja: de dónde sale, cuánto falta, buscar, avance y Cancelar', () => {
    for (const f of ['OfficialNames.tsx', 'DiscoAnioPista.tsx', 'Genres.tsx']) expect(src(f), f).toMatch(/<FranjaInternet /)
    const franja = src('FranjaInternet.tsx')
    expect(franja).toMatch(/<JobPanel job=\{job\}/)
    expect(franja).toMatch(/window\.paila\.cancelJob\(jobKey\)/)
  })

  it('Nombres y tags: la franja de nombres oficiales arriba y lo encontrado se revisa abajo, en el nivel «Oficial»', () => {
    const p = src('NombresYTags.tsx')
    expect(p).toMatch(/<OfficialNames onGo=\{onGo\} onVer=\{\(\) => setVerOficial/)
    expect(p).toMatch(/<Tidy [^>]*verOficial=\{verOficial\}/)
    expect(p).toMatch(/tab === 'datos' && <DiscoAnioPista /)
    const t = src('Tidy.tsx')
    // al terminar la búsqueda se vuelve a mirar sola (antes había que ir a otra pantalla)
    expect(t).toMatch(/if \(buscaba\.current && !nombres\?\.running && r\) void analyze\(r\.rules, true\)/)
    expect(t).toMatch(/if \(verOficial\) void analyze\(oficial\.rules\)/)
    // «buscarlos» busca desde acá; ya no manda a otra pantalla
    expect(t).not.toMatch(/onGo\('online'\)/)
    expect(t).toMatch(/window\.paila\.namesRun\(false\)/)
  })

  it('Disco, año y pista: lo dudoso sigue sin tildar (el número de pista dudoso y el género)', () => {
    expect(src('DiscoAnioPista.tsx')).toMatch(/const seguro = \(f: MbProposal\['fills'\]\[number\]\) => f\.field !== 'genre' && !f\.dudoso/)
  })

  it('Tapas abre en Tapas; Discos completos es la otra pestaña', () => {
    expect(src('Albums.tsx')).toMatch(/tomarPestana\(\) \?\? 'tapas'/)
  })
})
