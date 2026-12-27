// NAPIA, la carpeta entera de un disco mientras baja (E177, 22/12), lo que toca a la pantalla: los avisos espaciados (antes salía
// uno por cada punto de avance de cada archivo, y con cada uno la pantalla releía el historial entero), el historial que se relee
// solo cuando cambió, el renglón de la carpeta («los 27 archivos están en la cola…», «archivo 5 de 27 · 38 % del disco»), la cifra
// «bajados sin revisar», la fila de cada tema y los «x de y» de avance, en castellano y en inglés.
// Los avisos de sockseek: tests/napia-disco-avance.test.ts; una bajada entera: napia-disco-bajada.test.ts; NAPIA: napia-disco-app.test.ts.
import { NO_SE_PUDO_BUSCAR } from '@paila/shared/napia-en-curso'
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { espaciar, type Reloj } from '@paila/core/sockseek/aviso-espaciado'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import { ponerIdioma } from '@paila/shared/idioma'
import type { FaseCarpeta, IntentoCarpeta, RunStatus, TandaEstado, TrackProgress } from '@paila/shared/napia'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { Indicador } from '../apps/napia/ui/src/BarraLateral'
import { ahoraFase, fraseFase } from '../apps/napia/ui/src/fase'
import { contar, enLaCarpeta } from '../apps/napia/ui/src/grupos'
import { estadoBajada, hayQueReleerHistorial, type EstadoBajada } from '../apps/napia/ui/src/secciones'
import Temas from '../apps/napia/ui/src/Temas'

afterEach(() => ponerIdioma('es'))

/** Un reloj a mano: el tiempo pasa solo cuando el test lo dice. */
function relojFalso() {
  let ahora = 1000, n = 0
  const citas = new Map<number, { f: () => void; cuando: number }>()
  const reloj: Reloj = { ahora: () => ahora, en: (f, ms) => { citas.set(++n, { f, cuando: ahora + ms }); return n }, cancelar: (t) => { citas.delete(t as number) } }
  const pasan = (ms: number) => {
    const hasta = ahora + ms
    for (;;) {
      const sig = [...citas].filter(([, c]) => c.cuando <= hasta).sort((a, b) => a[1].cuando - b[1].cuando)[0]
      if (!sig) break
      citas.delete(sig[0]); ahora = sig[1].cuando; sig[1].f()
    }
    ahora = hasta
  }
  return { reloj, pasan, pendientes: () => citas.size }
}

describe('los avisos de la tanda, espaciados', () => {
  it('muchos cambios seguidos dan pocos avisos, y el último estado siempre sale', () => {
    const r = relojFalso()
    let estado = 0
    const vistos: number[] = []
    const e = espaciar(() => vistos.push(estado), 400, r.reloj)
    // 1.000 cambios, uno cada 10 ms (10 segundos): como el porcentaje de la carpeta
    for (let i = 1; i <= 1000; i++) { estado = i; e.pedir(); r.pasan(10) }
    expect(vistos[0]).toBe(1) // el primero sale ya: la pantalla no espera para enterarse de que empezó
    expect(vistos.length).toBeGreaterThanOrEqual(24)
    expect(vistos.length).toBeLessThanOrEqual(26) // uno cada 400 ms, no 1.000
    r.pasan(400)
    expect(vistos.at(-1)).toBe(1000) // el último cambio llega aunque nadie pida más
    expect(e.pendiente).toBe(false)
    expect(r.pendientes()).toBe(0)
  })
  it('entre un aviso y el siguiente pasan por lo menos los milisegundos pedidos', () => {
    const r = relojFalso()
    const horas: number[] = []
    const e = espaciar(() => horas.push(r.reloj.ahora()), 400, r.reloj)
    for (let i = 0; i < 300; i++) { e.pedir(); r.pasan(7) }
    r.pasan(1000)
    expect(horas.slice(1).every((h, i) => h - horas[i] >= 400)).toBe(true)
  })
  it('«ya»: el final de la etapa sale en el momento y el que esperaba su plazo no sale después', () => {
    const r = relojFalso()
    let estado = 'a'
    const vistos: string[] = []
    const e = espaciar(() => vistos.push(estado), 400, r.reloj)
    e.pedir(); estado = 'b'; e.pedir()
    expect(vistos).toEqual(['a'])
    expect(e.pendiente).toBe(true)
    estado = 'fin'; e.ya()
    expect(vistos).toEqual(['a', 'fin'])
    r.pasan(5000)
    expect(vistos).toEqual(['a', 'fin'])
    // y un cambio suelto, con la calma ya pasada, sale enseguida
    estado = 'otro'; e.pedir()
    expect(vistos).toEqual(['a', 'fin', 'otro'])
  })
})

describe('el historial se relee solo cuando cambió', () => {
  it('con el mismo número no se relee; cuando NAPIA le suma algo, sí', () => {
    expect(hayQueReleerHistorial(undefined, 0)).toBe(true) // la primera vez
    expect(hayQueReleerHistorial(0, 0)).toBe(false)
    expect(hayQueReleerHistorial(3, 3)).toBe(false)
    expect(hayQueReleerHistorial(3, 4)).toBe(true)
    expect(hayQueReleerHistorial(3, undefined)).toBe(true) // sin el número, como antes
  })
  // el enchufe en ipc.ts y App.tsx se mira en el código (armar esas dos piezas enteras en un test es mucho más que lo que cuida);
  // que el número sube al sumar: napia-disco-app.test.ts
  it('NAPIA manda el número con la tanda y lo sube al sumar al historial; la pantalla lo mira antes de releer', () => {
    const ipc = fs.readFileSync('apps/napia/electron/ipc.ts', 'utf8')
    expect(ipc).toMatch(/frenada: tanda\.frenada, historial: vecesHistorial\(\), \.\.\.datos\(\) \}/)
    expect(ipc).toMatch(/registerDisco\(\{[^}]*onTanda: pushTanda, onTemas: \(\) => push\(\),/)
    expect(ipc).toMatch(/if \(e\) terminoLista\(historialFile\(\), enlace, e, carpeta\)/); expect(fs.readFileSync('apps/napia/electron/historial.ts', 'utf8')).toMatch(/try \{ sumarContando\(archivo, e\) \}/)
    expect(ipc).not.toMatch(/sumarAlHistorial/)
    const app = fs.readFileSync('apps/napia/ui/src/App.tsx', 'utf8')
    expect(app).toMatch(/if \(hayQueReleerHistorial\(historialVisto, t\.historial\)\) \{ historialVisto = t\.historial; cargarHistorial\(\) \}/)
    expect(app).not.toMatch(/setTanda\(t\); cargarHistorial\(\)/)
  })
})

describe('el renglón de la carpeta dice por dónde va', () => {
  const bajando = (x: Partial<FaseCarpeta & { tipo: 'bajando' }>): FaseCarpeta => ({ tipo: 'bajando', archivos: 1, porcentaje: 38, va: 5, de: 27, ...x })
  it('el archivo, de cuántos, y el porcentaje del disco entero', () => {
    expect(fraseFase(bajando({}))).toBe(' (archivo 5 de 27 · 38 % del disco · llegan de a uno)')
    expect(fraseFase(bajando({ archivos: 0 }))).toBe(' (archivo 5 de 27 · 38 % del disco · llegan de a uno)') // entre un archivo y el siguiente dice lo mismo
    expect(fraseFase(bajando({ archivos: 3 }))).toBe(' (archivo 5 de 27 · 38 % del disco · llegan de a 3)')
    expect(fraseFase(bajando({ va: 27, porcentaje: 100, archivos: 0 }))).toBe(' (ya bajaron los 27 archivos: falta revisarlos)')
    expect(fraseFase({ tipo: 'revisando', va: 3, de: 26 })).toBe(' (ya bajó: revisando el tema 3 de 26)')
  })
  it('sin saber cuántos archivos tiene la carpeta, no dice «del disco»; y una fase de una versión anterior se sigue leyendo', () => {
    expect(fraseFase(bajando({ de: null, va: 3, porcentaje: 45 }))).toBe(' (bajando el archivo 3 · 45 % de ese archivo)')
    expect(fraseFase({ tipo: 'bajando', archivos: 2, porcentaje: 60 })).toBe(' (bajando 2 archivos, 60 %)')
    expect(fraseFase({ tipo: 'enCola', cola: null })).toBe(' (la encontró: conectando con quien la tiene)')
    expect(fraseFase(null)).toBe('')
  })
  it('pidió todos los archivos y ninguno empezó a llegar: están en la cola de quien la comparte (no parece frenado)', () => {
    expect(fraseFase({ tipo: 'enCola', cola: null, archivos: 27 })).toBe(' (la encontró: los 27 archivos están en la cola de quien la comparte; todavía no llegó ninguno)')
    expect(fraseFase({ tipo: 'enCola', cola: 12, archivos: 27 })).toBe(' (la encontró: los 27 archivos están en la cola de quien la comparte, con 12 antes; todavía no llegó ninguno)')
    expect(fraseFase({ tipo: 'enCola', cola: null, archivos: 1 })).toBe(' (la encontró: el archivo está en la cola de quien la comparte; todavía no empezó a llegar)')
  })
  it('si se cortó con una persona y sigue con otra, lo dice (el avance vuelve a empezar)', () => {
    expect(fraseFase(bajando({ va: 1, porcentaje: 0, otra: 'persona' }))).toBe(' (se cortó y sigue con otra persona, desde el principio · archivo 1 de 27 · 0 % del disco · llegan de a uno)')
    expect(fraseFase({ tipo: 'enCola', cola: null, archivos: 27, otra: 'persona' })).toBe(' (se cortó y sigue con otra persona, desde el principio · la encontró: los 27 archivos están en la cola de quien la comparte; todavía no llegó ninguno)')
    // otra carpeta de la misma persona (o no se sabe de quién): no se afirma quién
    expect(fraseFase(bajando({ va: 1, porcentaje: 0, otra: 'carpeta' }))).toBe(' (se cortó y sigue con otra carpeta, desde el principio · archivo 1 de 27 · 0 % del disco · llegan de a uno)')
  })
  it('al lado de «Parar» dice lo que pasa en cada etapa (antes, siempre «Revisando los archivos…»)', () => {
    const etapas: FaseCarpeta[] = [{ tipo: 'buscando', artista: 'X', otroNombre: false }, { tipo: 'turno' }, { tipo: 'enCola', cola: null, archivos: 27 }, bajando({}), bajando({ va: 27, porcentaje: 100, archivos: 0 }), { tipo: 'revisando', va: 3, de: 26 }]
    expect(etapas.map(ahoraFase)).toEqual(['Buscando la carpeta entera…', 'Esperando turno de Soulseek para buscar…', 'En la cola de quien la comparte…', 'Bajando la carpeta entera…', 'Revisando lo que bajó…', 'Revisando lo que bajó…'])
    // un disco de una lista común (no se sabe el total): mientras llega un archivo sigue bajando, aunque ese archivo vaya por el 100 %
    expect(ahoraFase(bajando({ de: null, porcentaje: 100 }))).toBe('Bajando la carpeta entera…')
    ponerIdioma('en')
    expect(etapas.map(ahoraFase)).toEqual(['Searching for the whole folder…', 'Waiting for a turn on Soulseek to search…', 'In the queue of whoever shares it…', 'Downloading the whole folder…', 'Checking what was downloaded…', 'Checking what was downloaded…'])
    // Bajada.tsx lo usa solo mientras la carpeta tiene una fase; una lista común sigue con su cartel de siempre
    expect(fs.readFileSync('apps/napia/ui/src/Bajada.tsx', 'utf8')).toMatch(/<b>\{itemVivo\?\.carpeta\?\.fase \? ahoraFase\(itemVivo\.carpeta\.fase\) : T\.esnifando\}<\/b>/)
  })
  it('en inglés', () => {
    ponerIdioma('en')
    expect(fraseFase(bajando({}))).toBe(' (file 5 of 27 · 38% of the album · they arrive one at a time)')
    expect(fraseFase(bajando({ archivos: 2 }))).toBe(' (file 5 of 27 · 38% of the album · they arrive 2 at a time)')
    expect(fraseFase(bajando({ va: 27, porcentaje: 100 }))).toBe(' (all 27 files are downloaded: they still have to be checked)')
    expect(fraseFase(bajando({ de: null, va: 3, porcentaje: 45 }))).toBe(' (downloading file 3 · 45% of that file)')
    expect(fraseFase({ tipo: 'revisando', va: 3, de: 26 })).toBe(' (downloaded: checking track 3 of 26)')
    expect(fraseFase({ tipo: 'enCola', cola: 12, archivos: 27 })).toBe(' (found it: the 27 files are in the queue of whoever shares it, with 12 ahead; none has arrived yet)')
    expect(fraseFase({ tipo: 'enCola', cola: null, archivos: 1, otra: 'persona' })).toBe(" (it was cut off and continues with someone else, from the start · found it: the file is in the queue of whoever shares it; it hasn't started arriving yet)")
    expect(fraseFase({ tipo: 'enCola', cola: null, archivos: 1, otra: 'carpeta' })).toMatch(/^ \(it was cut off and continues with another folder, from the start · found it/)
  })
})

describe('Bajando, con la carpeta a medio bajar', () => {
  const temas = Array.from({ length: 6 }, (_, i) => ({ artist: 'Los Redondos', title: `Tema ${i + 1}` }))
  const archivo = (x: Partial<TrackProgress>): TrackProgress => ({ artist: 'Los Redondos', title: 'x', state: 'bajado', percent: 100, detail: null, path: null, format: 'flac', fuente: 'ana', ...x })
  const vivos: TemaVivo[] = [
    { clave: 'los redondos|tema 1', estado: 'faltaRevisar', archivo: archivo({}) }, { clave: 'los redondos|tema 2', estado: 'faltaRevisar', archivo: archivo({}) },
    { clave: 'los redondos|tema 3', estado: 'bajando', archivo: archivo({ state: 'bajando', percent: 40, bytes: 400, total: 1000 }) },
  ]
  const st = (v: TemaVivo[], llegaron: string[] = []): RunStatus => enCarpeta({ id: 't', nombre: 'Los Redondos - Oktubre', folder: 'X:/o', log: [], temas, vivos: v, llegaron })
  const pantalla = (s: RunStatus, carpeta: IntentoCarpeta) => renderToStaticMarkup(<Temas status={s} running esDisco carpeta={carpeta} accionDe={() => null} onReintentar={() => {}} />)
  const cifras = (html: string) => [...html.matchAll(/<button type="button" class="cifra [^>]*><b class="num">(\d+)<\/b><span>([^<]*)/g)].map((m) => `${m[1]} ${m[2]}`)

  it('las cifras se mueven: una en curso, dos bajadas sin revisar y ninguna «llegó» todavía', () => {
    const html = pantalla(st(vivos), { llegaron: 0, truchos: 0, de: 6, fase: { tipo: 'bajando', archivos: 1, porcentaje: 40, va: 3, de: 6 } })
    expect(cifras(html)).toEqual(['6 todos', '1 en curso', '3 por bajar', '2 bajados sin revisar', '0 llegaron', '0 no se consiguieron'])
    expect(html).toContain('cifras cifras-seis')
    expect(html).toContain('archivo 3 de 6 · 40 % del disco · llegan de a uno')
    expect(html).toContain('cuando termina de bajar, se revisa cada tema y pasa a la lista')
    expect(html).not.toContain('0 de 6 llegaron') // de esta carpeta todavía no llegó ninguno: no se dice un «0 llegaron» que parece clavado
    // la fila del que ya bajó no dice «Llegó»
    expect(html.match(/Bajado, falta revisar/g)).toHaveLength(2)
    expect(html).not.toMatch(/fila-estado[^>]*>(?:(?!fila-estado).)*Tema 1(?:(?!fila-estado).)*>Llegó</)
    expect(contar(st(vivos).tracks)).toEqual({ curso: 1, espera: 3, revisar: 2, listo: 0, escuchar: 0, falta: 0 })
  })
  it('revisando: lo que pasa la revisión recién ahí cuenta en «llegaron»', () => {
    const html = pantalla(st([{ clave: 'los redondos|tema 3', estado: 'faltaRevisar' }, { clave: 'los redondos|tema 2', estado: 'trucho' }], ['los redondos|tema 1']), { llegaron: 1, truchos: 1, de: 6, fase: { tipo: 'revisando', va: 3, de: 3 } })
    expect(cifras(html)).toEqual(['6 todos', '0 en curso', '4 por bajar', '1 bajado sin revisar', '1 llegó', '0 no se consiguieron'])
    expect(html).toContain('ya bajó: revisando el tema 3 de 3')
    expect(html).toContain('1 de 6 llegaron')
    expect(html).toContain('La copia que vino con la carpeta era trucha')
  })
  it('antes de que empiece a llegar y con una lista común, las cinco cifras de siempre', () => {
    const html = pantalla(st([]), { llegaron: 0, truchos: 0, de: 6, fase: { tipo: 'enCola', cola: 12 } })
    expect(cifras(html)).toHaveLength(5)
    expect(html).not.toContain('cifras-seis')
    expect(html).toContain('0 de 6 llegaron')
    // con los archivos ya pedidos y en la cola del otro, la frase lo dice y no se repite «0 de 6 llegaron»
    const enCola = pantalla(st([]), { llegaron: 0, truchos: 0, de: 6, fase: { tipo: 'enCola', cola: null, archivos: 6 } })
    expect(enCola).toContain('los 6 archivos están en la cola de quien la comparte; todavía no llegó ninguno')
    expect(enCola).not.toContain('0 de 6 llegaron')
  })
  it('en inglés', () => {
    ponerIdioma('en')
    const html = pantalla(st(vivos), { llegaron: 0, truchos: 0, de: 6, fase: { tipo: 'bajando', archivos: 1, porcentaje: 40, va: 3, de: 6 } })
    expect(cifras(html)[3]).toBe('2 downloaded, not checked')
    expect(html).toContain('file 3 of 6 · 40% of the album')
    expect(html).toContain('when it finishes downloading, each track is checked and moved to the list')
    expect(html).toContain('Downloaded, not checked')
    expect(st([{ clave: 'los redondos|tema 2', estado: 'trucho' }]).tracks[1].detail).toMatch(/bogus/)
  })
  it('lo bajado sin revisar no ofrece «Ver en PAILA» (todavía no está en la carpeta de la lista)', () => {
    expect(fs.readFileSync('apps/napia/ui/src/Bajada.tsx', 'utf8')).toMatch(/: enLaCarpeta\(t\) && status\?\.folder \?/)
    const t = { artist: 'A', title: 'B', state: 'bajado' as const, percent: 100, detail: null, path: null, format: null }
    // tampoco lo que bajó y todavía no se pudo pasar a la carpeta (E211)
    expect([enLaCarpeta(t), enLaCarpeta({ ...t, faltaRevisar: true }), enLaCarpeta({ ...t, sinPasar: true }), enLaCarpeta({ ...t, state: 'fallo' })]).toEqual([true, false, false, false])
  })
})

describe('lo bajado sin revisar no se cuenta como llegado en ningún lado', () => {
  const fila = (x: Partial<TrackProgress>): TrackProgress => ({ artist: 'A', title: 'T', state: 'espera', percent: null, detail: null, path: null, format: null, ...x })
  it('en las filas: el que llega con su barra, el bajado con la marca, el trucho de la carpeta vuelve a esperar y lo dice', () => {
    const temas = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((title) => ({ artist: 'A', title }))
    const s = enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas, llegaron: ['a|uno'], vivos: [
      { clave: 'a|dos', estado: 'faltaRevisar', archivo: fila({ state: 'bajado', percent: 100, format: 'flac', fuente: 'ana', total: 9 }) },
      { clave: 'a|tres', estado: 'bajando', archivo: fila({ state: 'bajando', percent: 42, bytes: 420, total: 1000, format: 'flac', fuente: 'ana' }) },
      { clave: 'a|cuatro', estado: 'trucho' },
    ] })
    expect(s.tracks.map((t) => [t.title, t.state, !!t.faltaRevisar, t.percent])).toEqual([['Uno', 'bajado', false, null], ['Dos', 'bajado', true, 100], ['Tres', 'bajando', false, 42], ['Cuatro', 'espera', false, null], ['Cinco', 'espera', false, null]])
    expect(s.tracks[2]).toMatchObject({ bytes: 420, total: 1000, fuente: 'ana', format: 'flac' })
    expect(s.tracks[3].detail).toMatch(/trucha/)
    expect(contar(s.tracks)).toEqual({ curso: 1, espera: 2, revisar: 1, listo: 1, escuchar: 0, falta: 0 })
  })
  it('para PAILA (el enlace): no es «llegó» ni suma a los bajados', async () => {
    const { armarEnlace, ultimoDe } = await import('@paila/core/sockseek/enlace-armar')
    const s = enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas: [{ artist: 'A', title: 'Uno' }, { artist: 'A', title: 'Dos' }], llegaron: ['a|uno'], vivos: [{ clave: 'a|dos', estado: 'faltaRevisar' }] })
    expect(s.tracks.map(ultimoDe)).toEqual([{ artist: 'A', title: 'Uno', estado: 'llego' }, null])
    expect(armarEnlace(s, { carpeta: null, fin: null, enEspera: 0, falta: null, hora: 1 })).toMatchObject({ bajados: 1, hechos: 1, total: 2 })
  })
  it('en los «x de y» de avance: la barra lateral dice «Bajando 1 de 5» y, aparte, cuántos bajaron y falta revisar', () => {
    const temas = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco'].map((title) => ({ artist: 'A', title }))
    const s = enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas, llegaron: ['a|uno'], vivos: [{ clave: 'a|dos', estado: 'faltaRevisar' }, { clave: 'a|tres', estado: 'faltaRevisar' }, { clave: 'a|cuatro', estado: 'bajando' }] })
    // en las cuentas de la corrida, lo bajado sin revisar va con lo que está en curso: de ahí salen la barra de Bajando y la de la tanda
    expect(s.counts).toMatchObject({ bajado: 1, bajando: 3, espera: 1 })
    const e = estadoBajada({ items: [] } as unknown as TandaEstado, s)!
    expect(e).toMatchObject({ tipo: 'bajando', hechos: 1, total: 5, sinRevisar: 2 })
    const html = renderToStaticMarkup(<Indicador e={e} onIr={() => {}} />)
    expect(html).toContain('Bajando 1 de 5')
    expect(html).toContain('2 bajados sin revisar')
    // sin nada por revisar (una lista común), el indicador de siempre
    expect(renderToStaticMarkup(<Indicador e={{ ...e, sinRevisar: 0 } as EstadoBajada} onIr={() => {}} />)).not.toContain('sin revisar')
    ponerIdioma('en')
    expect(renderToStaticMarkup(<Indicador e={e} onIr={() => {}} />)).toContain('2 downloaded, not checked')
  })
  it('dice que «lo demás va tema por tema» solo si en la lista queda alguno sin terminar', () => {
    type E = TrackProgress['state'] | 'sacado' | 'trucho' | 'sinConexion'
    const dice = (llegaron: number, de: number, estados: E[]) => {
      const tracks = estados.map((x, i) => ({ artist: 'A', title: `T${i}`, state: x === 'sacado' ? 'espera' : x === 'trucho' ? 'bajado' : x === 'sinConexion' ? 'fallo' : x, percent: null, detail: null, path: null, format: null, ...(x === 'sacado' ? { sacado: true } : {}), ...(x === 'trucho' ? { calidad: { estado: 'trucho' } } : {}), ...(x === 'sinConexion' ? { motivo: NO_SE_PUDO_BUSCAR } : {}) }) as unknown as TrackProgress)
      const status = { ...enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas: [] }), tracks }
      return /La carpeta entera trajo [^<]*|The whole folder brought [^<]*/.exec(renderToStaticMarkup(<Temas status={status} running esDisco carpeta={{ llegaron, truchos: 0, de }} accionDe={() => null} onReintentar={() => {}} />))?.[0]
    }
    const de = (k: number, x: E): E[] => Array.from({ length: k }, () => x)
    const SOLO = (l: number, d: number) => `La carpeta entera trajo ${l} de ${d}.`, SIGUE = (l: number, d: number) => `La carpeta entera trajo ${l} de ${d}; lo demás va tema por tema.`
    expect(dice(6, 6, de(6, 'bajado'))).toBe(SOLO(6, 6))
    expect(dice(4, 6, [...de(4, 'bajado'), 'buscando', 'espera'])).toBe(SIGUE(4, 6))
    // un disco de 12 del que ya tenías 8: la lista son 4; la carpeta trajo 10 (2 de esos 4) y quedan 2
    expect(dice(10, 12, [...de(2, 'yaEstaba'), ...de(2, 'espera')])).toBe(SIGUE(10, 12))
    // cortada y retomada, con lo que llegó ya en tu Música: la lista son solo los 2 que faltan
    expect(dice(10, 12, de(2, 'espera'))).toBe(SIGUE(10, 12))
    expect(dice(10, 12, de(2, 'cancelado'))).toBe(SIGUE(10, 12)) // cortada: siguen la próxima vez
    expect(dice(6, 6, [...de(6, 'bajado'), ...de(24, 'espera')])).toBe(SIGUE(6, 6)) // una lista común, con temas sueltos
    expect(dice(5, 6, [...de(5, 'bajado'), 'trucho'])).toBe(SIGUE(5, 6)) // se vuelve a buscar al final
    expect(dice(5, 6, [...de(5, 'bajado'), 'sacado'])).toBe(SOLO(5, 6)) // el que faltaba lo sacaste con la X
    expect(dice(5, 6, [...de(5, 'bajado'), 'noEncontrado'])).toBe(SOLO(5, 6)) // ya se buscó y no apareció
    expect(dice(5, 6, [...de(5, 'bajado'), 'fallo'])).toBe(SOLO(5, 6))
    // se cortó la conexión mientras se buscaba: se busca de nuevo, así que la frase no se va y vuelve
    expect(dice(5, 6, [...de(5, 'bajado'), 'sinConexion'])).toBe(SIGUE(5, 6))
    expect(dice(4, 6, [])).toBe(SIGUE(4, 6)) // la lista todavía no se armó
    expect(dice(6, 6, [])).toBe(SOLO(6, 6))
    ponerIdioma('en')
    expect(dice(6, 6, de(6, 'bajado'))).toBe('The whole folder brought 6 of 6.')
    expect(dice(10, 12, de(2, 'espera'))).toBe('The whole folder brought 10 of 12; the rest goes track by track.')
  })
  it('el tema que bajó con la carpeta y no se reconoció entre los archivos: la fila lo dice, y el resumen de la carpeta también', () => {
    const temas = [{ artist: 'A', title: 'Uno' }, { artist: 'A', title: 'Dos' }]
    const st = () => enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas, llegaron: ['a|uno'], vivos: [{ clave: 'a|dos', estado: 'sinTema' }] })
    expect(st().tracks[1]).toMatchObject({ state: 'espera', detail: 'Bajó con la carpeta, pero no se pudo reconocer cuál de los archivos era este tema: se busca suelto después.' })
    const resumen = (k: number) => renderToStaticMarkup(<Temas status={st()} running esDisco carpeta={{ llegaron: 1, truchos: 0, de: 2, sinReconocer: k }} accionDe={() => null} onReintentar={() => {}} />)
    expect(resumen(1)).toContain('Un tema bajó con la carpeta pero no se pudo reconocer cuál de los archivos era: se busca suelto.')
    expect(resumen(3)).toContain('3 temas bajaron con la carpeta pero no se pudo reconocer cuáles de los archivos eran: se buscan sueltos.')
    expect(resumen(0)).not.toMatch(/se buscan? sueltos?\./)
    ponerIdioma('en')
    expect(st().tracks[1].detail).toBe('It was downloaded with the folder, but none of the files could be recognised as this track: it is searched for on its own afterwards.')
    expect(resumen(1)).toContain('One track was downloaded with the folder but its file could not be recognised: it is searched for on its own.')
  })
})
