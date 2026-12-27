// «1 para que escuches»: lo que NAPIA deja en la Bandeja porque puede ser otra mezcla que la tuya (core/sockseek/para-escuchar.ts), dicho
// igual en Bajando, en el Historial de NAPIA y en la banda de PAILA, en castellano y en inglés. Nunca como llegado, reemplazado ni falta.
import os from 'node:os'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { ReactElement } from 'react'
import { ponerIdioma } from '@paila/shared/idioma'
import type { EntradaHistorial, RunStatus, TandaEstado, TrackProgress } from '@paila/shared/napia'
import { cuentaCalidad } from '@paila/core/sockseek/control-partes'
import { resumir } from '@paila/core/sockseek/tanda'
import { noConseguidosDe } from '@paila/shared/napia-en-curso'
import { cifrasLista } from '../apps/napia/ui/src/Entrada'
import { estadoBajada } from '../apps/napia/ui/src/secciones'
import { Indicador } from '../apps/napia/ui/src/BarraLateral'
import { FILTRO, contar, sinTerminar } from '../apps/napia/ui/src/grupos'
import { ResumenCalidad } from '../apps/napia/ui/src/Calidad'
import { HistorialTanda } from '../apps/napia/ui/src/HistorialTanda'
import Temas from '../apps/napia/ui/src/Temas'
import NapiaBanda from '../apps/paila/ui/src/NapiaBanda'

vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' }, BrowserWindow: { getAllWindows: () => [] }, Notification: { isSupported: () => false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: () => {} }))
vi.mock('../apps/paila/electron/abrirnapia', () => ({ abrirNapia: () => {} }))
afterEach(() => ponerIdioma('es'))

const uno: TrackProgress = { artist: 'A', title: 'Uno', state: 'bajado', percent: 100, detail: null, path: '/n/A - Uno.flac', format: 'flac',
  calidad: { estado: 'paraEscuchar', nota: 'A', es: 'Puede ser otra mezcla', motivo: 'otraMezcla', mezcla: 'mono-estereo', descartadas: 0, intentos: 1 } }
const texto = (e: ReactElement) => renderToStaticMarkup(e).replace(/<[^>]+>/g, ' ').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
const nada = () => {}
const entrada = (o: Partial<EntradaHistorial> = {}): EntradaHistorial => ({ id: 'x', tandaId: 't', lista: 'Mejorar', reintento: false, inicio: '2026-12-26T10:00:00Z', fin: '2026-12-26T10:05:00Z', carpeta: '/n', total: 1, bajados: 0, yaEstaban: 0, yaEnPaila: 0,
  noEncontrados: 0, noSePudieron: 0, sinTerminar: 0, cortada: false, problema: null, faltan: [], llegaron: [], paraEscuchar: [{ artist: 'A', title: 'Uno', path: '/n/A - Uno.flac', detalle: 'Puede ser otra mezcla' }], ...o })
const historial = (e: EntradaHistorial) => texto(<HistorialTanda e={e} abierta filtro="todo" busca="" seguir={false} pendientes={[]} deAntes={[]} onCambio={nada} onVerEnPaila={nada} onReintentar={nada} onSeguir={nada} onVerRastro={nada} />)

describe('«1 para que escuches»', () => {
  it('en Bajando: un grupo propio, que ya terminó y no es llegado ni falta', () => {
    expect(contar([uno])).toMatchObject({ escuchar: 1, listo: 0, falta: 0, curso: 0 })
    expect([sinTerminar(uno), FILTRO.faltan(uno), FILTRO.listos(uno)]).toEqual([false, false, false])
    const st = { tracks: [uno], preparando: false } as unknown as RunStatus
    const pantalla = () => texto(<Temas status={st} running={false} accionDe={() => null} onReintentar={nada} />)
    expect(pantalla()).toContain('1 para que escuches')
    expect(pantalla()).toContain('Puede ser otra mezcla: el tuyo mide mono y el nuevo, estéreo. Está en la Bandeja de PAILA para que decidas')
    ponerIdioma('en')
    expect(pantalla()).toContain('1 for you to listen to')
    expect(pantalla()).toContain("It's in PAILA's Inbox for you to decide")
  })
  it('en el renglón de la lista y en la barra del costado: nunca «0 bajados» a secas', () => {
    const resumen = resumir([uno]), item = { id: 'i', estado: 'lista', resumen, list: { name: 'Mejorar', source: 'x', tracks: [], skipped: [] } }
    expect(cifrasLista(resumen)).toBe('1 para que escuches')
    expect(cifrasLista({ ...resumen, bajados: 2 })).toBe('2 bajados, 1 para que escuches')
    const e = estadoBajada({ items: [item] } as unknown as TandaEstado, null)
    expect(e).toMatchObject({ tipo: 'termino', bajados: 0, paraEscuchar: 1 })
    expect(texto(<Indicador e={e!} onIr={nada} />)).toContain('1 para que escuches')
    ponerIdioma('en')
    expect(cifrasLista(resumen)).toBe('1 for you to listen to')
  })
  it('en el resumen de la calidad, sin decir que no servía', () => {
    const r = texto(<ResumenCalidad cuenta={cuentaCalidad([uno])} />)
    expect(r).toContain('1 para que escuches')
    expect(r).not.toMatch(/no servía|trucha/)
  })
  it('en el Historial, con su tema; y una entrada de antes sigue igual', () => {
    expect(historial(entrada())).toMatch(/1 para que escuches.*Pasar a tu música.*1 para que escuches.*Uno/)
    expect(historial(entrada())).not.toMatch(/0 bajados|no se consigui/)
    expect(historial(entrada({ bajados: 3, noEncontrados: 2 }))).toMatch(/3 bajados · 1 para que escuches · 2 no se consiguieron/)
    expect(historial(entrada({ paraEscuchar: undefined }))).not.toContain('escuches')
    ponerIdioma('en')
    expect(historial(entrada())).toContain('1 for you to listen to')
  })
  it('«No conseguidos» es la misma cuenta en Bajando, el Historial, la barra, el renglón y PAILA', async () => {
    const mal = (title: string, estado: string): TrackProgress => ({ ...uno, title, calidad: { ...uno.calidad!, estado: estado as never, mezcla: undefined, motivo: 'sinPerdidaFalso' } })
    const temas = [{ ...uno, title: 'Nadie', state: 'noEncontrado', calidad: undefined } as TrackProgress, mal('Trucha', 'soloFalsa'), mal('Peor', 'sinMejor')], r = resumir(temas)
    const barra = estadoBajada({ items: [{ id: 'i', estado: 'lista', resumen: r, list: { name: 'Mejorar', source: 'x', tracks: [], skipped: [] } }] } as unknown as TandaEstado, null)
    const { estadoDe } = await import('../apps/paila/electron/ipc/sonido'), { finDe } = await import('../packages/core/sockseek/fines')
    const h = entrada({ total: 3, noEncontrados: 1, soloFalsa: 1, sinMejor: 1, paraEscuchar: undefined, faltan: [{ artist: 'A', title: 'Nadie', estado: 'noEncontrado' }] as never })
    const paila = (fin: object) => estadoDe({ hora: Date.now(), corriendo: false, lista: null, hechos: 0, total: 0, bajados: 0, carpeta: '/n', fin } as never)!.fin!.noConseguidos
    expect([temas.filter(FILTRO.faltan).length, noConseguidosDe(h), (barra as { noConseguidos: number }).noConseguidos, paila(finDe(h))]).toEqual([3, 3, 3, 3])
    expect(cifrasLista(r)).toBe('3 no se consiguieron')
    expect(historial(h)).toContain('3 no se consiguieron')
    expect(finDe(h).noConseguidos).toHaveLength(1) // a PAILA le dice cuáles no están en Soulseek: solo ese
    expect(paila({ ...finDe(h), sinConseguir: undefined })).toBe(1) // una NAPIA de antes
  })
  it('en PAILA, al terminar: dice que está en la Bandeja, no que no llegó nada', async () => {
    const { estadoDe } = await import('../apps/paila/electron/ipc/sonido')
    const e = (bajados: number, paraEscuchar?: number) => texto(<NapiaBanda e={estadoDe({ hora: Date.now(), corriendo: false, lista: null, hechos: 0, total: 0, bajados: 0, carpeta: '/n', fin: { lista: 'Mejorar', hora: 1, bajados, noConseguidos: [], cortada: false, ...(paraEscuchar ? { paraEscuchar } : {}) } }, Date.now(), () => ({ carpeta: '/n', donde: 'bandeja' }))} />)
    expect(e(0, 1)).toContain('NAPIA terminó «Mejorar»: 1 para que escuches. Está en la Bandeja.')
    expect(e(2, 1)).toContain('2 temas llegaron, 1 para que escuches. Está en la Bandeja.')
    expect(e(0)).toContain('no llegó ninguno')
    ponerIdioma('en')
    expect(e(0, 1)).toContain('NAPIA finished «Mejorar»: 1 for you to listen to.')
  })
})

it('la copia que quedó sin mirar se lee en el Historial, no solo al pasar el mouse', () => {
  const e = { id: 'a', tandaId: 't', lista: 'L', inicio: '2026-12-26T10:00:00Z', fin: '2026-12-26T10:01:00Z', carpeta: null, bajados: 0, yaEstaban: 0, yaEnPaila: 0, noEncontrados: 0, noSePudieron: 0, llegaron: [], faltan: [], paraEscuchar: [{ artist: 'A', title: 'Uno', path: null, detalle: 'otra mezcla', aviso: 'Llegó otra copia y estaba en uso.' }] } as unknown as EntradaHistorial
  expect(historial(e)).toContain('Llegó otra copia y estaba en uso.')
})
