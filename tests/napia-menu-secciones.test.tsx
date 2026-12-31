// NAPIA con el menú arriba, como PAILA (rediseño del 30/12, D254). Sin reloj ni Electron:
// (1) cada función de antes sigue alcanzable desde alguna sección; (2) el indicador de la bajada está en el marco, en todas;
// (3) Bajando (15/12, «como antes pero mejor»): cifras que filtran, todos los temas a la vista, y la carpeta entera no los esconde;
// (4) Compartir en palabras (Poco · Normal · Mucho · A medida); (5) «Buscar de otra forma» trae formas concretas por motivo;
// (6) el Historial agrupa lo que faltó por motivo.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { RunStatus, TandaEstado, TrackProgress } from '@paila/shared/napia'
import { RONDA_PALABRAS, deLoEscrito, rondaDe } from '@paila/shared/napia'
import { aFondoDe } from '@paila/core/sockseek/otra-vuelta'
import { formasDeBuscar } from '@paila/core/sockseek/formas-de-buscar'
import { SECCIONES, detalleBajada, estadoBajada, pastillaBajada, seccionInicial, type Seccion } from '../apps/napia/ui/src/secciones'
import Arriba from '../apps/napia/ui/src/Arriba'
import { armarEnlace } from '@paila/core/sockseek/enlace-armar'
import Temas from '../apps/napia/ui/src/Temas'
import { NIVELES, nivelDe } from '../apps/napia/ui/src/nivelCompartir'
import { contar, enOrden, filtrar, grupoDe } from '../apps/napia/ui/src/grupos'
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
  // lo que la interfaz de NAPIA le pedía al programa antes del rediseño (commit 2f892606). `openConfig` («Abrir la configuración»,
  // para escribir la cuenta de Soulseek en el Bloc de notas) se sacó a propósito el 22/12 (E153): la cuenta va en las dos casillas
  const ANTES = 'abrirPaginaAcoustid abrirWindows ajustarCompartir arreglarFirewall buscarDisco buscarMusica cancel cancelarRed chooseDestino claveAcoustid compartir confirmDestino cuentaAparte deNuevoEnTanda dejarDeCompartir destino discoDeezer discografia elegirCompartir enLaRed estilo firewall historial info initialList limpiarTanda masEscuchado moverEnTanda notaCapturar notaGuardar notaHay onEstilo onMenu onRed onStatus onTanda onUpdates openFolder openList openPaila openRouter openSockseekPage options parseText pathForFile playlistDeezer ponerClaveAcoustid ponerCuenta previous puerto renombrarEnTanda sacarDeTanda sacarDelHistorial saveMissing setOptions start status sumarATanda tanda tapasDeArtista temasDeDisco temasDisco updates updatesActualizar updatesInstalar variantes verEnPaila vistaCompartido yaTenes'.split(' ')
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
    expect(leer('App.tsx')).not.toMatch(/<Paso|Pestanas/) // sin pasos numerados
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
  it('la pastilla: «1 de 3» mientras baja; en espera, cuántas listas; al terminar, nada', () => {
    const e = estadoBajada(tanda, s)
    expect(e).toMatchObject({ tipo: 'bajando', llegaron: 1, total: 3, lista: 'Mi lista', nLista: 1, listas: 1 })
    expect(pastillaBajada(e)).toBe('1 de 3')
    expect(pastillaBajada({ tipo: 'termino', bajados: 3, noConseguidos: 0, listas: 1 })).toBeNull()
    expect(pastillaBajada(estadoBajada({ items: [{ ...tanda.items[0], estado: 'espera' }, { ...tanda.items[0], id: 'b', estado: 'espera' }], frenada: null }, null))).toBe('2 listas')
    expect(estadoBajada({ items: [], frenada: null }, null)).toBeNull()
  })
  it('«llegaron» es una sola cuenta: la del menú y la que lee PAILA; lo que terminó mal y lo que sacaste no suman', () => {
    const mezcla = status([pista('A', 'bajado'), pista('B', 'yaEstaba'), pista('C', 'noEncontrado'), pista('D', 'fallo'), pista('E', 'bajado', { calidad: { estado: 'trucho' } as TrackProgress['calidad'] }), pista('F', 'cancelado', { sacado: true }), pista('G', 'bajado', { faltaRevisar: true })])
    expect(pastillaBajada(estadoBajada(tanda, mezcla))).toBe('2 de 6')
    expect(contar(mezcla.tracks.filter((t) => !t.sacado)).listo).toBe(2)
    expect(armarEnlace(mezcla, { carpeta: null, fin: null, enEspera: 0, falta: null })).toMatchObject({ bajados: 2, total: 6 })
  })
  it('la barra de arriba lo dibuja en todas las secciones, y App la dibuja fuera de las secciones', () => {
    for (const k of SECCIONES.map((x) => x.key) as Seccion[]) {
      const html = renderToStaticMarkup(<Arriba seccion={k} onSeccion={() => {}} onInicio={() => {}} bajada={estadoBajada(tanda, s)} compartiendo onAbrirPaila={() => {}} />)
      expect(html).toMatch(/data-solapa="bajando"[^>]*>Bajando<span class="solapa-n">1 de 3</)
      expect(html).toContain(`data-solapa="${k}" class="solapa on"`)
      expect(html.match(/aria-current="page"/g)).toHaveLength(1)
      expect(html).toContain('aria-label="Compartiendo"')
    }
    expect(detalleBajada(estadoBajada(tanda, s))).toBe('Bajando «Mi lista» · llegaron 1 de 3')
    const app = leer('App.tsx')
    expect(app.indexOf('<Arriba')).toBeLessThan(app.indexOf("vista === 'buscar'"))
    expect(app).toMatch(/const bajada = estadoBajada\(tanda, status, historial\)/)
    expect(app).toContain('bajada={bajada}')
  })
  it('abre en Bajando si ya baja o hay algo esperando; si no, en Buscar', () => {
    expect(seccionInicial(true, false)).toBe('bajando')
    expect(seccionInicial(false, true)).toBe('bajando')
    expect(seccionInicial(false, false)).toBe('buscar')
  })
})

describe('Bajando: cifras que filtran y todos los temas a la vista (15/12)', () => {
  const truchoEspera = pista('Trucho', 'bajado', { calidad: { estado: 'trucho' } as TrackProgress['calidad'] })
  const ts = [pista('Llegó', 'bajado'), pista('Nadie', 'noEncontrado'), truchoEspera, pista('Bajando', 'bajando', { percent: 10 }), pista('Espera', 'espera'), pista('Falla', 'fallo')]
  it('cada tema va a un grupo; lo trucho que espera otra fuente cuenta con lo que no se consiguió', () => {
    expect(ts.map(grupoDe)).toEqual(['listo', 'falta', 'falta', 'curso', 'espera', 'falta'])
    expect(contar(ts)).toEqual({ elegir: 0, curso: 1, espera: 1, revisar: 0, listo: 1, escuchar: 0, falta: 3 })
    expect(filtrar(ts, 'todos').map((t) => t.title)).toEqual(ts.map((t) => t.title)) // en el orden de la lista
    expect(filtrar(ts, 'falta').map((t) => t.title)).toEqual(['Nadie', 'Trucho', 'Falla'])
  })
  it('sin desplegables: todos los temas en la lista y cada solapa es un botón con su cuenta', () => {
    const html = renderToStaticMarkup(<Temas status={status(ts)} running accionDe={() => null} onReintentar={() => {}} />)
    for (const x of ['Llegó', 'Nadie', 'Trucho', 'Bajando', 'Espera', 'Falla']) expect(html).toContain(x)
    expect(html).not.toContain('<details')
    expect([...html.matchAll(/class="filtro[^>]*>([^<]*) <b class="num">(\d+)</g)].map((m) => `${m[1]} ${m[2]}`)).toEqual(['Todos 6', 'Bajando 1', 'Llegaron 1', 'Esperan 1', 'No se consiguieron 3'])
    expect(html).toMatch(/aria-pressed="true"[^>]*>Todos/) // de entrada, Todos
  })
  it('la carpeta entera es un renglón arriba y no esconde los temas; solo dice «disco entero» si es un disco', () => {
    const doce = Array.from({ length: 12 }, (_, i) => pista(`T${i}`, i < 3 ? 'bajado' : 'espera'))
    const con = (fase: boolean, esDisco: boolean) => renderToStaticMarkup(<Temas status={status(doce)} running esDisco={esDisco} carpeta={{ llegaron: 3, truchos: 0, de: 12, fase: fase ? { tipo: 'bajando', archivos: 3, porcentaje: 25 } : null }} accionDe={() => null} onReintentar={() => {}} />)
    for (const h of [con(true, true), con(true, false), con(false, false)]) for (let i = 0; i < 12; i++) expect(h).toContain(`T${i}`)
    expect(con(true, true)).toContain('el disco entero de una sola persona')
    expect(con(true, false)).not.toContain('disco entero')
    expect(con(true, false)).toContain('3 de 12 llegaron')
    expect(con(false, false)).toContain('La carpeta entera trajo 3 de 12')
  })
  it('la X saca lo que todavía no bajó (solo mientras baja y por la conexión única); lo sacado deja de verse', () => {
    const lista = [pista('Llegó', 'bajado'), pista('Espera', 'espera'), pista('Cola', 'bajando', { bytes: 0 }), pista('Baja', 'bajando', { bytes: 5000, percent: 30 }), pista('Fuera', 'cancelado', { sacado: true })]
    const x = (h: string) => (h.match(/aria-label="Sacar de la lista"/g) ?? []).length
    const con = renderToStaticMarkup(<Temas status={{ ...status(lista), sacar: true }} running accionDe={() => null} onReintentar={() => {}} onSacar={() => {}} />)
    expect(x(con)).toBe(2) // la que espera y la que espera su turno en la cola; ni la que llegó ni la que ya está bajando
    expect(con).not.toContain('Fuera')
    expect(con).toContain('Sacaste un tema de la lista.')
    expect(con).toMatch(/Todos <b class="num">4</) // lo sacado no cuenta
    expect(x(renderToStaticMarkup(<Temas status={{ ...status(lista), sacar: false }} running accionDe={() => null} onReintentar={() => {}} onSacar={() => {}} />))).toBe(0)
    expect(x(renderToStaticMarkup(<Temas status={{ ...status(lista), sacar: true }} running={false} accionDe={() => null} onReintentar={() => {}} onSacar={() => {}} />))).toBe(0)
  })
  it('«para elegir»: lo tienen, pero no como se pidió; va primero, en su solapa, y no se mezcla con lo que nadie tiene', () => {
    const elegir = pista('Otra', 'noEncontrado', { motivo: 'NoSuitableFileFound' })
    expect([grupoDe(elegir), grupoDe(pista('X', 'noEncontrado', { motivo: 'NoMatchingResults' })), grupoDe(pista('X', 'noEncontrado', { motivo: 'NoSearchResults' }))]).toEqual(['elegir', 'elegir', 'falta'])
    expect(enOrden([...ts, elegir])[0]).toBe(elegir)
    const html = renderToStaticMarkup(<Temas status={status([...ts, elegir])} running accionDe={() => null} onReintentar={() => {}} />)
    expect(html).toMatch(/filtro-elegir[^>]*>Para elegir <b class="num">1</)
    expect(html).toContain('Lo tienen, pero no como lo pediste')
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
  it('mientras baja se puede cambiar igual: nada apagado por la bajada, y un renglón dice que se guarda sin frenarla', () => {
    const c = leer('Compartir.tsx')
    expect(c).not.toMatch(/disabled=\{(disabled|bajando)/)
    expect(c).toMatch(/\{bajando && <Aviso>\{T\.mientrasBaja\}<\/Aviso>\}/)
    expect(c).toContain('se guarda sin frenar la bajada')
  })
})

describe('«Buscar de otra forma» con formas concretas, por motivo', () => {
  const t = { artist: 'Indio Solari y los Fundamentalistas del Aire Acondicionado', title: 'El tío Alberto en el Día de la Bici (Remastered 2020)' }
  it('nadie lo tenía: la búsqueda armada y editable, y hasta 3 de un clic distintas de la de antes', () => {
    const f = formasDeBuscar({ ...t, estado: 'noEncontrado' })
    // con guion: el artista sigue aparte y, por ser la de palabras clave, va sin pedir el título entero (15/12: «0 de 93»)
    expect(f).toMatchObject({ armada: 'Indio Solari - tio Alberto Dia Bici', armadaRonda: 3 })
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
  it('cada pedido va con su ronda: la armada sin tocar, la suya; palabras sueltas, sin pedir el título entero; con guion a mano, como siempre', () => {
    const armada = { texto: 'Indio Solari - tio Alberto Dia Bici', ronda: 3 }
    expect(rondaDe(deLoEscrito('Indio Solari - tio Alberto Dia Bici'), armada)).toBe(3)
    expect(rondaDe(deLoEscrito('Luis Miguel Sera amas HOUSE REMIX'), armada)).toBe(RONDA_PALABRAS)
    expect(rondaDe(deLoEscrito('Indio Solari - El tío Alberto'), armada)).toBeUndefined()
    expect(rondaDe({ artist: 'Indio Solari', title: 'El tío Alberto en el Día de la Bici', ronda: 1 }, armada)).toBe(1)
    expect(aFondoDe(RONDA_PALABRAS)).not.toContain('--strict-title')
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

describe('la trama de puntos va solo en el costado izquierdo, y NAPIA no tiene uno (regla del autor, 14/12 y 27/12)', () => {
  const css = leer('napia.css')
  const reglas = css.replace(/\/\*[\s\S]*?\*\//g, '').split('}').map((r) => r.trim()).filter(Boolean)
  it('NAPIA no la pone en ningún lado', () => {
    expect(reglas.filter((r) => r.includes('var(--trama)'))).toEqual([]) // quién la usa: tests/trama-solo-costado.test.ts
  })
  it('todo fondo traslúcido se pinta sobre un color pleno (no deja ver los puntos)', () => {
    const malos = reglas.filter((r) => /background:[^;]*(rgba\(|--acento-suave|--elegido)/.test(r) && !/background:[^;]*var\(--superficie/.test(r))
    expect(malos).toEqual([])
  })
  it('lo traslúcido del diseño común está tapado en NAPIA, y lo apagado no se vuelve transparente', () => {
    for (const x of ['.casilla.on', '.btn.ghost.on', '.pill-accent', '.sello-mal', '.zona-soltar {']) expect(css).toContain(x)
    expect(css).toMatch(/\[data-app="napia"\] \.btn:disabled \{ opacity: 1;/)
    expect(css).toMatch(/\[data-app="napia"\] \.casilla\.off \{ opacity: 1; \}/)
  })
})

// Las cifras van de acuerdo con el número: «1 no se consiguió», «1 bajado»; y en el historial no se muestra «bajados 0»
// al lado de lo que no se consiguió (la clase entera: Bajando, el renglón de cada tanda y el resumen del historial).
import { T as TB } from '../apps/napia/ui/src/Bajada.textos'
describe('NAPIA: las cifras en singular y plural', () => {
  it('Bajando', () => {
    expect(TB.llegaron(1, '1', '3')).toBe('Llegó 1 de 3.')
    expect(TB.llegaron(3, '3', '12')).toBe('Llegaron 3 de 12.')
    expect(TB.paraBajar('1', 1)).toBe('1 tema para bajar.')
    expect(TB.bajarCon('12', 12)).toBe('Bajar 12 temas')
  })
})

import { cifrasLista } from '../apps/napia/ui/src/Entrada'
describe('NAPIA: el renglón de una lista terminada, sin ceros de relleno', () => {
  it('sin «0 bajados» si hay otra cosa que contar', () => {
    expect(cifrasLista({ bajados: 0, noEncontrados: 2 })).toBe('2 no se consiguieron')
    expect(cifrasLista({ bajados: 8, noEncontrados: 2 })).toBe('8 bajados, 2 no se consiguieron')
    expect(cifrasLista({ bajados: 1 })).toBe('1 bajado')
    expect(cifrasLista({ bajados: 0 })).toBe('0 bajados')
  })
})

describe('la cuenta de Soulseek ya no se carga abriendo la config de sockseek (E153)', () => {
  it('ni la pantalla ni el programa ofrecen «Abrir la configuración»; lo que la pedía ahora lleva a «Cuenta de Soulseek»', () => {
    const todo = [...alcanzables()].map(leer).join('\n')
    expect(todo).not.toContain('openConfig')
    expect(fs.readFileSync(path.join(UI, '../../electron/preload.ts'), 'utf8')).not.toContain('openConfig')
    expect(leer('Bajada.tsx')).toMatch(/kind === 'claveMal'\) && <> <button className="link" onClick=\{onCuenta\}>/)
  })
})
