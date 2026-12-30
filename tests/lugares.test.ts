// Los textos que mandan a un lugar («está en Arreglar», «Configuración → Internet») nombran uno que existe. Con el marco nuevo (26/12)
// quedaron más de veinte que mandaban a la barra de arriba, a «Ordenar», a «Sonido» o a «abajo a la derecha». Los nombres salen de
// @paila/shared/lugares; acá se mira que ningún texto diga uno de los viejos ni invente una categoría de Configuración.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { AJUSTES, LUGAR } from '@paila/shared/lugares'
import { CATEGORIAS } from '../apps/paila/ui/src/cfg-categorias'
import { ARREGLAR, SOLAPAS } from '../apps/paila/ui/src/marco'
import { NAV_GROUPS, NAV_SETTINGS } from '../apps/paila/ui/src/nav'

const raiz = path.join(__dirname, '..')
const CARPETAS = ['apps/paila/ui/src', 'apps/paila/electron', 'apps/napia/ui/src', 'apps/napia/electron', 'packages/core', 'packages/shared', 'packages/diseno/src']
const archivos = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? (e.name === 'node_modules' ? [] : archivos(path.join(d, e.name))) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []))
/** Cada renglón con texto para la pantalla: sin los comentarios. */
const renglones = CARPETAS.flatMap((c) => archivos(path.join(raiz, c))).flatMap((f) => fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, '')).split(/\r?\n/)
  .map((s, i) => ({ donde: `${path.relative(raiz, f).replace(/\\/g, '/')}:${i + 1}`, s: s.replace(/(^|\s)\/\/.*$/, '') }))).filter((r) => /['"`]/.test(r.s))
const dicen = (re: RegExp) => renglones.filter((r) => re.test(r.s)).map((r) => `${r.donde}  ${re.exec(r.s)![0]}`)

/** Lo que ya no existe, como lo diría un texto. «Ordenar» y «Sonido» solos eran solapas: hoy son «Ordenar todo» y «Sonido de un vistazo», en Arreglar. */
const BORRADOS: [string, RegExp][] = [
  ['la barra de arriba', /\b(?:barra|línea|lista) de arriba\b(?! de Rekordbox)/i],
  ['the bar at the top', /\b(?:bar|list) at the top\b|\btop bar\b/i],
  ['los discos, abajo a la derecha', /abajo a la (?:derecha|izquierda)|at the bottom (?:right|left)|\bbottom[ -](?:right|left)\b/i],
  ['«Ordenar», la solapa', /(?:\b(?:en|desde|de|a|y|o|que|cuando|propone) |[(,;:] ?|→ )Ordenar\b(?! todo)/],
  ['«Organize», la solapa', /\b(?:in|from|to|and|or|by|of|when|as in|than) Organize\b(?! everything)/i],
  ['«Organize all», «Tidy up»', /\bOrganize all\b|\b[a-z]+ Tidy up\b/],
  ['«Sonido», la solapa', /\b(?:en|desde|abre|y) \*{0,2}Sonido\b(?! de un vistazo)/],
  ['«Sound», la solapa', /\b(?:in|from|or|and|opens) \*{0,2}Sound\b(?! at a glance)/],
  ['«Grilla y cues», en Herramientas (hoy «Grilla», en el grupo DJ del costado)', /(?:Herramientas|Tools) → (?:Grilla|Beat grid)|(?:Abrir|pantalla) Grilla y cues|\b(?:in|open) Beat grid and cues/i],
  ['«Llevar la música» (hoy «Pendrive y celular»)', /\bllevar (?:la|tu) música\b|\btake your music\b/i],
  ['las partes de Arreglar, en la barra lateral', /(?:Nombres y tags|Duplicados|Géneros|Tapas|Carpetas|Mejorar calidad|Recortar silencios)["»”]? (?:en|de) la barra/i],
]

describe('ningún texto manda a un lugar que ya no existe', () => {
  it.each(BORRADOS)('%s', (_n, re) => { expect(dicen(re)).toEqual([]) })
  it('la prueba los reconoce (los textos que había)', () => {
    const habia = ['revisalo en la barra de arriba', 'review it in the bar at the top', 'tocá tu disco, abajo a la derecha', 'Carpetas y Tapas, en Ordenar)', 'or apply it from Organize.', 'in Organize all, if', 'Recortar silencios, en Sonido.', 'Trim silences, in Sound.', 'Va a Herramientas → Grilla y cues', 'está en Llevar la música', '"Nombres y tags" en la barra lateral']
    BORRADOS.forEach(([, re], i) => expect(habia[i]).toMatch(re))
  })
  it('«Configuración → …» lleva a una categoría que está', () => {
    const nombres = (l: 'es' | 'en') => Object.values(AJUSTES).map((a) => a[l]).join('|')
    // «Desarrolladores» es de la página de Discogs, no de PAILA
    expect(dicen(new RegExp(`Configuración\\*{0,2} → (?!\\*{0,2}(?:${nombres('es')}|Desarrolladores)(?![\\wáéíóúñ]))`))).toEqual([])
    expect(dicen(new RegExp(`Settings\\*{0,2} → (?!\\*{0,2}(?:${nombres('en')}|Developers)(?!\\w))`))).toEqual([])
  })
})

describe('la grilla, el BPM y el tono se analizan, no se «calculan» (D248)', () => {
  const CERCA = /\b(?:calcul|recalcul|work(?:ed|s|ing)? (?:\w+ )?out)\w*[^.;'"`]{0,40}\b(?:grillas?|BPM|tono|beat grids?|key)\b|\b(?:grillas?|BPM|tono|beat grids?)\b[^.;'"`]{0,30}\b(?:se |que |los? |are |is |be |PAILA |they're )+(?:calcul|worked out)/i
  it('ningún texto, en ningún idioma', () => { expect(dicen(CERCA)).toEqual([]) })
  it('la prueba los reconoce', () => { for (const t of ['Calcular la grilla', 'se calculan las grillas', 'El BPM que calcula PAILA', 'Working out the beat grid', 'the beat grids are worked out']) expect(t).toMatch(CERCA) })
})

describe('los menús y los textos usan los mismos nombres', () => {
  it('las solapas, las partes de Arreglar y las categorías de Configuración salen de shared/lugares', () => {
    expect(SOLAPAS.map((s) => s.label)).toEqual([LUGAR.inicio, LUGAR.musica, LUGAR.bandeja, LUGAR.arreglar].map((l) => l.es))
    const items = new Map(NAV_GROUPS.flatMap((g) => g.items).map((i) => [i.page, i.label]))
    const enArreglar = new Set(ARREGLAR)
    for (const [page, l] of [['ordenar', LUGAR.ordenar], ['dups', LUGAR.duplicados], ['tidy', LUGAR.nombres], ['silencios', LUGAR.silencios], ['sonido', LUGAR.sonido], ['wishlist', LUGAR.mejorar]] as const) {
      expect([page, items.get(page)]).toEqual([page, l.es])
      expect(enArreglar.has(page)).toBe(true)
    }
    expect(NAV_SETTINGS.label).toBe(LUGAR.configuracion.es)
    expect(CATEGORIAS.map((c) => [c.id, c.label])).toEqual(Object.entries(AJUSTES).map(([id, l]) => [id, l.es]))
  })
})
