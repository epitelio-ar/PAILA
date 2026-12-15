// Las decisiones del autor sobre la etapa 6 (MASTERPLAN-5, 13/11/2026): una prueba por punto.
//  7. El Tracklist de sets vivía solo en la pestaña DJ. Reemplazada el 13/12 (D199, D200): es Track ID y lo ve todo el mundo, en Herramientas.
//  8. El grupo «Herramientas» arrancaba cerrado. Reemplazada el 13/12 (D200): tiene Track ID y Separar voz, que van a la vista.
//  9. «Rajatabla» pasa a llamarse «Estricto» en los textos, sin cambiar la clave guardada.
import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NAV_GROUPS } from '../apps/paila/ui/src/nav'
import { HERRAMIENTAS, SECCIONES, SOLO_DJ, partesDe } from '../apps/paila/ui/src/secciones'
import { HERRAMIENTAS_PLEGADAS } from '../apps/paila/ui/src/barraLateral'
import { DEFAULT_PROFILE, PROFILES, perfilRecomendado, perfilesVisibles, rulesOf } from '../packages/shared/tidy-profiles'
import { ponerIdioma } from '../packages/shared/idioma'

const UI = path.join(__dirname, '..', 'apps', 'paila', 'ui', 'src')

describe('etapa 6, decisión 7, reemplazada por D200: Track ID a la vista de todos', () => {
  it('está en el grupo de herramientas de la navegación y en ningún otro', () => {
    const donde = NAV_GROUPS.filter((g) => g.items.some((i) => i.page === 'tracklist')).map((g) => g.id)
    expect(donde).toEqual(['sueltas'])
  })
  it('no depende de la Vista de DJ ni es parte de ninguna pestaña: vive en Herramientas', () => {
    const en = SECCIONES.filter((s) => s.partes.includes('tracklist') || s.detalle?.includes('tracklist')).map((s) => s.id)
    expect(en).toEqual([])
    expect(SOLO_DJ.has('tracklist')).toBe(false)
    expect(HERRAMIENTAS).toContain('tracklist')
    for (const s of SECCIONES) expect(partesDe(s, false), s.id).not.toContain('tracklist')
  })
})

describe('etapa 6, decisión 8, reemplazada por D200: Herramientas arranca abierto', () => {
  const src = fs.readFileSync(path.join(UI, 'Sidebar.tsx'), 'utf8')
  // 14/12: abierto en una pantalla normal; plegado solo en una ventana baja (notebook), para que la barra entre sin scroll
  it('el grupo «herramientas» arranca abierto salvo en una ventana baja (Track ID y Separar voz quedan a la vista)', () => {
    const g = /<Group\s+id="herramientas"[^>]*>/.exec(src)?.[0] ?? ''
    expect(g).toMatch(/cerradoDeFabrica=\{HERRAMIENTAS_PLEGADAS\(\)\}/)
    const w = globalThis as unknown as { window?: { innerHeight: number } }
    w.window = { innerHeight: 1000 }
    expect(HERRAMIENTAS_PLEGADAS()).toBe(false)
    w.window = { innerHeight: 574 }
    expect(HERRAMIENTAS_PLEGADAS()).toBe(true)
    delete w.window
  })
  it('sin nada guardado un grupo cerradoDeFabrica arranca plegado (y recuerda lo que la persona hizo)', () => {
    expect(src).toMatch(/v == null \? cerradoDeFabrica/)
  })
})

describe('etapa 6, decisión 9: Rajatabla → Estricto', () => {
  it('el perfil se llama Estricto en castellano y Strict en inglés, con la misma clave guardada', () => {
    const p = PROFILES.find((x) => x.key === 'rajatabla')!
    ponerIdioma('es'); expect(p.label).toBe('Estricto')
    ponerIdioma('en'); expect(p.label).toBe('Strict')
    ponerIdioma('es')
    expect(PROFILES.map((x) => x.key)).toEqual(['minimo', 'prolijo', 'rajatabla', 'oficial'])
    expect(DEFAULT_PROFILE).toBe('prolijo')
    expect(rulesOf('rajatabla')).toContain('mayusculas')
  })
  it('la palabra «Rajatabla» no queda en ningún texto de pantalla', () => {
    const archivos = [path.join(__dirname, '..', 'packages', 'shared', 'tidy-profiles.ts'), ...fs.readdirSync(UI).filter((f) => /\.tsx?$/.test(f)).map((f) => path.join(UI, f))]
    for (const f of archivos) {
      const textos = fs.readFileSync(f, 'utf8').split(/\r?\n/).filter((l) => /Rajatabla/.test(l) && !/^\s*\/\//.test(l) && !/'rajatabla'|RAJATABLA/.test(l))
      expect(textos, path.basename(f)).toEqual([])
    }
  })
})

describe('D121b: los otros perfiles de nombres, al modo avanzado', () => {
  it('de fábrica se ve uno solo: Oficial si ya se buscó en internet, si no Prolijo', () => {
    expect(perfilesVisibles(true, 'oficial', false).map((p) => p.key)).toEqual(['oficial'])
    expect(perfilesVisibles(false, 'prolijo', false).map((p) => p.key)).toEqual(['prolijo'])
    expect(perfilRecomendado(true)).toBe('oficial')
    expect(perfilRecomendado(false)).toBe('prolijo')
  })
  it('lo que la persona ya había elegido no se le esconde, y a medida (sin perfil) muestra solo el recomendado', () => {
    expect(perfilesVisibles(false, 'rajatabla', false).map((p) => p.key)).toEqual(['prolijo', 'rajatabla'])
    expect(perfilesVisibles(true, 'minimo', false).map((p) => p.key)).toEqual(['minimo', 'oficial'])
    expect(perfilesVisibles(false, null, false).map((p) => p.key)).toEqual(['prolijo'])
  })
  it('con el modo avanzado se ven los cuatro', () => {
    expect(perfilesVisibles(false, null, true).map((p) => p.key)).toEqual(['minimo', 'prolijo', 'rajatabla', 'oficial'])
  })
})
