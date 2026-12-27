// La ventana de Aplicar como se dibuja (AplicarAntes.tsx, AplicarRecibo.tsx), sin base ni archivos (ronda 2 de E208): el botón que cancela no
// queda donde recién estaba el que aplica, y los números de lo que no se pudo cierran entre sí.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarRecibo } from '@paila/core/aplicar-recibo'
import { ponerIdioma } from '@paila/shared/idioma'
import type { HistoryEntry, JobState, PendingChange } from '@paila/shared/types'
import { AplicarAntes, VISTA_CERRADA } from '../apps/paila/ui/src/AplicarAntes'
import { AplicarDurante, AplicarListo } from '../apps/paila/ui/src/AplicarRecibo'
import { comoDeshacer } from '../apps/paila/ui/src/History'

afterEach(() => ponerIdioma('es'))
const nada = () => {}
/** Los botones del pie, en orden: si va primero (a la izquierda) o empujado a la derecha. */
function pie(html: string) {
  const fila = html.slice(html.lastIndexOf('class="ap-botones"'))
  return { primero: /^class="ap-botones"><(\w+)/.exec(fila)![1], botones: [...fila.matchAll(/<button[^>]*class="([^"]*)"[^>]*>([^<]*)/g)].map((m) => ({ texto: m[2], derecha: /push-right/.test(m[1]) })) }
}

describe('F1: el segundo toque de un doble clic en «Aplicar» no cae en «Cancelar»', () => {
  it('«Aplicar» va a la izquierda y «Cancelar», a la derecha de su renglón', () => {
    const p: PendingChange = { id: 1, fileId: 1, rel: 'a.mp3', field: 'title', before: 'a', after: 'b' }
    const antes = pie(renderToStaticMarkup(<AplicarAntes pending={[p]} malos={[]} sinTildar={[]} propone={[]} vista={VISTA_CERRADA} onVista={nada} borrar={false} onBorrar={nada} respaldo={null} analyzing={false}
      onAplicar={nada} onReintentar={nada} onDescartar={nada} onTildar={nada} onCerrar={nada} deshacer={null} />))
    expect(antes.primero).toBe('button')
    expect(antes.botones[0]).toEqual({ texto: 'Aplicar 1 cambio', derecha: false })
    const durante = pie(renderToStaticMarkup(<AplicarDurante tipos={[]} job={{ running: true } as JobState} borrar onCancelar={nada} />))
    expect(durante.primero).toBe('span') // a la izquierda, qué pasa si cancelás
    expect(durante.botones).toEqual([{ texto: 'Cancelar', derecha: true }])
  })
  const r = armarRecibo([{ id: 1, fileId: 1, rel: 'a.mp3', field: 'title', resultado: 'aplicados' }], 1)
  const ultimo = { kind: 'aplicar', id: 1, at: '2026-12-26T12:00:00.000Z', summary: '1 cambio', canUndo: true, undone: false } as HistoryEntry
  const listo = (deshacer: Parameters<typeof AplicarListo>[0]['deshacer'], onCerrar = nada) => <AplicarListo r={r} abierto={null} onAbrir={nada} reintentables={() => []} onReintentar={nada} onCerrar={onCerrar} deshacer={deshacer} ocupado={false} />
  const sePuede = (hacer = nada) => ({ ultimo, como: comoDeshacer(ultimo)!, hacer })
  it('al terminar, un renglón: «Cerrar» siempre último, y «Deshacer» ya está, apagado, mientras no se sepa si se puede', () => {
    for (const [idioma, frase, cerrar, deshacer] of [['es', 'Queda anotado en el Historial.', 'Cerrar', 'Deshacer el cambio'], ['en', 'It&#x27;s recorded in History.', 'Close', 'Undo the change']] as const) {
      ponerIdioma(idioma)
      const filas = [listo('mirando'), listo(sePuede()), listo(null)].map((x) => { const h = renderToStaticMarkup(x); return h.slice(h.lastIndexOf('class="ap-botones"')) })
      expect(filas.map((h) => [...h.matchAll(/<(?:button|span)([^>]*)>([^<]*)/g)].map((m) => `${m[2]}${/ disabled/.test(m[1]) ? ' (apagado)' : ''}`)))
        .toEqual([[frase, `${deshacer} (apagado)`, cerrar], [frase, deshacer, cerrar], [frase, cerrar]])
    }
  })
  it('el segundo clic de un doble clic no llega a «Cerrar» ni a «Deshacer»; el primero, sí, y el teclado también', () => {
    type Nodo = ReactElement<{ children?: ReactNode; className?: string; onClick?: () => void; onSi?: () => void; onClickCapture?: (e: unknown) => void }>
    const hijos = (x: Nodo) => Children.toArray(x.props.children).filter((h) => isValidElement(h)) as Nodo[]
    /** Aprieta el botón como lo hace React: primero bajan los `onClickCapture`, y si ninguno lo frena, el botón. */
    const tocar = (x: Nodo, cual: (n: Nodo) => boolean, detail: number, arriba: Nodo[] = []): boolean => {
      if (cual(x)) {
        let frenado = false
        for (const a of [...arriba, x]) if (!frenado) a.props.onClickCapture?.({ detail, stopPropagation: () => { frenado = true } })
        if (!frenado) (x.props.onSi ?? x.props.onClick)!()
        return true
      }
      return hijos(x).some((h) => tocar(h, cual, detail, [...arriba, x]))
    }
    const hechos: string[] = [], arbol = AplicarListo(listo(sePuede(() => hechos.push('deshacer')), () => hechos.push('cerrar')).props) as Nodo
    const cerrar = (n: Nodo) => n.props.children === 'Cerrar', deshacer = (n: Nodo) => !!n.props.onSi
    for (const cual of [cerrar, deshacer]) for (const detail of [2, 3]) expect(tocar(arbol, cual, detail)).toBe(true)
    expect(hechos).toEqual([])
    for (const cual of [cerrar, deshacer]) for (const detail of [1, 0]) tocar(arbol, cual, detail) // 0: Enter o espacio
    expect(hechos).toEqual(['cerrar', 'cerrar', 'deshacer', 'deshacer'])
  })
})

describe('C6: los números de un renglón que no se pudo cierran', () => {
  const listo = (filas: number, temas: number, abierto = false) => {
    const r = armarRecibo(Array.from({ length: filas }, (_, i) => ({ id: i + 1, fileId: (i % temas) + 1, rel: `D/${String((i % temas) + 1).padStart(3, '0')}.mp3`, field: 'title', resultado: 'fallaron' as const, motivo: 'El archivo ya no está' })), 1)
    return renderToStaticMarkup(<AplicarListo r={r} abierto={abierto ? 'datos:0' : null} onAbrir={nada} reintentables={() => []} onReintentar={nada} onCerrar={nada} deshacer={null} ocupado={false} />)
      .replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
  }
  it('más cambios que temas: dice en cuántos temas, y lo que sigue cuenta temas', () => {
    expect(listo(20, 10)).toContain('20 no se pudieron: El archivo ya no está. En 10 temas: 001.mp3, 002.mp3, 003.mp3 y 7 más. Ver los 10')
  })
  it('más de los que viajan: el «y N más» cuenta todos, el botón dice que son los primeros, y al abrirlos dice cuántos quedan', () => {
    expect(listo(550, 550)).toContain('550 no se pudieron: El archivo ya no está. 001.mp3, 002.mp3, 003.mp3 y 547 más. Ver los primeros 200')
    const abierto = listo(550, 550, true)
    expect(abierto).toMatch(/199\.mp3, 200\.mp3 y 350 más\./)
    expect(abierto).not.toContain('201.mp3'); expect(abierto).not.toContain('Ver los')
  })
  it('pocos: los nombres y nada más; y en inglés', () => {
    expect(listo(2, 2)).toContain('2 no se pudieron: El archivo ya no está. 001.mp3, 002.mp3.')
    ponerIdioma('en')
    expect(listo(20, 10)).toContain("20 couldn't be done: El archivo ya no está. In 10 tracks: 001.mp3, 002.mp3, 003.mp3 and 7 more. See all 10")
  })
})

describe('C5: la letra blanca del botón rojo se lee', () => {
  const css = (f: string) => readFileSync(path.join(__dirname, '..', 'packages', 'diseno', f), 'utf8')
  const lum = (rgb: number[]) => { const [r, g, b] = rgb.map((x) => { const v = Math.min(255, x) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
  /** Los fondos que puede tener: el token que usa la regla, con todos los valores que le da algún tema. */
  function fondos(regla: RegExp) {
    const token = regla.exec(css('componentes.css'))![1]
    return [...css('tokens.css').matchAll(new RegExp(`${token}:\\s*#([0-9a-f]{6})`, 'gi'))].map((m) => [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)))
  }
  it.each([['quieto', /\.btn\.danger \{ background: var\((--[\w-]+)\)/, 1], ['con el mouse encima', /\.btn\.danger:hover[^{]*\{ background: var\((--[\w-]+)\); filter: brightness\(1\.12\)/, 1.12]] as [string, RegExp, number][])('%s: 4,5 a 1 o más, en todos los temas', (_n, regla, brillo) => {
    const f = fondos(regla)
    expect(f.length).toBeGreaterThan(0)
    for (const c of f) expect(1.05 / (lum(c.map((x) => x * brillo)) + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
})
