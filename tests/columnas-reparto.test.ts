// El reparto del ancho de la tabla de temas (el autor, 14/12: «el scroll horizontal al pedo, los recuadros recortados y las
// columnas mal repartidas» en la notebook; «¿¿esconderse?? ¡entran!»). Sin reloj: la regla pura con las medidas que tomó la app
// en una notebook (1093×574, historieta, compacta: el cuerpo de la tabla deja 834 px) y en pantalla grande.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import type { Track } from '@paila/shared/types'
import { columnasDeFabrica } from '../apps/paila/ui/src/columnasTabla'
import { lugarDe } from '../apps/paila/ui/src/columnasMedir'
import { celdaGrilla } from '../apps/paila/ui/src/grilla'
import { CRECE, INTOCABLE, PRIORIDAD, PRIORIDAD_A_MANO, repartir, type ColMedida } from '../apps/paila/ui/src/columnasReparto'

const leer = (p: string) => readFileSync(p, 'utf8')

/** Lo que midió la app el 14/12 (px, con el margen de la celda): el encabezado o el contenido más ancho, lo que sea mayor. */
const MEDIDO: Record<string, { min: number; corto?: number }> = {
  artist: { min: 108 }, title: { min: 108 }, grade: { min: 58 }, bpm: { min: 78 }, grid: { min: 67 }, camelot: { min: 59 },
  album: { min: 65 }, year: { min: 39 }, format: { min: 82 }, kbps: { min: 170, corto: 100 },
  genre: { min: 52 }, duration: { min: 70 }, size: { min: 76 }, folder: { min: 70 }, sampleRate: { min: 120 }, energy: { min: 66 },
}
/** Los caracteres de Artista y Título: el mínimo (108 px) son 17 caracteres más 12 de margen. */
const PX_POR_LETRA = (108 - 12) / 17
const VIEJAS_DJ = ['artist', 'title', 'grade', 'bpm', 'grid', 'camelot', 'album', 'year', 'format', 'kbps']
const VIEJAS = ['artist', 'title', 'grade', 'album', 'year', 'format', 'kbps']
const TAPA = 26, MENU = 30, AVISO = 77

const specs = (keys: string[], aMano: string[] = []): ColMedida[] => keys.map((key) => ({
  key, min: MEDIDO[key].min, minCorto: MEDIDO[key].corto, crece: CRECE[key] ?? 0,
  prioridad: aMano.includes(key) ? Math.max(PRIORIDAD_A_MANO, PRIORIDAD[key]) : PRIORIDAD[key],
}))
const total = (r: ReturnType<typeof repartir>, tapa = TAPA) => [...r.anchos.values()].reduce((a, b) => a + b, 0) + tapa + MENU + (r.ocultas.length ? AVISO - MENU : 0)

// Las de fábrica de la 1.3 (las del boceto más la nota), con lo que midió la app el 27/12 a 1093×574, y el número de cada renglón
const MEDIDO_13: Record<string, number> = { artist: 108, title: 108, album: 65, genre: 55, bpm: 78, grid: 67, camelot: 59, duration: 59, format: 82, grade: 58 }
describe('las columnas de fábrica de la 1.3', () => {
  for (const dj of [true, false]) it(`${dj ? 'con' : 'sin'} Vista de DJ: están la nota y las del boceto, y a 1093 px entran todas`, () => {
    const cols = [...columnasDeFabrica(dj)]
    expect(cols).toEqual(['artist', 'title', 'album', 'genre', 'duration', 'format', 'grade', ...(dj ? ['bpm', 'grid', 'camelot'] : [])])
    const r = repartir(cols.map((key) => ({ key, min: MEDIDO_13[key], crece: CRECE[key] ?? 0, prioridad: PRIORIDAD[key] })), 841, 40 + TAPA + MENU, AVISO - MENU)
    expect(r.ocultas).toEqual([])
    expect(r.desborda).toBe(false)
  })
  it('la grilla que falta va con la celda vacía, no con «Falta»', () => {
    const t = { kind: 'musica', duration: 200, grid: null, error: null, missing: null } as unknown as Track
    expect(celdaGrilla(t)).toBeNull()
    expect(celdaGrilla({ ...t, grid: 'r' } as Track)).not.toBeNull()
  })
})

describe('a 1093 px entran todas las columnas que se veían antes de la 1.3', () => {
  for (const [nombre, cols] of [['con las de DJ', VIEJAS_DJ], ['sin las de DJ', VIEJAS]] as const) {
    it(`${nombre}: todas a la vista, sin desplazarse de costado, Artista y Título con 16 caracteres o más`, () => {
      const r = repartir(specs([...cols]), 834, TAPA + MENU, AVISO - MENU)
      expect(r.ocultas).toEqual([])
      expect(r.desborda).toBe(false)
      expect(total(r)).toBeLessThanOrEqual(834)
      for (const k of ['artist', 'title']) expect((r.anchos.get(k)! - 12) / PX_POR_LETRA).toBeGreaterThanOrEqual(16)
    })
  }
  it('el sello de calidad va corto cuando el largo no entra, y largo en pantalla grande', () => {
    expect(repartir(specs(VIEJAS_DJ), 834, TAPA + MENU, AVISO - MENU).corto).toBe(true)
    expect(repartir(specs(VIEJAS_DJ), 1276, 40 + MENU, AVISO - MENU).corto).toBe(false)
  })
  it('tabla cómoda (Tema y Artista en una columna): el sello largo no le saca a Tema lo que le falta', () => {
    const r = repartir(specs(VIEJAS_DJ.filter((k) => k !== 'artist')), 834, 40 + MENU, AVISO - MENU)
    expect(r.corto).toBe(true)
    expect(r.anchos.get('title')!).toBeGreaterThan(MEDIDO.title.min + 40)
  })
  it('lo que sobra va a Artista, Título y Álbum (más a Título y Artista); las de números y chips quedan justas', () => {
    const r = repartir(specs(VIEJAS_DJ), 1276, 40 + MENU, AVISO - MENU)
    for (const k of ['grade', 'bpm', 'grid', 'camelot', 'year', 'format']) expect(r.anchos.get(k)).toBe(MEDIDO[k].min)
    expect(r.anchos.get('kbps')).toBe(MEDIDO.kbps.min)
    const extra = (k: string) => r.anchos.get(k)! - MEDIDO[k].min
    expect(extra('title')).toBeGreaterThan(extra('artist'))
    expect(extra('artist')).toBeGreaterThan(extra('album'))
    expect(extra('album')).toBeGreaterThan(0)
    expect(total(r, 40)).toBe(1276) // justo el ancho: ni sobra a la derecha ni se desplaza
  })
})

describe('esconder es el último recurso', () => {
  it('en una ventana de menos de ~1000 px se esconden primero las de menor prioridad, nunca Artista ni Título, y entra', () => {
    const r = repartir(specs(VIEJAS_DJ), 640, TAPA + MENU, AVISO - MENU)
    expect(r.ocultas.length).toBeGreaterThan(0)
    expect(r.ocultas[0]).toBe('grid')
    expect(r.ocultas).not.toContain('artist')
    expect(r.ocultas).not.toContain('title')
    expect(r.desborda).toBe(false)
    expect(total(r)).toBeLessThanOrEqual(640)
  })
  it('una columna agregada a mano pasa adelante: se esconde una de fábrica de menor prioridad, no la recién tildada', () => {
    const r = repartir(specs([...VIEJAS_DJ, 'folder'], ['folder']), 834, TAPA + MENU, AVISO - MENU)
    expect(r.anchos.has('folder')).toBe(true)
    expect(r.ocultas.length).toBeGreaterThan(0)
    expect(total(r)).toBeLessThanOrEqual(834)
  })
  it('Artista y Título no se esconden nunca: si ni ellas entran, recién ahí la tabla se desplaza de costado', () => {
    expect(PRIORIDAD.artist).toBeGreaterThanOrEqual(INTOCABLE)
    expect(PRIORIDAD.title).toBeGreaterThanOrEqual(INTOCABLE)
    const r = repartir(specs(VIEJAS_DJ), 200, TAPA + MENU, AVISO - MENU)
    expect([...r.anchos.keys()]).toEqual(['artist', 'title'])
    expect(r.desborda).toBe(true)
  })
})

describe('la tabla usa el reparto', () => {
  it('el lugar se redondea para abajo: con Windows al 125 % la barra mide 10,4 px y no tiene que aparecer la de costado', () => {
    const cuerpo = (adentro: number, clientWidth: number) => ({ clientWidth, firstElementChild: { getBoundingClientRect: () => ({ width: adentro }) } }) as unknown as HTMLElement
    expect(lugarDe(cuerpo(1633.6, 1634))).toBe(1633)
    expect(lugarDe(cuerpo(1100, 1100))).toBe(1100)
  })
  const tabla = leer('apps/paila/ui/src/TrackTable.tsx'), css = leer('apps/paila/ui/src/styles/table.css')
  it('mide y reparte; el aviso «+N ocultas» abre el elegidor de columnas', () => {
    expect(tabla).toContain('useAnchoColumnas(elegidas,')
    expect(tabla).toContain('cols-aviso" onClick={onOcultas}')
    expect(leer('apps/paila/ui/src/Biblioteca.tsx')).toMatch(/<MenuMas [^>]*pedido=\{pedido\}[\s\S]*onOcultas=\{\(\) => setPedido/)
    expect(tabla).toContain("ancho.reparto?.corto ? ' sellos-cortos' : ''")
  })
  it('el sello tiene versión larga y corta; la tabla muestra una sola', () => {
    expect(leer('apps/paila/ui/src/sellos.tsx')).toMatch(/<span className="sello-largo">\{s\.texto\}<\/span><span className="sello-corto">\{s\.corto \|\| <Icon name="check"/)
    expect(css).toContain('.sello-corto, .sellos-cortos .sello-largo { display: none; }')
  })
  it('las columnas de números y chips no crecen', () => {
    for (const k of ['grade', 'bpm', 'grid', 'camelot', 'year', 'format', 'kbps', 'energy', 'duration', 'size', 'sampleRate']) expect(CRECE[k]).toBeUndefined()
  })
})

// El autor, 14/12: «Grilla siempre» en modo cabina (letra más grande), aunque se achiquen otras columnas. La clase entera:
// antes de esconder nada se aprietan las columnas de texto, y las columnas clave del modo se esconden después de todas las demás.
import { CARACTERES_APRETADO, CARACTERES_MIN, CLAVES_CABINA, CLAVES_NORMAL, PRIORIDAD_CLAVE } from '../apps/paila/ui/src/columnasReparto'
describe('columnas clave y texto apretado antes de esconder', () => {
  const CABINA = 1.25 // la letra del modo cabina
  const specsModo = (keys: string[], claves: string[], escala = 1): ColMedida[] => specs(keys).map((c) => {
    const min = Math.round(c.min * escala), corto = c.minCorto ? Math.round(c.minCorto * escala) : undefined
    const ap = CARACTERES_APRETADO[c.key] ? Math.round((min * CARACTERES_APRETADO[c.key]) / CARACTERES_MIN[c.key]) : undefined
    return { ...c, min, minCorto: corto, minApretado: ap, prioridad: claves.includes(c.key) ? Math.max(c.prioridad, PRIORIDAD_CLAVE) : c.prioridad }
  })
  it('modo cabina a 1093 px: Grilla, BPM, tono y nota quedan; si algo se esconde, es otra', () => {
    const r = repartir(specsModo(VIEJAS_DJ, CLAVES_CABINA, CABINA), 834, TAPA + MENU, AVISO - MENU)
    for (const k of CLAVES_CABINA) expect(r.ocultas, k).not.toContain(k)
    expect(r.desborda).toBe(false)
  })
  it('antes de esconder, el texto se aprieta (hasta ~11 letras en Artista y Título)', () => {
    const cols = specsModo(VIEJAS_DJ, CLAVES_CABINA)
    const necesita = cols.reduce((a, c) => a + (c.minCorto ?? c.min), 0)
    const r = repartir(cols, necesita - 60, 0, 0) // falta un poco: alcanza con apretar
    expect(r.ocultas).toEqual([])
    expect(r.apretado).toBe(true)
    expect(r.anchos.get('artist')!).toBeLessThan(108)
    expect(r.anchos.get('artist')!).toBeGreaterThanOrEqual(Math.round((108 * 11) / 17))
  })
  it('una ventana muy angosta: las clave son las últimas en irse (después de las agregadas a mano)', () => {
    const cols = specsModo([...VIEJAS_DJ, 'genre'], CLAVES_CABINA, CABINA).map((c) => (c.key === 'genre' ? { ...c, prioridad: PRIORIDAD_A_MANO } : c))
    const r = repartir(cols, 640, TAPA + MENU, AVISO - MENU)
    const primeraClave = r.ocultas.findIndex((k) => CLAVES_CABINA.includes(k))
    if (primeraClave >= 0) for (const k of r.ocultas.slice(0, primeraClave)) expect(CLAVES_CABINA).not.toContain(k)
    expect(r.ocultas.indexOf('genre')).toBeLessThan(primeraClave < 0 ? Infinity : primeraClave)
  })
  it('sin la vista de DJ, las clave son nota, formato y kbps', () => {
    expect(CLAVES_NORMAL).toEqual(['grade', 'format', 'kbps'])
    const r = repartir(specsModo(VIEJAS, CLAVES_NORMAL, CABINA), 700, TAPA + MENU, AVISO - MENU)
    for (const k of CLAVES_NORMAL) expect(r.ocultas, k).not.toContain(k)
  })
  it('la tabla le pasa las clave del modo', () => {
    expect(leer('apps/paila/ui/src/TrackTable.tsx')).toMatch(/claves: djTools \? CLAVES_CABINA : CLAVES_NORMAL/)
  })
})
