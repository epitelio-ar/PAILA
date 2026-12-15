// Lo que marcó la segunda vuelta del recorrido automático (11/12, a la noche): otro botón que ofrecía 0, los botones principales
// que quedaban fuera de la vista, las dos cifras de NAPIA que no sumaban lo de su pestaña y lo que el propio recorrido medía mal.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { enCadaIdioma } from '@paila/shared/idioma'
import { T as TIDY } from '../apps/paila/ui/src/Tidy.textos'
import { MEDIR } from '../scripts/pantallas'

const ROOT = path.join(__dirname, '..')
const leer = (f: string) => fs.readFileSync(path.join(ROOT, f), 'utf8')
const ui = (f: string) => leer(`apps/paila/ui/src/${f}`)
/** `a` está escrito antes que `b` en el archivo (lo que va primero se ve primero). */
const antes = (texto: string, a: string, b: string) => { const i = texto.indexOf(a), j = texto.indexOf(b); expect(i, a).toBeGreaterThan(-1); expect(j, b).toBeGreaterThan(-1); return i < j }

describe('Arreglar nombres con 0 cambios no ofrece nada', () => {
  it('ni «Encontré 0 cambios» ni «Sumar 0 cambios», en los dos idiomas', () => {
    enCadaIdioma(() => {
      expect(TIDY.encontre(0)).not.toMatch(/\b0\b/)
      expect(TIDY.proponer(0)).not.toMatch(/\b0\b/)
      expect(TIDY.encontre(3)).toMatch(/3/)
      expect(TIDY.proponer(3)).toMatch(/3/)
    })
  })
  it('el enlace «Ver y sumar» solo aparece si hay algo para sumar, y el botón queda apagado con 0', () => {
    const t = ui('Tidy.tsx')
    expect(t).toContain('{chosenCount > 0 && <button className="link"')
    expect(t).toContain('<Boton disabled={busy || !picked.size || !chosenCount} onClick={stage}>{T.proponer(chosenCount)}</Boton>')
  })
})

describe('el botón principal se ve sin bajar', () => {
  it('Llevar → Reproductores de la compu: el botón va en el pie fijo, como en Celular, fuera de la caja de las playlists', () => {
    const c = ui('Carry.tsx')
    expect(c).toMatch(/<div className="pie-fijo">\s*<span className="pie-fijo-que"><b>\{chosen\.size === 0 \? T\.tildaUna : T\.elegidas\(chosen\.size\)\}<\/b><\/span>\s*<ConfirmarBoton disabled=\{busy \|\| chosen\.size === 0\}/)
    expect(antes(c, '<div className="rep-opts">', '<div className="pie-fijo">')).toBe(true)
    // el pie fijo no funciona adentro de una caja (que recorta lo que se le sale): va después de cerrarla
    expect(antes(c, '</Caja>\n    )}\n    {/* el botón, fijo abajo', '<div className="pie-fijo">')).toBe(true)
  })
  it('Espacio: «Convertir a FLAC…» va antes de la explicación, y en Formatos difíciles la nota va después del botón', () => {
    expect(antes(ui('Space.tsx'), '{T.convertirBtn}</ConfirmarBoton>', '<Rico texto={T.wavExplica} />')).toBe(true)
    expect(antes(ui('ConvertirFormatos.tsx'), '{T.convertir(unread.length)}</ConfirmarBoton>', '{T.convNota}')).toBe(true)
    // y en la cabecera de la caja, antes de las dos opciones: abajo lo tapaba el reproductor con la barra «Para aplicar» (15/12)
    expect(antes(ui('ConvertirFormatos.tsx'), '{T.convertir(unread.length)}</ConfirmarBoton>', '<div className="rep-opts">')).toBe(true)
  })
  it('Sonido: el botón de cada parte va debajo del título, antes de los ejemplos', () => {
    const s = ui('Sonido.tsx')
    expect(antes(s, "onClick={() => mandar('calidad')}", '<Ejemplos xs={r?.suenanMal.ejemplos')).toBe(true)
    expect(antes(s, "onClick={() => mandar('faltan')}", '<Ejemplos xs={r?.faltan.ejemplos')).toBe(true)
  })
  it('la ficha del tema en una ventana baja: figurita chica y sin quedar fija, para llegar a «Reproducir»', () => {
    const css = leer('apps/paila/ui/src/styles/marco.css')
    const baja = /@media \(max-height: 700px\) \{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ''
    expect(baja).toContain('.ficha-grande > .ficha-cab { position: static; }')
    expect(baja).toMatch(/\.ficha-grande \.ficha-figu \{ width: 1\d\dpx;/)
  })
})

describe('NAPIA: las cifras de arriba suman lo del renglón «no se consiguieron»', () => {
  it('«no se pudieron bajar» es lo que no se consiguió menos «no se encontraron» (cuenta también las que llegaron y no servían)', () => {
    const b = leer('apps/napia/ui/src/Bajada.tsx'), g = leer('apps/napia/ui/src/grupos.ts'), temas = leer('apps/napia/ui/src/Temas.tsx')
    expect(g).toContain("faltan: (t: TrackProgress) => t.state === 'noEncontrado' || t.state === 'fallo' || falsa(t),")
    expect(b).toContain('const faltanTemas = tracks.filter(FILTRO.faltan)')
    expect(b).toContain('const noSePudo = faltan - (c?.noEncontrado ?? 0)')
    // desde el 15/12 (1.1.6) es una cifra grande de Temas.tsx que filtra: «no se consiguieron» = todo lo que faltó; la ⓘ separa
    // nadie lo tenía / no se pudieron, y Bajada se la pasa armada
    expect(b).toContain('faltaInfo={T.noConseguidosTip(n(c.noEncontrado), n(noSePudo))}')
    expect(temas).toContain("cifra('falta', c.falta, T.noConseguidos(c.falta), c.falta ? 'atencion' : 'neutro', { info: c.falta ? faltaInfo : undefined")
  })
})

describe('lo que el recorrido medía mal', () => {
  it('el botón principal es uno que se puede tocar: uno apagado no cuenta', () => {
    expect(MEDIR).toContain("button.btn:not(.ghost):not(.danger):not(.small):not(:disabled)")
  })
  it('lo escondido adentro de una lista que se desplaza no está encimado con nada: se mide el pedazo que se ve', () => {
    expect(MEDIR).toContain('r: aLaVista(el)')
    expect(MEDIR).toMatch(/aLaVista = \(el\) =>[\s\S]*Math\.max\(t, q\.top\)[\s\S]*Math\.min\(b, q\.bottom\)/)
  })
  it('con una sección plegable abierta no avisa del botón principal, y al terminar dice todas las vistas (castellano e inglés)', () => {
    const r = leer('scripts/recorrido.ts')
    expect(r).toContain("!med.principal.aLaVista && !variante.startsWith('plegable')")
    expect(r).toContain('${rec.vistas.length} vistas (')
  })
})

describe('las frases que escribe PAILA no se cortan con «…»', () => {
  it('en Mejorar calidad, lo que tenés baja de renglón; en la Bandeja, el porqué de cada fila también', () => {
    const css = leer('apps/paila/ui/src/styles/listas.css')
    expect(css).toContain('.wl-fila > .num { overflow-wrap: anywhere; line-height: 1.25; }')
    expect(css).not.toMatch(/\.wl-fila > \.num \{[^}]*ellipsis/)
    expect(ui('Inbox.tsx')).toContain('className="muted small bj-porque"') // el porqué, también cuando abre la ficha del tema emparejado
  })
})

describe('Sonido no pide su resumen sin parar', () => {
  it('al avisarle a la barra de arriba no vuelve a pedirlo por su propio aviso (era un bucle que trababa la ventana)', () => {
    const s = ui('Sonido.tsx')
    // el único que avisa es `avisar`, que deja anotado que el aviso es propio
    expect(s.match(/onStaged\(\)/g)).toHaveLength(1)
    expect(s).toContain('const avisar = useCallback(() => { miAviso.current = Date.now(); onStaged() }, [onStaged])')
    // y el que escucha los cambios de la barra no llama a `cargar` (que avisa) ni a `avisar`
    const escucha = /useAlCambiarCambios\(\(\) => \{([^\n]*)\}\)/.exec(s)?.[1] ?? ''
    expect(escucha).toContain('if (Date.now() - miAviso.current < 3000) { miAviso.current = 0; return }')
    expect(escucha).not.toMatch(/cargar\(\)|avisar\(\)|onStaged/)
  })
})
