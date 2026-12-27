// NAPIA, Bajando se ve en cuanto arranca (el autor, 15/12, con la 1.1.6: «sigue colgándose de que aparezca la parte de descargando
// con botón de parar y demás: das arranque y hasta que no cerrás completamente NAPIA y volvés a abrir no se arma»). La causa: mientras
// NAPIA probaba la carpeta entera de un disco (disco.ts), la lista no contaba como en marcha; la pantalla seguía con la lista anterior
// y su «Volver a bajar». Ahora esa etapa es «en marcha» (corriendo.ts, enCarpeta), con «Parar» y sus temas, y «Saltear esta lista»
// la manda al final de la tanda (tanda.ts, alFinal). Y al terminar, una cifra elegida que quedó en 0 vuelve a «todos» (Temas.tsx).
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { cero, enCarpeta, enMarcha, problemaVivo } from '../apps/napia/electron/corriendo'
import { Tanda } from '@paila/core/sockseek/tanda'

const lista = (name: string) => ({ name, source: 'Prueba', skipped: [], tracks: [{ artist: 'Los Redondos', title: 'Ji ji ji', album: 'Oktubre', duration: null }] })

describe('la carpeta entera de un disco ya es «en marcha»', () => {
  it('Bajando la muestra corriendo, con su nombre, su carpeta y sus temas (los que llegaron con la carpeta, como bajados)', () => {
    const s = enCarpeta({ id: 't1', nombre: 'Los Redondos - Oktubre', folder: 'X:/NAPIA/Oktubre', log: ['[cli] buscando'],
      temas: [{ artist: 'Los Redondos', title: 'Fuegos de octubre' }, { artist: 'Los Redondos', title: 'Ji ji ji' }], llegaron: ['los redondos|ji ji ji'] })
    expect(s).toMatchObject({ running: true, finished: null, tandaId: 't1', listName: 'Los Redondos - Oktubre', folder: 'X:/NAPIA/Oktubre', problem: null, sacar: false })
    expect(s.tracks.map((t) => t.state)).toEqual(['espera', 'bajado'])
    expect(s.counts).toEqual({ ...cero(), espera: 1, bajado: 1 })
    expect(s.log).toEqual(['[cli] buscando'])
  })
  it('la lista anterior terminada no cuenta como en marcha (por eso hacía falta la carpeta aparte)', () => {
    expect(enMarcha({ id: 'vieja', finished: { at: 'x' } })).toBe(false)
  })
  it('el estado de NAPIA mira primero la carpeta entera, y empezar o seguir no arrancan otra mientras corre', () => {
    const ipc = fs.readFileSync('apps/napia/electron/ipc.ts', 'utf8')
    expect(ipc).toMatch(/const status = \(\): RunStatus => disco\.vivo\(\) \?\? statusLista\(\)/)
    expect(ipc).toMatch(/crearSeguir\(\{[^\n]*ocupada: \(\) => enMarcha\(current\) \|\| !!disco\.vivo\(\)/)
    expect(fs.readFileSync('apps/napia/electron/arranque.ts', 'utf8')).toMatch(/const seguir = \(\) => \{\n\s+if \(d\.ocupada\(\)\) return/)
    expect(ipc).toMatch(/'napia:start'[^]*?if \(enMarcha\(current\) \|\| disco\.vivo\(\)\) return status\(\)/)
    // cada paso de la carpeta avisa a la pantalla (no solo a la tanda); la tanda, espaciada (tests/napia-disco-pantalla.test.tsx)
    expect(ipc).toMatch(/onTanda: pushTanda, onTemas: \(\) => push\(\)/)
  })
})

describe('«Saltear esta lista» mientras se prueba la carpeta entera', () => {
  it('la lista no se pierde: espera al final de la tanda y sigue la próxima', () => {
    const t = new Tanda()
    const a = t.sumar(lista('A')), b = t.sumar(lista('B')), c = t.sumar(lista('C'))
    t.alFinal(a.id)
    expect(t.items.map((i) => i.list.name)).toEqual(['B', 'C', 'A'])
    expect(t.siguiente()?.id).toBe(b.id)
    // una que no espera (bajando) no se mueve
    t.empezar(b.id, 'x'); t.alFinal(b.id)
    expect(t.items.map((i) => i.list.name)).toEqual(['B', 'C', 'A'])
    expect(c.estado).toBe('espera')
  })
})

describe('el problema de la lista, con nombre', () => {
  const textos = { routerTrabado: () => 'router', noConecta: () => 'nadie' }
  it('lo que dijo sockseek primero; si no, el router trabado; si no, «no se conecta con nadie»', () => {
    expect(problemaVivo({ kind: 'login', text: 'clave' }, true, true, textos)).toEqual({ kind: 'login', text: 'clave' })
    expect(problemaVivo(null, true, true, textos)).toEqual({ kind: 'routerTrabado', text: 'router' })
    expect(problemaVivo(null, true, false, textos)).toEqual({ kind: 'noConecta', text: 'nadie' })
    expect(problemaVivo(undefined, false, false, textos)).toBeNull()
  })
})

describe('Temas: una cifra en 0 al terminar no deja «Nada para mostrar»', () => {
  it('terminada la lista, la cifra elegida que quedó en 0 vuelve a «todos»; tocar una cifra en 0 muestra todos', () => {
    const src = fs.readFileSync('apps/napia/ui/src/Temas.tsx', 'utf8')
    expect(src).toMatch(/const vacia = elegido !== 'todos' && c\[elegido\] === 0 && !running/)
    expect(src).toMatch(/onClick=\{\(\) => setFiltro\(filtro === k \|\| !valor \? 'todos' : k\)\}/)
  })
})

// «se recortan recuadros» (el autor, 15/12): los nombres que hay que leer enteros van en dos renglones (.dos-renglones de componentes.css),
// no en uno con «…»; lo mide de verdad scripts/napia-recortes.ts en cuatro tamaños de ventana.
describe('los nombres no se cortan con «…» en un renglón', () => {
  const leer = (f: string) => fs.readFileSync(f, 'utf8')
  it('.dos-renglones existe y deja más renglones donde el lugar es angosto', () => {
    // en la hoja que cargan las dos: en base.css solo la veía NAPIA, y en PAILA un nombre de tres renglones tapaba la fila de abajo (27/12)
    expect(leer('packages/diseno/componentes.css')).toMatch(/\.dos-renglones \{[^}]*-webkit-line-clamp: var\(--renglones, 2\)/)
    expect(leer('packages/diseno/componentes.css')).toMatch(/\.bv-cosa \{ --renglones: 3;/)
    expect(leer('apps/napia/ui/src/napia.css')).toMatch(/\.napia-indicador \{ all: unset; --renglones: 3;/)
  })
  it.each([
    ['packages/diseno/src/BuscarVista.tsx', /<b className="dos-renglones">\{nombre\}<\/b>/],
    ['packages/diseno/src/BuscarPiezas.tsx', /<b className="dos-renglones">\{t\.title\}<\/b>/],
    ['packages/diseno/src/BuscarDiscos.tsx', /<b className="dos-renglones">\{d\.titulo\}<\/b>/],
    ['apps/napia/ui/src/Entrada.tsx', /<b className="dos-renglones"[^>]*>\{it\.list\.name\}<\/b>/],
    ['apps/napia/ui/src/HistorialTanda.tsx', /<b className="hist-nombre dos-renglones"/],
    ['apps/napia/ui/src/BarraLateral.tsx', /className="muted small dos-renglones">«\{e\.lista\}»/],
  ])('%s', (f, re) => { expect(leer(f)).toMatch(re) })
  it('el permiso de Windows, arriba, es un renglón y el porqué se despliega', () => {
    const src = leer('apps/napia/ui/src/Firewall.tsx')
    expect(src).toMatch(/className="firewall firewall-arriba"/)
    expect(src).toMatch(/\{abierto && <>\{porQue\}\{queHace\}<\/>\}/)
  })
  it('terminada la tanda, el festejo es el resumen: no queda abajo el detalle de la última lista; «Buscar de otra forma» una sola vez', () => {
    const src = leer('apps/napia/ui/src/Bajada.tsx')
    expect(src).toMatch(/\{shown && c && !tandaTermino && \(/)
    expect(src).not.toMatch(/otraBusqueda\b/)
  })
})
