// NAPIA compartiendo con la ventana cerrada (core/sockseek/segundo-plano.ts) y «Qué compartís y a quién»
// (core/sockseek/compartido-vista.ts). Sin reloj, sin Electron y sin Soulseek: las dependencias son de mentira.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SegundoPlano, alTocarElDock, arranqueConLaCompu, comparteAhora, iconoVisible, llevaIcono, type Conexion } from '@paila/core/sockseek/segundo-plano'
import { armarVista, subiendoDe } from '@paila/core/sockseek/compartido-vista'
import { compartirDe } from '@paila/core/sockseek/compartir'
import { ServidorSockseek, sirve } from '@paila/core/sockseek/servidor'

function mundo(o: { comparte?: boolean; prende?: boolean; conIcono?: boolean } = {}) {
  const e = { comparte: o.comparte ?? true, prendidas: 0, apagadas: 0, salidas: 0, bandeja: [] as [boolean, Conexion][], conexion: false }
  const sp = new SegundoPlano({
    comparte: () => e.comparte,
    prender: async () => { if (!e.conexion) { e.prendidas++; await Promise.resolve(); e.conexion = o.prende !== false } return e.conexion },
    apagar: async () => { e.apagadas++; e.conexion = false },
    salir: () => { e.salidas++ },
    bandeja: (v, c) => e.bandeja.push([v, c]),
    conIcono: o.conIcono,
  })
  return { e, sp }
}
const asentar = () => new Promise((r) => setImmediate(r))

describe('NAPIA en segundo plano', () => {
  it('al cerrar la ventana queda en la bandeja solo si comparte', async () => {
    const a = mundo({ comparte: true })
    expect(a.sp.alCerrarVentana()).toBe('bandeja')
    await asentar()
    expect(a.sp.enBandeja).toBe(true)
    expect(a.e.bandeja).toEqual([[true, 'conectando'], [true, 'ok']])
    const b = mundo({ comparte: false })
    expect(b.sp.alCerrarVentana()).toBe('salir')
    expect(b.e.prendidas).toBe(0)
    expect(b.e.bandeja).toEqual([])
  })

  it('si la conexión no prende, el ícono lo dice y sigue ahí', async () => {
    const a = mundo({ prende: false })
    a.sp.alCerrarVentana(); await asentar()
    expect(a.e.bandeja.at(-1)).toEqual([true, 'sin'])
    expect(a.sp.enBandeja).toBe(true)
  })

  it('nunca dos conexiones: cerrar, abrir y volver a cerrar usan la misma', async () => {
    const a = mundo()
    a.sp.alCerrarVentana(); a.sp.alCerrarVentana() // dos avisos seguidos esperan la misma prueba
    await asentar()
    expect(a.e.prendidas).toBe(1)
    a.sp.alAbrirVentana() // abrir NAPIA no prende nada
    expect(a.e.prendidas).toBe(1)
    expect(a.e.bandeja.at(-1)![0]).toBe(true) // y el ícono queda: se sigue compartiendo (1.1.4)
    a.sp.alCerrarVentana(); await asentar()
    expect(a.e.prendidas).toBe(1) // ya estaba prendida
    expect(a.e.apagadas).toBe(0)
  })

  it('el ícono está si y solo si se comparte, con la ventana abierta o cerrada (el autor, 1.1.4: «se desaparece cuando abrís NAPIA»)', async () => {
    expect([iconoVisible(true, false), iconoVisible(false, false), iconoVisible(true, true)]).toEqual([true, false, false])
    // abierta desde el arranque, compartiendo: el programa pone el ícono después de dibujar
    const a = mundo({ comparte: true })
    a.sp.alAbrirVentana(); a.sp.icono()
    expect(a.e.bandeja.at(-1)![0]).toBe(true)
    // cerrar y volver a abrir: el ícono nunca se saca en el medio, y quien dibuja recibe «visible» (no crea uno nuevo si ya está)
    a.sp.alCerrarVentana(); await asentar(); a.sp.alAbrirVentana()
    expect(a.e.bandeja.every(([v]) => v)).toBe(true)
    // dejar de compartir con la ventana abierta: se va; volver a compartir: vuelve
    a.e.comparte = false; a.sp.alCambiarCompartir()
    expect(a.e.bandeja.at(-1)![0]).toBe(false)
    a.e.comparte = true; a.sp.alCambiarCompartir()
    expect(a.e.bandeja.at(-1)![0]).toBe(true)
    // la conexión cambia con la ventana abierta: el ícono lo dice
    a.sp.alCambiarConexion('sin')
    expect(a.e.bandeja.at(-1)).toEqual([true, 'sin'])
    // sin compartir, ni con la ventana abierta ni cerrada
    const b = mundo({ comparte: false })
    b.sp.alAbrirVentana(); b.sp.icono(); b.sp.alCambiarConexion('ok')
    expect(b.e.bandeja.every(([v]) => !v)).toBe(true)
  })

  it('una NAPIA oculta no pone ícono al lado del reloj, y sin ícono no sigue corriendo al cerrar la ventana (23/12)', async () => {
    // toda la que se ve lo pone: la instalada, la portable y la de la prueba con personas (prueba.ts le da otra carpeta de datos)
    expect(llevaIcono({})).toBe(true)
    expect(llevaIcono({ PORTABLE_EXECUTABLE_DIR: 'E:\\' })).toBe(true)
    expect(llevaIcono({ PAILA_PRUEBA: 'C:\\prueba', PAILA_USER_DATA: 'C:\\prueba\\datos', NAPIA_USER_DATA: 'C:\\prueba\\napia-datos' })).toBe(true)
    const p = mundo({ comparte: true, conIcono: llevaIcono({ NAPIA_USER_DATA: 'C:\\prueba\\napia-datos' }) })
    expect(p.sp.alCerrarVentana()).toBe('bandeja')
    for (const k of ['NAPIA_OCULTA', 'NAPIA_SNAPSHOT']) {
      expect(llevaIcono({ [k]: 'x' }), k).toBe(false)
      expect(llevaIcono({ [k]: 'x', NAPIA_CON_ICONO: '1' }), k).toBe(true)
    }
    const a = mundo({ comparte: true, conIcono: false })
    a.sp.alAbrirVentana(); a.sp.icono(); a.sp.alCambiarConexion('ok'); a.sp.alCambiarCompartir()
    expect(a.e.bandeja.every(([v]) => !v)).toBe(true)
    expect(a.sp.alCerrarVentana()).toBe('salir')
    expect(a.sp.alArrancarOculta()).toBe('salir')
    await asentar()
    expect(a.e.prendidas).toBe(0)
    // y la pieza de Electron usa esa regla
    expect(fs.readFileSync('apps/napia/electron/segundo-plano.ts', 'utf8')).toMatch(/conIcono: llevaIcono\(process\.env\)/)
  })

  it('arrancar con Windows: a la bandeja si comparte; si no, se cierra', () => {
    expect(mundo({ comparte: true }).sp.alArrancarOculta()).toBe('bandeja')
    expect(mundo({ comparte: false }).sp.alArrancarOculta()).toBe('salir')
  })

  it('Salir cierra limpio la conexión y el programa, una sola vez', async () => {
    const a = mundo()
    a.sp.alCerrarVentana(); await asentar()
    await Promise.all([a.sp.salir(), a.sp.salir()])
    expect(a.e.apagadas).toBe(1)
    expect(a.e.salidas).toBe(1)
    expect(a.e.bandeja.at(-1)![0]).toBe(false)
    expect(a.sp.alCerrarVentana()).toBe('salir') // ya saliendo: no vuelve a la bandeja
  })

  it('Dejar de compartir desde la bandeja cierra la conexión y el programa', async () => {
    const a = mundo()
    a.sp.alCerrarVentana(); await asentar()
    await a.sp.dejarDeCompartir()
    expect(a.e.apagadas).toBe(1)
    expect(a.e.salidas).toBe(1)
  })

  it('comparteAhora: carpeta que se puede y existe, con un sockseek que sabe compartir', () => {
    const o = { existe: true, exe: 'sockseek.exe', version: '3.1.0-napia.6', datos: ['C:\\datos'] }
    expect(comparteAhora(compartirDe({ carpeta: 'F:\\Música' }), o)).toBe(true)
    expect(comparteAhora(compartirDe({}), o)).toBe(false)
    expect(comparteAhora(compartirDe({ carpeta: 'F:\\Música' }), { ...o, existe: false })).toBe(false)
    expect(comparteAhora(compartirDe({ carpeta: 'F:\\Música' }), { ...o, exe: null })).toBe(false)
    expect(comparteAhora(compartirDe({ carpeta: 'F:\\Música' }), { ...o, version: '3.1.0-napia.5' })).toBe(false)
    expect(comparteAhora(compartirDe({ carpeta: process.platform === 'win32' ? 'F:\\' : '/Volumes/MiDisco' }), o)).toBe(false)
  })

  it('el servidor ya prendido sirve solo si lo que se comparte es lo mismo', () => {
    const m = { exe: 'x', extra: ['--share', 'F:\\Música'] }
    expect(sirve(m, { ...m })).toBe(true)
    expect(sirve(m, { exe: 'x', extra: [] })).toBe(false)
    expect(sirve({ exe: 'x' }, { exe: 'x', extra: [] })).toBe(true)
    expect(new ServidorSockseek({ carpeta: '.', fijo: () => true }).estado).toBe('apagado')
  })
})

describe('qué compartís y a quién', () => {
  const dia = (h: number, m = 0) => new Date(2026, 11, 14, h, m).getTime()
  const iso = (t: number) => new Date(t).toISOString().replace(/\.\d{3}Z$/, 'Z')
  const log = [[dia(9), 4_000_000, 'a.mp3'], [dia(15, 30), 6_000_000, 'b.flac'], [new Date(2026, 11, 13, 22).getTime(), 1, 'ayer.mp3']].map(([t, b, n]) => `${iso(t as number)}\t${b}\t${n}`).join('\n')

  it('lo de hoy, lo más nuevo primero, y ayer no cuenta', () => {
    const v = armarVista({ carpeta: 'F:\\Música', temas: 120, existe: true, subidas: log, registro: null, ahora: dia(18) })
    expect(v.carpetas).toEqual([{ ruta: 'F:\\Música', temas: 120, existe: true }])
    expect(v.hoy.map((s) => s.tema)).toEqual(['b.flac', 'a.mp3'])
    expect(v.hoyTotal).toEqual({ temas: 2, bytes: 10_000_000 })
  })

  it('quién y cuánto avanzó: no disponible (null), nunca inventado; sin registro del servidor, todo «ahora» es null', () => {
    const reg = ['2026-12-14 10:00:00 [info] [soulseek] Upload queued: uno.mp3', '2026-12-14 10:00:01 [info] [soulseek] Upload queued: dos.mp3', '2026-12-14 10:01:00 [info] [soulseek] Upload finished: uno.mp3'].join('\n')
    const v = armarVista({ carpeta: 'F:\\Música', temas: null, existe: true, subidas: '', registro: reg, ahora: dia(18) })
    expect(v.ahora).toEqual([{ tema: 'dos.mp3', usuario: null, avance: null, desde: new Date(2026, 11, 14, 10, 0, 1).getTime(), esperando: true }])
    expect(armarVista({ carpeta: null, temas: null, existe: true, subidas: null, registro: null, ahora: dia(18) })).toEqual({ carpetas: [], ahora: null, hoy: [], hoyTotal: { temas: 0, bytes: 0 } })
  })

  it('un pedido que no termina en 20 minutos se ve aparte («no empezó»), no como «se están bajando de vos» por horas (Move Your Body, 17/12)', () => {
    const reg = ['2026-12-17 14:39:44 [info] [soulseek] Upload queued: Move Your Body.flac', '2026-12-17 15:30:00 [info] [soulseek] Upload queued: Otro.flac'].join('\n')
    const v = armarVista({ carpeta: 'F:\\M', temas: 1, existe: true, subidas: '', registro: reg, ahora: new Date(2026, 11, 17, 15, 35).getTime() })
    expect(v.ahora!.map((a) => [a.tema, a.esperando])).toEqual([['Move Your Body.flac', true], ['Otro.flac', false]])
    expect(v.ahora![0].desde).toBe(new Date(2026, 11, 17, 14, 39, 44).getTime())
  })

  it('con el servidor apagado no se lee su registro viejo: «ahora» no está disponible', () => {
    expect(fs.readFileSync('apps/napia/electron/compartir.ts', 'utf8')).toMatch(/registro: servidorPrendido\(\) \? leerTexto\(registroServidor\(\)\) : null/)
  })

  it('una subida cortada («ended») deja de figurar como en curso', () => {
    expect(subiendoDe(['[soulseek] Upload queued: x.mp3', '[soulseek] Upload of x.mp3 ended: Transfer cancelled', '[soulseek] Upload queued: y.mp3'].join('\n'))).toEqual(['y.mp3'])
  })

  it('el tope de lo listado no cambia el total', () => {
    const muchas = Array.from({ length: 30 }, (_, i) => `${iso(dia(8, i))}\t10\tt${i}.mp3`).join('\n')
    const v = armarVista({ carpeta: 'F:\\M', temas: 1, existe: true, subidas: muchas, registro: null, ahora: dia(20), max: 5 })
    expect(v.hoy).toHaveLength(5)
    expect(v.hoyTotal.temas).toBe(30)
  })
})

describe('arrancar con la compu', () => {
  it('en Windows se pide siempre lo que quiere la persona, sin preguntar si ya estaba', () => {
    const no = () => { throw new Error('no se pregunta') }
    expect([true, false].map((q) => arranqueConLaCompu('win32', q, no))).toEqual([true, false])
  })
  it('en Mac no se anota nunca (abriría PAILA y no NAPIA); se saca si había quedado anotada y, si no, no se pide nada', () => {
    expect([true, false].map((q) => arranqueConLaCompu('darwin', q, () => false))).toEqual([null, null])
    expect([true, false].map((q) => arranqueConLaCompu('darwin', q, () => true))).toEqual([false, false])
  })
})

// 26/12, en la app armada: con NAPIA abierta (también sin ventana), tocar PAILA le llegaba a NAPIA y no pasaba nada.
describe('en Mac, tocar el ícono con NAPIA abierta', () => {
  it('con la ventana de NAPIA viene NAPIA y nada más; sin ventana, PAILA', () => {
    expect([true, false].map(alTocarElDock)).toEqual(['napia', 'paila'])
  })
  it('NAPIA lo atiende', () => {
    expect(fs.readFileSync('apps/napia/electron/main.ts', 'utf8')).toMatch(/^ {2}atenderElDock\(\(\) => win\)/m)
    expect(fs.readFileSync('apps/napia/electron/main.ts', 'utf8')).toMatch(/^ +ponerMenuDock\(\)/m)
    expect(fs.readFileSync('apps/napia/electron/abrir-paila.ts', 'utf8')).toMatch(/app\.on\('activate'/)
  })
})
