// Un número a medio calcular nunca es 0 (26/12): sin dato no hay número. Y lo que llegó a la Bandeja se cuenta igual en la Bandeja y en
// Sonido. Con las pantallas dibujadas de verdad (tests/pantalla-viva.tsx), antes y después de que llegue el dato.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { InboxResult, ResumenSonido, RevisionOrdenar } from '@paila/shared/types'
import { InboxWatcher } from '@paila/core/inboxwatch'
import { cuentaLlegadas } from '@paila/shared/llegadas'
import { aMano, boton, cerrar, dibujar, respirar } from './pantalla-viva'

vi.mock('../apps/paila/ui/src/toast', () => ({ toast: () => {}, avisarError: () => {} }))
vi.mock('../apps/paila/ui/src/jobs', () => ({ useJob: () => null, JobPanel: () => null }))
vi.mock('../apps/paila/ui/src/NapiaBanda', () => ({ default: () => null, NapiaArriba: () => null, useEstadoNapia: () => null }))
vi.mock('../apps/paila/ui/src/RastroBajadas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/AvisoAcoustid', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/escuchaBandeja', () => ({ useEscucha: () => ({ suena: null, tocar: () => {}, alCambiarLado: () => {}, tocarSeguido: () => {}, audio: null }) }))
vi.mock('../apps/paila/ui/src/ListaLarga', () => ({ TRAMO: 400, tildadosPrimero: (x: unknown[]) => x, useTope: () => ({ tope: 400, Mas: () => null }) }))
vi.mock('../apps/paila/ui/src/MenuMas', () => ({ default: () => null }))
vi.mock('../apps/paila/ui/src/InboxPlan', () => ({ InboxAddModal: () => null, InboxPlanModal: () => null }))
vi.mock('../apps/paila/ui/src/OrdenarGrupos', () => ({ GruposOrdenar: () => null }))
vi.mock('../apps/paila/ui/src/ficha', () => ({ TemaFicha: (p: { children: unknown }) => p.children }))
vi.mock('../apps/paila/ui/src/hooks/useEstado', () => ({ useEstado: () => null, notaDesdeActual: () => 'D' }))
const { default: Sonido } = await import('../apps/paila/ui/src/Sonido')
const { default: Inbox } = await import('../apps/paila/ui/src/Inbox')
const { default: Ordenar } = await import('../apps/paila/ui/src/Ordenar')

const ventana = new EventTarget(), nada = () => {}
const poner = (paila: Record<string, unknown>) => { (globalThis as { window?: unknown }).window = Object.assign(ventana, { paila }) }
afterEach(() => cerrar())

const llego = (name: string, decision: InboxResult['decision'], fileId?: number) => ({ path: `/B/Disco/${name}`, name, decision, artist: null, title: name, why: '', size: 1, ext: 'mp3', check: null,
  match: fileId ? { fileId, rel: `${fileId}.mp3`, ext: 'mp3', kind: 'mismo' } : null }) as unknown as InboxResult
// dos copias para el mismo tema, dos nuevos (con su disco vienen todos), dos que no sirven, uno para mirar
const LLEGARON = [llego('a.flac', 'reemplazar', 1), llego('b.flac', 'reemplazar', 1), llego('c.mp3', 'falta'), llego('d.mp3', 'sin-pareja'), llego('e.mp3', 'no-sirve', 2), llego('f.mp3', 'no-sirve', 3), llego('g.mp3', 'mirar', 4)]
const c = cuentaLlegadas(LLEGARON)
const resumen = (): ResumenSonido => ({ suenanMal: { n: 3, ejemplos: [] }, porEscuchar: 0, faltan: { n: 0, van: 0, ejemplos: [] }, noSeMandan: { n: 0, grupos: [] }, bandeja: '/B',
  llegaron: { enLista: 1, apagadas: 0, nuevos: c.nuevos, rutas: ['/B/Disco/c.mp3', '/B/Disco/d.mp3'], otros: [{ path: 'e', name: 'e', decision: 'no-sirve', frase: '', artist: null, title: null }], otrosN: 3, noSirven: c.noSirven, mirar: c.mirar, conError: c.error, mejores: [{ path: 'a', name: 'a', decision: 'reemplazar', frase: '', artist: null, title: null, fileId: 1 }], revisando: 0 } })

describe('Sonido: mientras cuenta no dice «(0)»', () => {
  it('«contando…» hasta que llega el resumen, y después los números', async () => {
    const r = aMano<ResumenSonido>()
    poner({ sonidoResumen: () => r.p, faltanGrupos: async () => [], onInboxUpdate: () => nada, onScanStatus: () => nada })
    const pantalla = <Sonido onGo={nada} onStaged={nada} onApply={async () => ''} />
    const antes = await dibujar(pantalla)
    expect(antes).toContain('Suenan mal: contando…')
    expect(antes).toContain('Te faltan: contando…')
    expect(antes).not.toContain('(0)')
    r.listo(resumen()); await respirar()
    const despues = await dibujar(pantalla)
    expect(despues).toContain('Suenan mal (3)')
    expect(despues).toContain('Te faltan (0)') // ahora sí es un 0 de verdad
  })
})

describe('Sonido con temas sin escuchar', () => {
  const con = async (n: number, porEscuchar: number) => {
    cerrar()
    poner({ sonidoResumen: async () => ({ ...resumen(), suenanMal: { n, ejemplos: [] }, porEscuchar, llegaron: { ...resumen().llegaron, mejores: [], enLista: 0 } }), faltanGrupos: async () => [], onInboxUpdate: () => nada, onScanStatus: () => nada })
    return dibujar(<Sonido onGo={nada} onStaged={nada} onApply={async () => ''} />)
  }
  it('con 13 sin escuchar no dice «(0)» ni «todo está en buena calidad»; con alguno, es «por ahora»; al terminar, el número', async () => {
    const t = await con(0, 13)
    expect(t).toContain('Suenan mal: contando…')
    expect(t).toContain('PAILA todavía no escuchó 13 temas')
    expect(t).not.toMatch(/buena calidad|Todo suena bien/)
    expect(await con(2, 1)).toContain('Suenan mal (2 por ahora)')
    const fin = await con(0, 0)
    expect(fin).toContain('Suenan mal (0)')
    expect(fin).toContain('Todo suena bien')
  })
  it('pide de nuevo solo cuando se escuchó algo más, como mucho cada 8 segundos; en pausa, nunca', async () => {
    let pedidos = 0, avisar: (s: unknown) => void = nada
    poner({ sonidoResumen: async () => { pedidos++; return { ...resumen(), porEscuchar: 5 } }, faltanGrupos: async () => [], onInboxUpdate: () => nada, onScanStatus: (cb: typeof avisar) => { avisar = cb; return nada } })
    await dibujar(<Sonido onGo={nada} onStaged={nada} onApply={async () => ''} />)
    expect(pedidos).toBe(1)
    vi.useFakeTimers()
    try {
      const va = (probed: number, running = true) => avisar({ job: 'analysis', running, probed })
      va(1); await vi.advanceTimersByTimeAsync(9000)
      expect(pedidos).toBe(2)
      for (let i = 0; i < 20; i++) { va(1); await vi.advanceTimersByTimeAsync(8000) } // en pausa: el mismo aviso, sin avanzar
      expect(pedidos).toBe(2)
      va(2); await vi.advanceTimersByTimeAsync(10); va(3); va(4); await vi.advanceTimersByTimeAsync(7000)
      expect(pedidos).toBe(3) // tres avisos seguidos no son tres pedidos
      await vi.advanceTimersByTimeAsync(2000)
      expect(pedidos).toBe(4) // y el último no se pierde
      va(4, false); await vi.advanceTimersByTimeAsync(9000)
      expect(pedidos).toBe(5) // terminó
    } finally { vi.useRealTimers() }
  })
})

describe('lo que llegó: la Bandeja y Sonido, los mismos números', () => {
  it('dos archivos para un tema son una copia mejor; cada decisión se cuenta aparte; «Pasar» dice lo que va a traer', async () => {
    expect(c).toEqual({ mejores: 1, archivosMejores: 2, nuevos: 2, noSirven: 2, mirar: 1, error: 0 })
    poner({ sonidoResumen: async () => resumen(), faltanGrupos: async () => [], onInboxUpdate: () => nada, onScanStatus: () => nada })
    const sonido = await dibujar(<Sonido onGo={nada} onStaged={nada} onApply={async () => ''} />)
    expect(sonido).toContain('1 copia mejor ya está')
    expect(sonido).toContain('2 temas que no tenías llegaron')
    expect(sonido).toContain('2 no mejoran los tuyos · 1 para mirar')
    // los mismos dos botones que la Bandeja, con los mismos números y las mismas ventanas
    expect([boton(/^Pasar/)?.texto, boton(/^Cambiar la/)?.texto]).toEqual(['Pasar 2 a tu música', 'Cambiar la tuya…'])
    cerrar()
    poner({ napiaFolder: async () => null, inboxResults: async () => LLEGARON, mejoresLlegadas: async () => ({ enLista: 1, apagadas: 0, mejores: [{ path: '/B/Disco/b.flac', name: 'b.flac', decision: 'reemplazar', frase: 'suena mejor', artist: null, title: null, fileId: 1 }] }), onInboxUpdate: () => nada, onScanStatus: () => nada,
      inboxState: async () => ({ folder: '/B', watching: true, queue: 0, current: null, lastFullScan: null, auto: false, autoHechos: 0, porRevisar: [], processed: 7, error: null }) })
    const t = await dibujar(<Inbox onReplace={nada} onStaged={nada} onApply={async () => ''} />)
    expect(t).toContain('Llegaron 2 temas nuevos, 1 mejor que el tuyo y 1 que quizá mejora uno tuyo.')
    for (const parte of ['Nuevos · 2', 'Mejores que los tuyos · 1', 'llegaron 2 archivos: va el mejor de cada uno', '¿Es el mismo tema? · 1', '2 que ya tenés igual o mejor']) expect(t).toContain(parte)
    expect(t).toContain('suena mejor') // la fila es la del archivo que propone PAILA
    expect(boton(/^Cambiar la/)?.texto).toBe('Cambiar la tuya…')
    expect(boton(/^Pasar/)?.texto).toBe('Pasar 2 a tu música') // los que no tenías, y la ventana trae esos (D231)
  })
})

describe('Ordenar: sin nada para aplicar no «propone 0 cambios»', () => {
  const rev = (mas: Partial<RevisionOrdenar>) => ({ grupos: { rep: [], nom: [], net: [], tap: [], mov: [] }, decidir: [], listos: 0, carpetas: 'no-tocar', regla: { rule: '%artista%', dest: '' }, formaHoy: null, enRekordbox: 0,
    internet: { elegido: true, buscando: false }, nuevos: 0, ...mas }) as unknown as RevisionOrdenar
  const quien = (id: number) => ({ tipo: 'quien', clave: `quien|${id}`, fileId: id, rel: `${id}.mp3`, sugerido: null }) as RevisionOrdenar['decidir'][number]
  const ver = async (r: RevisionOrdenar) => {
    cerrar()
    poner(new Proxy({}, { get: (_o, k: string) => (k.startsWith('on') ? () => nada : async () => r) })) // lo que pida, es la revisión
    return dibujar(<Ordenar {...({ pending: [], onApply: async () => '', onStaged: nada, onGo: nada, onPlay: nada } as unknown as Parameters<typeof Ordenar>[0])} />)
  }
  it('solo cartas para decidir: dice cuántas hay de verdad, no las que entraron en la pantalla', async () => {
    const t = await ver(rev({ decidir: [quien(1), quien(2)], decidirN: { par: 0, choque: 0, quien: 75 } }))
    expect(t).not.toMatch(/propone\s+0/)
    expect(t).toMatch(/No hay nada para aplicar:\s+75\s+para decidir vos/)
    expect(t).toContain('Para decidir vos (75)')
    expect(t).toContain('Hay 73 más')
  })
  it('algo a la vista y nada tildado', async () => {
    const f = { clave: 'k', id: 1, fileId: 1, rel: 'a.mp3', campo: 'title', antes: 'a', despues: 'b', on: false }
    expect(await ver(rev({ grupos: { rep: [], nom: [f], net: [], tap: [], mov: [] } as unknown as RevisionOrdenar['grupos'] }))).toContain('No hay nada tildado para aplicar')
  })
})

describe('Bandeja: «N en espera»', () => {
  it('un aviso de un archivo que se fue no cuenta como en espera, ni antes ni después de mirarlo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-espera-'))
    const vistos: number[] = []
    const w: InboxWatcher = new InboxWatcher({ handle: async () => {}, list: async () => [], canWork: () => true, onState: () => { vistos.push(w.enEspera) } }, { stableMs: 0, pollMs: 20, debounceMs: 20 })
    try {
      w.start(dir)
      const poke = (f: string) => (w as unknown as { poke: (f: string) => void }).poke(path.join(dir, f))
      poke('uno.mp3'); poke('dos.mp3') // los dos pasaron a tu Música: ya no están
      expect(w.pending).toBe(2)
      expect(w.enEspera).toBe(0)
      await w.idle(2000)
      expect(vistos.at(-1)).toBe(0)
      fs.writeFileSync(path.join(dir, 'tres.mp3'), 'x'); poke('tres.mp3')
      await vi.waitFor(() => expect(Math.max(...vistos)).toBe(1), { timeout: 3000 }) // el que llega de verdad sí, y una sola vez
    } finally { w.stop(); fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
