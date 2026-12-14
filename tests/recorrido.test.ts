// El recorrido automático de la app (`npm run recorrido`), lo que se calcula sin ventana: textos sin traducir, el mismo número
// distinto en dos pantallas, la pantalla que cambia sola, qué texto cortado cuenta, qué cambió contra el recorrido anterior y
// el freno de la búsqueda de internet en la copia de la base.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, describe, expect, it } from 'vitest'
import { aNumero, cambiosSolos, claveAviso, datosDeLaBase, esDelPrograma, frenarInternet, leerMedidas, numerosDistintos, sinTraducir, type Aviso } from '../scripts/recorrido-controles'
import { comparar, recorridoAnterior, type Recorrido, type Vista } from '../scripts/recorrido-informe'

const dirs: string[] = []
const nueva = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-recorrido-')); dirs.push(d); return d }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })

describe('recorrido: textos sin traducir', () => {
  it('en la pantalla en inglés, el castellano que quedó igual que en la de castellano', () => {
    const r = sinTraducir(['Vaciar la papelera', 'Buscar de nuevo', 'Aplicar'], ['Empty the trash', 'Buscar de nuevo', 'Apply'])
    expect(r.enIngles).toEqual(['Buscar de nuevo'])
    expect(r.enCastellano).toEqual([])
  })
  it('en la pantalla en castellano, el inglés que está igual en la de inglés', () => {
    expect(sinTraducir(['Choose your folders', 'Carpetas'], ['Choose your folders', 'Folders']).enCastellano).toEqual(['Choose your folders'])
  })
  it('no marca marcas ni formatos, ni lo que sale de la música', () => {
    const r = sinTraducir(['Rekordbox', 'FLAC', 'Los Piojos · 1999'], ['Rekordbox', 'FLAC', 'Los Piojos · 1999'], (t) => /Piojos/.test(t))
    expect(r).toEqual({ enIngles: [], enCastellano: [] })
  })
})

describe('recorrido: el mismo número en dos pantallas', () => {
  const arriba = 'PAILA · Listo · Para aplicar: 487 en 487 temas · Aplicar'
  it('lee el total y el tamaño con el texto de cada pantalla, y lo de aplicar de la barra de arriba', () => {
    expect(leerMedidas('home', '', 't', 'CÓMO ESTÁ TU MÚSICA · 3.045 TEMAS')).toMatchObject([{ cual: 'total de temas', valor: 3045 }])
    expect(leerMedidas('library', '', 't', 'MÚSICA\n3.150 temas · 56,8 GB').map((l) => [l.cual, l.valor])).toEqual([['total de temas', 3150], ['tamaño de la música (GB)', 56.8]])
    // en Estadísticas, «487 en 487 temas» de la barra de arriba no es el total de la música
    const s = leerMedidas('stats', '', 't', `Para aplicar: 487 en 487 temas\nAsí está armada tu carpeta de Música: 3.045 temas, 56,8 GB.`, arriba)
    expect(s.map((l) => [l.cual, l.valor])).toEqual([['total de temas', 3045], ['tamaño de la música (GB)', 56.8], ['para aplicar', 487]])
    expect(leerMedidas('trash', '', 't', 'La papelera tiene 25 temas', '')).toEqual([])
  })
  it('los números con punto de miles y coma decimal', () => {
    expect([aNumero('3.045'), aNumero('56,8'), aNumero('1.234.567'), aNumero('12')]).toEqual([3045, 56.8, 1234567, 12])
  })
  it('avisa cuando una medida no da lo mismo en todas, y dice dónde da cuánto', () => {
    const ls = [...leerMedidas('home', '', 't', 'CÓMO ESTÁ TU MÚSICA · 3.045 TEMAS'), ...leerMedidas('stats', '', 't', 'tu carpeta de Música: 3.045 temas, 56,8 GB'), ...leerMedidas('library', '', 't', '3.150 temas · 56,8 GB')]
    const av = numerosDistintos(ls)
    expect(av).toHaveLength(1)
    expect(av[0]).toMatchObject({ tipo: 'número distinto', tamano: 't' })
    expect(av[0].detalle).toBe('total de temas: 3.045 en home, stats · 3.150 en library')
  })
  it('lo mismo en todas, o en otro tamaño de ventana, no es un aviso', () => {
    expect(numerosDistintos([...leerMedidas('home', '', 'a', 'CÓMO ESTÁ TU MÚSICA · 10 TEMAS'), ...leerMedidas('library', '', 'a', '10 temas · 1 GB'), ...leerMedidas('library', '', 'b', '12 temas · 1 GB')])).toEqual([])
  })
})

describe('recorrido: lo demás que se controla', () => {
  it('la pantalla que cambia sola: un cambio que el recorrido no pidió', () => {
    const cs = [{ de: 'ordenar/online', a: 'ordenar/tidy', at: 1, pedido: false }, { de: 'inicio/home', a: 'musica/-', at: 2, pedido: true }]
    expect(cambiosSolos(cs)).toEqual([cs[0]])
  })
  it('un texto cortado cuenta si es del programa; el nombre de un tema o de un artista, no', () => {
    const programa = ['Seguir buscando (0 pendientes)', 'NOTA', 'Aplicar']
    expect(esDelPrograma('Seguir buscando (0 pend', programa)).toBe(true)
    expect(esDelPrograma('NOTAⒾ', programa)).toBe(true)
    expect(esDelPrograma('Patricio Rey y sus Redonditos de Ricota', programa)).toBe(false)
  })
  it('dos avisos iguales salvo los números son el mismo aviso', () => {
    const a: Aviso = { tipo: 'número distinto', pantalla: 'home', variante: '', tamano: '1600x1000', detalle: 'total de temas: 3.045 en home · 3.150 en library' }
    expect(claveAviso(a)).toBe(claveAviso({ ...a, detalle: 'total de temas: 3.050 en home · 3.160 en library' }))
    expect(claveAviso(a)).not.toBe(claveAviso({ ...a, pantalla: 'stats' }))
  })
  it('frena la búsqueda de internet escribiendo en la copia de la base que hoy ya se buscó', () => {
    const d = nueva()
    const db = new DatabaseSync(path.join(d, 'paila.db'))
    db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT); INSERT INTO settings VALUES ('ordenar.internet.at', '5')")
    db.close()
    frenarInternet(d)
    const otra = new DatabaseSync(path.join(d, 'paila.db'))
    const v = Number((otra.prepare("SELECT value FROM settings WHERE key = 'ordenar.internet.at'").get() as { value: string }).value)
    otra.close()
    expect(Date.now() - v).toBeLessThan(60_000)
  })
})

describe('recorrido: lo que sale de la música no es un texto del programa', () => {
  const base = () => {
    const d = nueva()
    const db = new DatabaseSync(path.join(d, 'paila.db'))
    db.exec(`CREATE TABLE files (artist TEXT, album_artist TEXT, title TEXT, album TEXT, genre TEXT, rel_path TEXT); CREATE TABLE playlists (name TEXT);
      INSERT INTO files VALUES ('Los Piojos', NULL, 'Tan solo', 'Ritual', 'Rock', 'Biblioteca/Callejeros/2005 - Rocanroles sin destino/Sería una pena.mp3');
      INSERT INTO files VALUES ('Indio Solari y los Fundamentalistas del Aire Acondicionado', NULL, 'Canción para un terrorista bonito', NULL, NULL, 'x.mp3');
      INSERT INTO playlists VALUES ('VARIETE')`)
    db.close()
    return datosDeLaBase(d)
  }
  it('un artista, un disco, una carpeta o una playlist, solos o con su año, su guion o su ruta', () => {
    const esDato = base()
    for (const t of ['Los Piojos · 1999', 'VARIETE', '— Tan solo', 'Los Piojos –', '· Los Piojos', 'Biblioteca/Callejeros/2005 - Rocanroles sin destino/SERÍA UNA PENA.mp3', 'F:\\Respaldos\\tags-2026\\Música-1']) expect(esDato(t), t).toBe(true)
  })
  it('cortado por la pantalla también (desde 16 letras), y una ayuda que es una lista de nombres', () => {
    const esDato = base()
    expect(esDato('Indio Solari y los Fundamentalistas del')).toBe(true)
    expect(esDato('Canción para un terrorista bonito Indio Solari y los Fundame')).toBe(true)
    expect(esDato('El Mismo Canal\nNiño\nRata')).toBe(true)
  })
  it('lo que escribe el programa sigue contando, aunque hable de la música', () => {
    const esDato = base()
    for (const t of ['mismo tema, otra versión', 'comparten 44 s de audio; mismo tema, otra versión', 'Seguir buscando (0 pendientes)', '( Calidad CD real )', 'Buscar de nuevo']) expect(esDato(t), t).toBe(false)
    expect(sinTraducir(['mismo tema, otra versión', 'Los Piojos · 1999'], ['mismo tema, otra versión', 'Los Piojos · 1999'], esDato).enIngles).toEqual(['mismo tema, otra versión'])
  })
  it('una base vieja sin alguna tabla no rompe', () => {
    const d = nueva()
    const db = new DatabaseSync(path.join(d, 'paila.db')); db.exec("CREATE TABLE playlists (name TEXT); INSERT INTO playlists VALUES ('Cumbia')"); db.close()
    expect(datosDeLaBase(d)('Cumbia')).toBe(true)
  })
})

describe('recorrido: contra el anterior', () => {
  const vista = (pantalla: string, variante = ''): Vista => ({ pantalla, variante, tamano: '1600x1000', idioma: 'es', titulo: pantalla, cual: pantalla, texto: '', ms: 1, programa: [], desplazable: 0 })
  const aviso = (pantalla: string, detalle: string): Aviso => ({ tipo: 'botón que no hace nada', pantalla, variante: '', tamano: '1600x1000', detalle })
  const rec = (fecha: string, x: Partial<Recorrido>): Recorrido => ({ fecha, tamanos: ['1600x1000'], vistas: [], avisos: [], lecturas: [], segundos: 1, conInternet: false, ...x })
  it('avisos nuevos y resueltos, números que cambiaron y pantallas que aparecen o faltan', () => {
    const antes = rec('2026-12-10_0900', { vistas: [vista('home'), vista('trash')], avisos: [aviso('home', 'div.th «»'), aviso('trash', 'span «Vaciar»')], lecturas: leerMedidas('library', '', '1600x1000', '3.150 temas · 56,8 GB') })
    const ahora = rec('2026-12-11_0900', { vistas: [vista('home'), vista('stats', 'pestaña Artistas15')], avisos: [aviso('home', 'div.th «»'), aviso('stats', 'div.barra «»')], lecturas: leerMedidas('library', '', '1600x1000', '3.160 temas · 56,8 GB') })
    const c = comparar(antes, ahora)
    expect(c.contra).toBe('2026-12-10_0900')
    expect(c.avisosNuevos.map((a) => a.pantalla)).toEqual(['stats'])
    expect(c.avisosResueltos.map((a) => a.pantalla)).toEqual(['trash'])
    expect(c.numeros).toEqual([{ cual: 'total de temas', pantalla: 'library', antes: 3150, ahora: 3160 }])
    expect(c.vistasNuevas).toEqual(['1600x1000 · stats · pestaña Artistas#'])
    expect(c.vistasQueFaltan).toEqual(['1600x1000 · trash'])
  })
  it('el recorrido anterior es la carpeta más nueva de antes que tenga su recorrido.json', () => {
    const d = nueva()
    for (const [n, con] of [['2026-12-09_0900', true], ['2026-12-10_0900', true], ['2026-12-10_1500', false], ['2026-12-12_0900', true]] as const) { fs.mkdirSync(path.join(d, n)); if (con) fs.writeFileSync(path.join(d, n, 'recorrido.json'), '{}') }
    expect(recorridoAnterior(d, '2026-12-11_0900')).toBe(path.join(d, '2026-12-10_0900'))
    expect(recorridoAnterior(d, '2026-12-09_0900')).toBeNull()
    expect(recorridoAnterior(path.join(d, 'no-existe'), '2026-12-11_0900')).toBeNull()
  })
})
