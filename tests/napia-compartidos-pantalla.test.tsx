// La pantalla «Qué se llevan de tu carpeta» de NAPIA (apps/napia/ui/src/Compartidos.tsx, D215): el historial con sus días y el
// total desde cuándo hay registro, el ranking con veces y última vez, la lista carpeta por carpeta, cada estado vacío, y que con
// 100.000 subidas se dibujan solo unos pocos renglones. En castellano y en inglés. Se arma el HTML sin ventana (react-dom/server).
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import { historialDe } from '@paila/core/sockseek/compartidos'
import type { ListaCompartida } from '@paila/shared/napia-compartidos'
import { VistaHistorial, VistaLista, VistaMas } from '../apps/napia/ui/src/Compartidos'
const muchas = (n: number) => Array.from({ length: n }, (_, i) => ({ fecha: viejo(1, 0) + i * 60_000, bytes: 1, tema: `Biblioteca\\Artista ${i % 50}\\Tema ${i}.mp3` }))

const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ')
const viejo = (d: number, h: number) => new Date(2025, 2, d, h).getTime() // marzo de 2025: nunca «hoy» ni «ayer»
const h = historialDe([
  { fecha: viejo(10, 9), bytes: 5 * 1024 ** 2, tema: 'Biblioteca\\Gardel\\Volver.mp3' },
  { fecha: viejo(11, 21), bytes: 40 * 1024 ** 2, tema: 'Biblioteca\\Piazzolla\\Adiós Nonino\\03 - Libertango.flac' },
  { fecha: viejo(11, 22), bytes: 5 * 1024 ** 2, tema: 'Biblioteca\\Gardel\\Volver.mp3' },
], 1, true, Date.now())
const lista: ListaCompartida = { carpeta: 'D:\\Biblioteca', existe: true, total: 3, tope: null, ms: 5, leida: new Date(2026, 11, 22, 18, 5).getTime(), nada: null, prendido: true, soulseek: null, pendiente: null, viejo: false, ocultosSinMirar: false, sinLeer: 0, carpetas: [
  { donde: '', archivos: ['suelto.mp3'] },
  { donde: 'Piazzolla › Adiós Nonino', archivos: ['01 - Adiós Nonino.flac', '03 - Libertango.flac'] },
] }

afterEach(() => ponerIdioma('es'))

describe('el historial', () => {
  it('cuántos y desde cuándo, cada día con su cabeza, la hora, el tema legible, sus carpetas y el tamaño', () => {
    const t = texto(renderToStaticMarkup(<VistaHistorial h={h} busca="" alto={28} />))
    expect(t).toContain('3 bajadas de 2 temas distintos desde el 10 de marzo de 2025 · 50 MB')
    expect(t).toContain('Un renglón del registro no se pudo leer y no se cuenta.')
    expect(t).toMatch(/Martes, 11 de marzo de 2025 2 bajadas · 45 MB/)
    expect(t).toMatch(/22:00 Volver · Gardel 5 MB/)
    expect(t).toMatch(/21:00 Libertango · Piazzolla › Adiós Nonino 40 MB/)
    expect(t).not.toMatch(/usuario|quién/i) // nunca quién: no se sabe
    expect(texto(renderToStaticMarkup(<VistaHistorial h={h} busca="nadie" alto={28} />))).toContain('Nada con eso.')
  })
  it('en inglés', () => {
    ponerIdioma('en')
    const t = texto(renderToStaticMarkup(<VistaHistorial h={h} busca="" alto={28} />))
    expect(t).toContain('3 downloads of 2 different tracks since March 10, 2025 · 50 MB')
    expect(t).toMatch(/Tuesday, March 11, 2025 2 downloads · 45 MB/)
  })
  it('el mismo archivo muchas veces seguidas: un renglón con × y la cuenta del día entera', () => {
    const seguidas = historialDe([1, 2, 3, 4, 5, 6, 7].map((m) => ({ fecha: viejo(12, 10) + m * 60_000, bytes: 1024 ** 2, tema: 'Biblioteca\\Bach\\01 - Preludio.flac' })), 0, true, Date.now())
    const t = texto(renderToStaticMarkup(<VistaHistorial h={seguidas} busca="" alto={28} />))
    expect(t).toMatch(/7 bajadas · 7 MB 10:07 Preludio · Bach × 7 7 MB/)
    expect((renderToStaticMarkup(<VistaHistorial h={seguidas} busca="" alto={28} />).match(/role="listitem"/g) ?? []).length).toBe(2)
  })
  it('con 100.000 subidas dibuja solo los primeros renglones', () => {
    const grande = historialDe(muchas(100_000), 0, true, Date.now())
    const html = renderToStaticMarkup(<VistaHistorial h={grande} busca="" alto={28} />)
    expect((html.match(/role="listitem"/g) ?? []).length).toBeLessThan(40)
    expect(html).toContain('100.000 bajadas de 100.000 temas distintos desde el')
    expect(html).toContain('aria-setsize="')
  })
})

describe('los más bajados', () => {
  it('desde cuándo hay registro, el puesto, las veces y la última', () => {
    const t = texto(renderToStaticMarkup(<VistaMas h={h} busca="" alto={28} />))
    expect(t).toContain('Cuántas veces se llevaron cada tema desde el 10 de marzo de 2025: ahí empieza el registro, lo de antes no está anotado.')
    expect(t).toMatch(/1 Volver · Gardel 2 veces última: 11\/3\/2025 2 Libertango · Piazzolla › Adiós Nonino 1 vez/)
    ponerIdioma('en')
    const en = texto(renderToStaticMarkup(<VistaMas h={h} busca="" alto={28} />))
    expect(en).toContain("How many times each track was taken since March 10, 2025: that's where the record starts; nothing before it was noted.")
    expect(en).toMatch(/2 times last: 3\/11\/2025 .* once/)
  })
})

describe('lo que compartís', () => {
  it('cuántos en cuántas carpetas, cada carpeta (la compartida por su nombre) y sus temas con el formato', () => {
    const t = texto(renderToStaticMarkup(<VistaLista l={lista} busca="" alto={28} />))
    expect(t).toContain('3 temas en 2 carpetas: es lo que las demás personas pueden buscar y bajarse mientras NAPIA está conectada.')
    expect(t).toContain('Leída a las 18:05.')
    expect(t).not.toContain('no está conectada')
    expect(t).toMatch(/Biblioteca 1 tema suelto MP3 Piazzolla › Adiós Nonino 2 temas Adiós Nonino FLAC Libertango FLAC/)
    ponerIdioma('en')
    expect(texto(renderToStaticMarkup(<VistaLista l={lista} busca="" alto={28} />))).toContain('3 tracks in 2 folders: this is what other people can search and download while NAPIA is connected.')
  })
  it('leyendo, sin carpeta, la carpeta que no está, vacía y cortada en el tope', () => {
    const t = (l: ListaCompartida | null) => texto(renderToStaticMarkup(<VistaLista l={l} busca="" alto={28} />))
    expect(t(null)).toContain('Leyendo la carpeta…')
    expect(t({ ...lista, carpeta: null })).toContain('Ahora no compartís ninguna carpeta.')
    expect(t({ ...lista, existe: false })).toContain('La carpeta no está ahora (¿un disco desenchufado?)')
    expect(t({ ...lista, total: 0, carpetas: [] })).toContain('En esa carpeta no hay temas de audio.')
    expect(t({ ...lista, tope: 200_000 })).toContain('La carpeta tiene más de 200.000 temas: se muestran los primeros 200.000.')
    // si ahora no se comparte nada, eso, y ninguna lista que parezca compartida
    expect(t({ ...lista, nada: 'sin-base' })).toContain('Ahora no se comparte nada: NAPIA no pudo leer la base de PAILA')
    expect(t({ ...lista, nada: 'sin-base' })).not.toContain('Libertango')
    expect(t({ ...lista, nada: 'no-sabe' })).toContain('Este sockseek no sabe compartir: ahora no se comparte nada.')
    expect(t({ ...lista, prendido: false })).toContain('NAPIA no está conectada a Soulseek ahora: esto es lo que se va a compartir cuando se conecte.')
    expect(t({ ...lista, soulseek: { temas: 2, cuando: new Date(2026, 11, 22, 17, 0).getTime() } })).toContain('Soulseek ve 2 temas: es lo que había a las 17:00, cuando NAPIA se conectó.')
    expect(t({ ...lista, soulseek: { temas: 3, cuando: 1 } })).not.toContain('Soulseek ve')
    expect(t({ ...lista, pendiente: 'pronto' })).toContain('Cambiaste lo privado en PAILA: para dejar de compartirlo, NAPIA reinicia la conexión en menos de un minuto. Mientras, nadie puede bajarse nada, pero los nombres se siguen viendo en las búsquedas de los demás hasta que reinicie.')
    expect(t({ ...lista, pendiente: 'al-terminar', soulseek: { temas: 2, cuando: 1 } })).toContain('cuando termine lo que está haciendo (una bajada o una búsqueda en la red; lo revisa cada 30 segundos)')
    expect(t({ ...lista, pendiente: 'pronto', soulseek: { temas: 2, cuando: 1 } })).not.toContain('Soulseek ve') // no le echa la culpa a otra cosa
    expect(t({ ...lista, nada: 'sin-base', soulseek: { temas: 9, cuando: new Date(2026, 11, 22, 17, 0).getTime() } })).toContain('Soulseek dice que está compartiendo 9 temas (lo leyó a las 17:00), pero NAPIA no puede armar la lista de cuáles.')
    expect(t({ ...lista, soulseek: { temas: 0, cuando: new Date(2026, 11, 22, 17, 0).getTime() } })).toContain('Soulseek dice que no está compartiendo ningún tema (lo leyó a las 17:00)')
    expect(t({ ...lista, viejo: true })).toContain('Este sockseek es anterior al que deja afuera lo privado')
    ponerIdioma('en')
    expect(t(null)).toContain('Reading the folder…')
    expect(t({ ...lista, prendido: false })).toContain("NAPIA isn’t connected to Soulseek right now")
    expect(t({ ...lista, pendiente: 'pronto' })).toContain("You changed what's private in PAILA: to stop sharing it, NAPIA restarts the connection in less than a minute. Meanwhile nobody can download anything, but the names still show up in other people's searches until it restarts.")
    expect(t({ ...lista, nada: 'no-sabe', soulseek: { temas: 9, cuando: 1 } })).toContain('Soulseek says it is sharing 9 tracks')
    expect(t({ ...lista, carpeta: null })).toContain("You're not sharing any folder right now.")
  })
})
