// Las pestañas que avanzan (DECISIONES 01/11, opción D): cada pantalla de la barra vieja tiene su pestaña, en el orden que
// no obliga a volver, y las de DJ se ven solo con las herramientas para DJ.
import { describe, expect, it } from 'vitest'
import { NAV_GROUPS, NAV_TOP } from '../apps/paila/ui/src/nav'
import { HERRAMIENTAS, SECCIONES, hecha, partesDe, pestanasVisibles, seccionDe } from '../apps/paila/ui/src/secciones'

describe('pestañas', () => {
  it('ninguna pantalla queda sin pestaña ni en dos (salvo las herramientas sueltas, que van en su grupo plegado)', () => {
    const todas = [...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((i) => i.page)
    for (const p of todas) {
      const en = SECCIONES.filter((s) => s.partes.includes(p) || s.detalle?.includes(p)).length
      expect(en, p).toBe(HERRAMIENTAS.includes(p) ? 0 : 1)
    }
  })
  it('la poda de la etapa 6: la pantalla Análisis ya no existe (M1), las herramientas sueltas salen de las pestañas y Traer una lista va con las playlists', () => {
    expect(HERRAMIENTAS).toEqual(['tracklist', 'separar', 'grilla', 'stats', 'comprimidos']) // Grilla y cues con su pantalla (18/12, E69); Espacio pasó a Ordenar (D191); Track ID y Separar voz, a la vista de todos (D200)
    expect(seccionDe('space')!.id).toBe('ordenar')
    for (const h of HERRAMIENTAS) expect(seccionDe(h), h).toBeNull()
    expect(seccionDe('progress' as never)).toBeNull() // la pantalla Análisis se sacó del todo (M1, 13/12)
    expect(SECCIONES.find((s) => s.id === 'inicio')!.partes).toEqual(['home']) // el Centro de problemas se abre desde cada renglón del Inicio (D190, 12/12)
    // barra A (D200, 13/12): la pestaña 3 es «Playlists»: armar (tus playlists, traer una lista, armar un set) y llevar
    expect(seccionDe('requests')!.id).toBe('llevar')
    expect(seccionDe('folderpl')!.id).toBe('llevar')
    expect(seccionDe('playlists')!.id).toBe('llevar')
    expect(seccionDe('tracklist')).toBeNull()
    expect(SECCIONES.find((s) => s.id === 'llevar')!.partes).toEqual(['playlists', 'requests', 'setbuilder', 'carry', 'rekordbox'])
    expect(SECCIONES.find((s) => s.id === 'musica')!.partes).toEqual(['library', 'escuchando'])
  })
  it('el orden: Inicio · Tu música · Ordenar · Sonido · Playlists, con Ordenar todo primero', () => {
    expect(SECCIONES.map((s) => s.id)).toEqual(['inicio', 'musica', 'ordenar', 'sonido', 'llevar'])
    expect(SECCIONES.find((s) => s.id === 'llevar')!.label).toBe('Playlists')
    expect(SECCIONES.find((s) => s.id === 'ordenar')!.partes[0]).toBe('ordenar')
    expect(SECCIONES.find((s) => s.id === 'sonido')!.partes[0]).toBe('sonido') // Sonido de un vistazo (MASTERPLAN-5, etapa 5)
    expect(SECCIONES.find((s) => s.id === 'ordenar')!.partes).toEqual(['ordenar', 'dups', 'tidy', 'generos', 'albums', 'organize', 'space']) // por lo que se arregla (D189)
    expect(seccionDe('ficha')!.id).toBe('musica')
    expect(seccionDe('settings')).toBeNull()
  })
  it('DJ ya no es pestaña: la Vista de DJ hace aparecer «Armar un set» y «Programas de DJ» dentro de Playlists (D200)', () => {
    expect(pestanasVisibles(false).map((s) => s.id)).toEqual(['inicio', 'musica', 'ordenar', 'sonido', 'llevar'])
    expect(pestanasVisibles(true).map((s) => s.id)).toEqual(['inicio', 'musica', 'ordenar', 'sonido', 'llevar'])
    const pl = SECCIONES.find((s) => s.id === 'llevar')!
    expect(partesDe(pl, false)).toEqual(['playlists', 'requests', 'carry'])
    expect(partesDe(pl, true)).toEqual(['playlists', 'requests', 'setbuilder', 'carry', 'rekordbox'])
  })
  it('una pestaña está hecha cuando todas sus partes del estado lo están; sin partes, nunca', () => {
    const ord = SECCIONES.find((s) => s.id === 'ordenar')!
    expect(hecha(ord, new Set(['repetidos', 'internet', 'nombres', 'tapas']))).toBe(false)
    expect(hecha(ord, new Set(['repetidos', 'internet', 'nombres', 'tapas', 'carpetas']))).toBe(true)
    expect(hecha(SECCIONES.find((s) => s.id === 'llevar')!, new Set())).toBe(false)
  })
})

describe('M1: la pantalla Análisis ya no existe', () => {
  it('ni en la barra, ni en los atajos, ni en el código: nada lleva a «progress»', async () => {
    const fs = await import('node:fs'), path = await import('node:path')
    const ui = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')
    expect(fs.existsSync(path.join(ui, 'Progress.tsx'))).toBe(false)
    expect([...NAV_TOP, ...NAV_GROUPS.flatMap((g) => g.items)].map((i) => i.page as string)).not.toContain('progress')
    for (const f of fs.readdirSync(ui).filter((x) => /\.tsx?$/.test(x))) expect(fs.readFileSync(path.join(ui, f), 'utf8'), f).not.toMatch(/['"]progress['"]/)
  })
  it('lo que sirve de ella sigue a mano: la intensidad del análisis, en Configuración', async () => {
    const { CONFIG_SECCIONES } = await import('../apps/paila/ui/src/nav')
    expect(CONFIG_SECCIONES.map((s) => s.id)).toContain('cfg-analisis')
  })
})
