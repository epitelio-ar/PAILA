// NAPIA con barra lateral (rediseño del 14/12, el autor: «mejoraste el menú superficialmente nomás»). Sin reloj ni Electron:
// (1) cada función de antes sigue alcanzable desde alguna sección; (2) el indicador de la bajada está en el marco, en todas;
// (3) Bajando muestra solo lo que baja o espera (los truchos y lo que no se consiguió, plegado) y un disco entero es un renglón;
// (4) Compartir en palabras (Poco · Normal · Mucho · A medida); (5) «Buscar de otra forma» trae formas concretas por motivo;
// (6) el Historial agrupa lo que faltó por motivo.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RunStatus, TandaEstado, TrackProgress } from '@paila/shared/napia'
import { deLoEscrito } from '@paila/shared/napia'
import { formasDeBuscar } from '@paila/core/sockseek/formas-de-buscar'
import { SECCIONES, contadorBajando, estadoBajada, seccionInicial, type Seccion } from '../apps/napia/ui/src/secciones'
import BarraLateral from '../apps/napia/ui/src/BarraLateral'
import Temas from '../apps/napia/ui/src/Temas'
import { NIVELES, nivelDe } from '../apps/napia/ui/src/nivelCompartir'
import { aLaVista, grupoDe } from '../apps/napia/ui/src/grupos'
import { formato, motivoDe, porMotivo } from '../apps/napia/ui/src/HistorialTanda'

const UI = 'apps/napia/ui/src'
const leer = (f: string) => fs.readFileSync(path.join(UI, f), 'utf8')

/** Los archivos de la interfaz que se dibujan desde App.tsx (siguiendo los import './x'). */
function alcanzables(): Set<string> {
  const vistos = new Set<string>(), cola = ['App.tsx']
  while (cola.length) {
    const f = cola.pop()!
    if (vistos.has(f)) continue
    vistos.add(f)
    for (const m of leer(f).matchAll(/from '\.\/([^']+)'/g)) {
      const x = ['.tsx', '.ts'].map((e) => m[1] + e).find((e) => fs.existsSync(path.join(UI, e)))
      if (x) cola.push(x)
    }
  }
  return vistos
}

describe('cada función de antes sigue alcanzable', () => {
  // lo que la interfaz de NAPIA le pedía al programa antes del rediseño (commit 2f892606)
  const ANTES = 'abrirPaginaAcoustid abrirWindows ajustarCompartir arreglarFirewall buscarDisco buscarMusica cancel cancelarRed chooseDestino claveAcoustid compartir confirmDestino cuentaAparte deNuevoEnTanda dejarDeCompartir destino discoDeezer discografia elegirCompartir enLaRed estilo firewall historial info initialList limpiarTanda masEscuchado moverEnTanda notaCapturar notaGuardar notaHay onEstilo onMenu onRed onStatus onTanda onUpdates openConfig openFolder openList openPaila openRouter openSockseekPage options parseText pathForFile playlistDeezer ponerClaveAcoustid ponerCuenta previous puerto renombrarEnTanda sacarDeTanda sacarDelHistorial saveMissing setOptions start status sumarATanda tanda tapasDeArtista temasDeDisco temasDisco updates updatesActualizar updatesInstalar variantes verEnPaila vistaCompartido yaTenes'.split(' ')
  it('cada pedido de antes lo hace algún archivo que se dibuja desde App', () => {
    const todo = [...alcanzables()].map(leer).join('\n') + leer('main.tsx')
    const faltan = ANTES.filter((a) => !todo.includes(`window.napia.${a}`) && !todo.includes(`napia.${a}(`))
    expect(faltan).toEqual([])
  })
  it('App dibuja las cinco secciones, la cuenta y «Buscar de otra forma»', () => {
    const app = leer('App.tsx')
    for (const s of SECCIONES) expect(app).toContain(`vista === '${s.key}' &&`)
    expect(app).toMatch(/<Cuenta info=\{info\}/)
    expect(app).toMatch(/<Reintentar para=\{reintentar\}/)
    expect(app).toMatch(/<Preparar info=\{info\}/) // lo que falta para bajar, arriba de cualquier sección
  })
  it('cada cosa en su lugar: Ajustes (carpeta, calidad, velocidad, cuenta, al prender, AcoustID), Compartir, Bajando', () => {
    const ajustes = leer('Ajustes.tsx'), compartir = leer('Compartir.tsx'), bajando = leer('Bajando.tsx')
    for (const x of ['<DondeSeGuarda', '<CalidadYOpciones', '<Velocidad', 'onClick={onCuenta}', 'alPrender', '<ClaveAcoustid']) expect(ajustes).toContain(x)
    for (const x of ['elegirCompartir', 'dejarDeCompartir', 'ajustarCompartir', '<CompartidoVista']) expect(compartir).toContain(x)
    for (const x of ['<Entrada', '<Bajada', 'yaTenes', 'previous', 'confirmDestino']) expect(bajando).toContain(x)
    expect(leer('App.tsx')).not.toMatch(/<Paso|Pestanas/) // sin pasos numerados ni pestañas arriba
  })
  it('el menú Ver lleva a cada sección', () => {
    const menu = fs.readFileSync('apps/napia/electron/menu.ts', 'utf8')
    SECCIONES.forEach((s, i) => expect(menu).toContain(`'${s.key}', 'CmdOrCtrl+${i + 1}'`))
  })
})

const pista = (title: string, state: TrackProgress['state'], extra: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'Virus', title, state, percent: null, detail: null, path: null, format: null, ...extra })
const lista = { name: 'Mi lista', source: 'x', skipped: [], tracks: [{ artist: 'Virus', title: 'A', album: null, duration: null }] }
const status = (tracks: TrackProgress[], running = true): RunStatus => ({
  running, preparando: false, tandaId: 'a', listName: 'Mi lista', folder: 'C:/x', tracks,
  counts: { espera: 0, buscando: 0, bajando: 0, bajado: 0, yaEstaba: 0, noEncontrado: 0, fallo: 0, cancelado: 0 }, peerErrors: 0, problem: null, puerto: null, finished: null, log: [], calidad: null,
} as unknown as RunStatus)

describe('el indicador de la bajada, desde cualquier sección', () => {
  const s = status([pista('A', 'bajado'), pista('B', 'bajando', { percent: 40 }), pista('C', 'espera')])
  s.counts.bajado = 1
  const tanda: TandaEstado = { items: [{ id: 'a', list: lista, estado: 'bajando' } as unknown as TandaEstado['items'][number]], frenada: null }
  it('estadoBajada y el contador: «1/3» mientras baja; en espera, cuántas listas; al terminar, nada', () => {
    const e = estadoBajada(tanda, s)
    expect(e).toMatchObject({ tipo: 'bajando', hechos: 1, total: 3, lista: 'Mi lista', nLista: 1, listas: 1 })
    expect(contadorBajando(e)).toBe('1/3')
    expect(contadorBajando(estadoBajada({ items: [{ ...tanda.items[0], estado: 'espera' }, { ...tanda.items[0], id: 'b', estado: 'espera' }], frenada: null }, null))).toBe('2')
    expect(estadoBajada({ items: [], frenada: null }, null)).toBeNull()
  })
  it('la barra lateral lo dibuja en todas las secciones, y App la dibuja fuera de las secciones', () => {
    for (const k of SECCIONES.map((x) => x.key) as Seccion[]) {
      const html = renderToStaticMarkup(<BarraLateral seccion={k} onSeccion={() => {}} onInicio={() => {}} bajada={estadoBajada(tanda, s)} historial={3} compartiendo onAbrirPaila={() => {}} />)
      expect(html).toContain('data-indicador="bajando"')
      expect(html).toContain(`data-seccion="${k}" class="napia-sec on"`)
    }
    const app = leer('App.tsx')
    expect(app.indexOf('<BarraLateral')).toBeLessThan(app.indexOf("vista === 'buscar'"))
    expect(app).toMatch(/bajada=\{estadoBajada\(tanda, status\)\}/)
  })
  it('abre en Bajando si ya baja o hay algo esperando; si no, en Buscar', () => {
    expect(seccionInicial(true, false)).toBe('bajando')
    expect(seccionInicial(false, true)).toBe('bajando')
    expect(seccionInicial(false, false)).toBe('buscar')
  })
})

describe('Bajando: solo lo que baja o espera', () => {
  const truchoEspera = pista('Trucho', 'bajado', { calidad: { estado: 'trucho' } as TrackProgress['calidad'] })
  const ts = [pista('Llegó', 'bajado'), pista('Nadie', 'noEncontrado'), truchoEspera, pista('Bajando', 'bajando', { percent: 10 }), pista('Espera', 'espera'), pista('Falla', 'fallo')]
  it('lo trucho que espera otra fuente y lo terminado mal van a «no se consiguieron»; lo que llegó, aparte', () => {
    expect(ts.map(grupoDe)).toEqual(['listo', 'falta', 'falta', 'curso', 'espera', 'falta'])
    expect(aLaVista(ts).map((t) => t.title)).toEqual(['Bajando', 'Espera'])
  })
  it('la lista a la vista no tiene los no conseguidos; están en un renglón plegado', () => {
    const html = renderToStaticMarkup(<Temas status={status(ts)} running accionDe={() => null} onReintentar={() => {}} />)
    const vista = html.slice(0, html.indexOf('temas-malos'))
    expect(vista).toContain('Bajando'); expect(vista).toContain('Espera')
    expect(vista).not.toContain('Nadie'); expect(vista).not.toContain('Trucho'); expect(vista).not.toContain('Llegó')
    expect(html).toMatch(/<details class="temas-plegado temas-malos">/)
    expect(html).toContain('3 no se consiguieron')
    expect(html).toMatch(/<details class="temas-plegado temas-listos">/)
  })
  it('un disco pedido entero es un solo renglón: «bajando la carpeta… 3 de 12», y si pasa a tema por tema, «buscando los que faltan (N)»', () => {
    const doce = Array.from({ length: 12 }, (_, i) => pista(`T${i}`, i < 3 ? 'bajado' : 'espera'))
    const con = (fase: boolean) => renderToStaticMarkup(<Temas status={status(doce)} running carpeta={{ llegaron: 3, truchos: 0, de: 12, fase: fase ? { tipo: 'bajando', archivos: 3, porcentaje: 25 } : null }} accionDe={() => null} onReintentar={() => {}} />)
    expect(con(true)).toMatch(/<details class="temas-disco">/)
    expect(con(true)).toContain('3 de 12')
    expect(con(false)).toContain('buscando los que faltan (9)')
  })
})

describe('Compartir en palabras', () => {
  it('los niveles son números fijos, y los números de cada nivel vuelven a ese nivel', () => {
    expect(NIVELES.poco).toEqual({ subidas: 1, velocidadKib: 200 })
    expect(NIVELES.normal).toEqual({ subidas: 2, velocidadKib: 500 }) // lo de fábrica (core/sockseek/compartir.ts)
    for (const k of ['poco', 'normal', 'mucho'] as const) expect(nivelDe(NIVELES[k].subidas, NIVELES[k].velocidadKib)).toEqual({ nivel: k, medida: false, lado: null })
  })
  it('2 personas y 1.500 KB/s es «Normal, un poco más alto» (a medida)', () => {
    expect(nivelDe(2, 1500)).toEqual({ nivel: 'normal', medida: true, lado: 'alto' })
    expect(nivelDe(1, 100).nivel).toBe('poco')
    expect(nivelDe(8, 50000).nivel).toBe('mucho')
  })
  it('«Dejar de compartir» pide confirmación y no inventa la velocidad de la conexión', () => {
    const c = leer('Compartir.tsx')
    expect(c).toMatch(/onClick=\{\(\) => setSeguro\(true\)\}>\{T\.dejar\}/)
    expect(c).toMatch(/setSeguro\(false\); void window\.napia\.dejarDeCompartir\(\)/)
    expect(c).toContain('NAPIA no midió cuánto sube tu conexión')
  })
  it('mientras baja se puede cambiar igual: nada apagado por la bajada, y un renglón dice que se aplica al terminar', () => {
    const c = leer('Compartir.tsx')
    expect(c).not.toMatch(/disabled=\{(disabled|bajando)/)
    expect(c).toMatch(/\{bajando && <Aviso>\{T\.mientrasBaja\}<\/Aviso>\}/)
    expect(c).toContain('Se aplica cuando termine la bajada')
  })
})

describe('«Buscar de otra forma» con formas concretas, por motivo', () => {
  const t = { artist: 'Indio Solari y los Fundamentalistas del Aire Acondicionado', title: 'El tío Alberto en el Día de la Bici (Remastered 2020)' }
  it('nadie lo tenía: la búsqueda armada y editable, y hasta 3 de un clic distintas de la de antes', () => {
    const f = formasDeBuscar({ ...t, estado: 'noEncontrado' })
    expect(f.armada).toBe('Indio Solari tio Alberto Dia Bici')
    expect(f.sugerencias.length).toBeGreaterThanOrEqual(2)
    expect(f.sugerencias.length).toBeLessThanOrEqual(3)
    expect(f.sugerencias[0]).toMatchObject({ artist: 'Indio Solari', title: 'El tío Alberto en el Día de la Bici' })
    for (const s of f.sugerencias) expect(s.etiqueta).toBeTruthy()
    expect(f.verLoQueAparecio).toBe(false)
    expect(f.discoEntero).toBeNull()
  })
  it('lo que llegó trucho, no mejor que el tuyo u otra versión: «Ver lo que apareció»; lo que falló, no', () => {
    expect(formasDeBuscar({ ...t, estado: 'soloFalsa' }).verLoQueAparecio).toBe(true)
    expect(formasDeBuscar({ ...t, estado: 'sinMejor' }).verLoQueAparecio).toBe(true)
    expect(formasDeBuscar({ ...t, estado: 'noEncontrado', detalle: 'Solo se encontró otra versión (remix): quedó en «descartados».' }).verLoQueAparecio).toBe(true)
    expect(formasDeBuscar({ ...t, estado: 'fallo' }).verLoQueAparecio).toBe(false)
  })
  it('con el disco sabido, «Buscar el disco entero»', () => {
    expect(formasDeBuscar({ ...t, estado: 'noEncontrado', album: 'Pajaritos, bravos muchachitos' }).discoEntero).toEqual({ artist: t.artist, title: 'Pajaritos, bravos muchachitos' })
  })
  it('lo escrito en el campo: con guion separa artista y tema; sin guion, son palabras', () => {
    expect(deLoEscrito('Virus - Wadu Wadu')).toEqual({ artist: 'Virus', title: 'Wadu Wadu' })
    expect(deLoEscrito('  indio solari  tio alberto bici ')).toEqual({ artist: '', title: 'indio solari tio alberto bici' })
  })
  it('ningún texto dice «probá de otra forma» sin dar la forma', () => {
    const core = fs.readFileSync('packages/core/sockseek/control.ts', 'utf8')
    expect(core).not.toMatch(/Probá buscarlo de otra forma/)
  })
})

describe('Historial: lo que faltó, agrupado por motivo', () => {
  const f = (estado: 'noEncontrado' | 'fallo' | 'soloFalsa' | 'sinMejor', detalle: string | null = null) => ({ artist: 'X', title: estado, estado, detalle })
  it('cada motivo en su grupo, sin grupos vacíos; lo que solo apareció en otra versión, aparte', () => {
    const g = porMotivo([f('fallo'), f('noEncontrado'), f('noEncontrado', 'quedó en «descartados»'), f('soloFalsa'), f('noEncontrado')])
    expect(g.map((x) => [x.motivo, x.temas.length])).toEqual([['noEncontrado', 2], ['otraVersion', 1], ['fallo', 1], ['soloFalsa', 1]])
    expect(motivoDe(f('sinMejor'))).toBe('sinMejor')
  })
  it('el formato sale del nombre del archivo', () => {
    expect(formato('C:/x/Virus - Wadu Wadu.flac')).toBe('FLAC')
    expect(formato(null)).toBe('')
  })
})

describe('la trama de puntos va solo en los fondos (regla del autor, 14/12)', () => {
  const css = leer('napia.css')
  const reglas = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.trim()).filter(Boolean)
  it('la trama solo en el fondo de la barra lateral', () => {
    const conTrama = reglas.filter((r) => r.includes('var(--trama)')).map((r) => r.split('{')[0].trim())
    expect(conTrama).toEqual(['.napia-barra'])
  })
  it('todo fondo traslúcido se pinta sobre un color pleno (no deja ver los puntos)', () => {
    const malos = reglas.filter((r) => /background:[^;]*(rgba\(|--acento-suave|--elegido)/.test(r) && !/background:[^;]*var\(--superficie/.test(r))
    expect(malos).toEqual([])
  })
  it('lo traslúcido del diseño común está tapado en NAPIA, y lo apagado no se vuelve transparente', () => {
    for (const x of ['.casilla.on', '.btn.ghost.on', '.pill-accent', '.napia-sec.on', '.sello-mal', '.zona-soltar {']) expect(css).toContain(x)
    expect(css).toMatch(/\[data-app="napia"\] \.btn:disabled \{ opacity: 1;/)
    expect(css).toMatch(/\[data-app="napia"\] \.casilla\.off \{ opacity: 1; \}/)
  })
})

// Las cifras van de acuerdo con el número: «1 no se consiguió», «1 bajado»; y en el historial no se muestra «bajados 0»
// al lado de lo que no se consiguió (la clase entera: Bajando, el renglón de cada tanda y el resumen del historial).
import { T as TB } from '../apps/napia/ui/src/Bajada.textos'
describe('NAPIA: las cifras en singular y plural', () => {
  it('Bajando', () => {
    expect(TB.noConseguidos(1)).toBe('no se consiguió')
    expect(TB.noConseguidos(3)).toBe('no se consiguieron')
    expect(TB.bajados(1)).toBe('bajado')
    expect(TB.yaEstaban(1)).toBe('ya estaba')
  })
})

import { cifrasLista } from '../apps/napia/ui/src/Entrada'
describe('NAPIA: el renglón de una lista terminada, sin ceros de relleno', () => {
  it('sin «0 bajados» si hay otra cosa que contar', () => {
    expect(cifrasLista({ bajados: 0, noEncontrados: 2 })).toBe('2 no se encontraron')
    expect(cifrasLista({ bajados: 8, noEncontrados: 2 })).toBe('8 bajados, 2 no se encontraron')
    expect(cifrasLista({ bajados: 1 })).toBe('1 bajado')
    expect(cifrasLista({ bajados: 0 })).toBe('0 bajados')
  })
})
