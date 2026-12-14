// Las cuentas del banco de velocidad (scripts/velocidad-banco.ts): el disco y la CPU de cada etapa, el árbol de procesos de PAILA,
// cuánto duró cada fase del análisis, la copia contra el original, el resumen y la comparación entre corridas, el historial de NAPIA.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { arbol, difDisco, difPaila, type Etapa, type Proc } from '../scripts/velocidad-medidor'
import { duracionFases, porTrabajo, type Fase } from '../scripts/velocidad-app'
import { diferencias, cuantas } from '../scripts/velocidad-copia'
import { cambio, comparar, resumen, trabasDelLog, type Resultado } from '../scripts/velocidad-resumen'
import { historialNapia } from '../scripts/velocidad-napia'

describe('el cronómetro', () => {
  it('el disco: MB leídos y escritos y qué parte del tiempo estuvo ocupado', () => {
    const a = { r: 1e9, w: 2e9, quieto: 0, ts: 0 }
    // 10 s (1e8 de 100 ns), 4 s quieto: 60 % ocupado
    expect(difDisco(a, { r: 1e9 + 50e6, w: 2e9 + 5e6, quieto: 4e7, ts: 1e8 })).toEqual({ leidoMB: 50, escritoMB: 5, ocupado: 60 })
    expect(difDisco(a, { ...a }).ocupado).toBe(0)
  })
  it('el árbol de PAILA: el principal y sus hijos y nietos, no los de otros', () => {
    const p = (pid: number, padre: number, nombre = 'electron.exe'): Proc => ({ pid, padre, nombre, cpu: 0, lee: 0, escribe: 0 })
    const ps = [p(10, 1), p(11, 10), p(12, 11, 'ffmpeg.exe'), p(20, 1), p(21, 20), p(10_000, 12)]
    expect(arbol(ps, 10).map((x) => x.pid).sort((a, b) => a - b)).toEqual([10, 11, 12, 10_000])
    expect(arbol(ps, 99)).toEqual([])
  })
  it('lo que gastó PAILA: CPU por proceso (uno nuevo desde cero) y lo leído y escrito', () => {
    const antes: Proc[] = [{ pid: 1, padre: 0, nombre: 'electron.exe', cpu: 10e7, lee: 0, escribe: 0 }]
    const despues: Proc[] = [{ pid: 1, padre: 0, nombre: 'electron.exe', cpu: 15e7, lee: 3e6, escribe: 1e6 }, { pid: 2, padre: 1, nombre: 'electron.exe', cpu: 2e7, lee: 0, escribe: 0 }, { pid: 3, padre: 1, nombre: 'ffmpeg.exe', cpu: 1e7, lee: 0, escribe: 0 }]
    expect(difPaila(antes, despues)).toEqual({ cpuS: 8, porProceso: { electron: 7, ffmpeg: 1 }, leidoMB: 3, escritoMB: 1 })
  })
})

describe('las fases del escaneo y el análisis', () => {
  const f = (t: number, job: string | null, phase: string, running = true, toProbe = 5): Fase => ({ t, job, phase, running, probed: 0, toProbe })
  const fases = [f(0, 'scan', 'Viejo', false), f(1000, 'scan', 'Buscando'), f(3000, 'scan', 'Leyendo'), f(4000, 'scan', 'Listo', false), f(4500, 'analysis', 'Analizando'), f(9500, 'analysis', 'Segunda pasada'), f(12_000, 'analysis', 'Listo', false)]
  it('cada fase dura hasta la siguiente; lo de antes de empezar y lo quieto no cuenta', () => {
    expect(duracionFases(fases, 500, 13_000).map((x) => [x.job, x.fase, x.s])).toEqual([['scan', 'Buscando', 2], ['scan', 'Leyendo', 1], ['analysis', 'Analizando', 5], ['analysis', 'Segunda pasada', 2.5]])
    expect(porTrabajo(fases, 500, 13_000)).toEqual({ scan: 3, analysis: 7.5 })
  })
  it('la que sigue corriendo al final cuenta hasta el final pedido', () => {
    expect(duracionFases(fases.slice(0, 5), 500, 6000).at(-1)).toMatchObject({ fase: 'Analizando', s: 1.5 })
  })
})

describe('la copia contra el original', () => {
  const arbolDe = (xs: [string, number, number][], carpetas: string[]) => ({ archivos: new Map(xs.map(([r, size, mtime]) => [r, { size, mtime }])), carpetas: new Set(carpetas) })
  it('lo que falta, sobra o cambió (fecha con 2 s de margen, como los discos FAT)', () => {
    const o = arbolDe([['a/1.mp3', 10, 0], ['a/2.mp3', 20, 0], ['b/3.mp3', 30, 0]], ['a', 'b'])
    const c = arbolDe([['a/1.mp3', 10, 1500], ['a/2.mp3', 21, 0], ['x/9.mp3', 5, 0]], ['a', 'x'])
    const d = diferencias(o, c)
    expect(d).toEqual({ faltan: ['b/3.mp3'], sobran: ['x/9.mp3'], cambiaron: ['a/2.mp3'], carpetasFaltan: ['b'], carpetasSobran: ['x'] })
    expect(cuantas(d)).toBe(5)
    expect(cuantas(diferencias(o, o))).toBe(0)
  })
})

describe('el resumen', () => {
  const etapa = (nombre: string, s: number): Etapa => ({ nombre, s, cpu: { promedio: 50, pico: 90 }, paila: { cpuS: 3, porProceso: { electron: 3 }, leidoMB: 1, escritoMB: 0 }, disco: { 'F:': { leidoMB: 100, escritoMB: 2, ocupado: 40 } } })
  const r = (etapas: Etapa[], fecha = '2026-12-13T10:00:00.000Z'): Resultado => ({ etiqueta: 'x', fecha, commit: 'abc', pc: { cpu: 'CPU', hilos: 8, memoriaGB: 16 }, prueba: false, opciones: { temas: 50 }, etapas, avisos: [] })
  it('el cambio contra otra corrida: medio segundo no cuenta', () => {
    expect(cambio(10, 10.3)).toBe('igual')
    expect(cambio(10, 13)).toBe('+30 %')
    expect(cambio(10, 5)).toBe('−50 %')
  })
  it('lo que trabó la ventana, por pedido, del registro de la app', () => {
    const log = 'DevTools listening\n[vigía] history:list trabó la ventana 527 ms\n[vigía] estado:leer trabó la ventana 186 ms\n[vigía] estado:leer trabó la ventana 400 ms\notra cosa'
    expect(trabasDelLog(log)).toEqual([{ canal: 'estado:leer', veces: 2, maxMs: 400, totalMs: 586 }, { canal: 'history:list', veces: 1, maxMs: 527, totalMs: 527 }])
  })
  it('compara las etapas que están en las dos', () => {
    expect(comparar(r([etapa('Abrir', 10), etapa('Viejo', 3)]), r([etapa('Abrir', 8), etapa('Nuevo', 1)]))).toEqual([{ nombre: 'Abrir', antes: 10, ahora: 8, cambio: '−20 %' }])
  })
  it('la tabla y lo más largo primero, sin las de preparar', () => {
    const md = resumen(r([etapa('Preparar: la base', 99), etapa('Abrir PAILA', 12), etapa('Escanear y analizar', 300)]), { musica: 'F:', sistema: 'C:' })
    expect(md).toContain('| Abrir PAILA | 12 s | 50 % / 90 % | 3 s | 100 / 2 MB (40 %) | — |')
    expect(md).toMatch(/1\. Escanear y analizar: 5 min 0 s \(96 %\)[^\n]*\n2\. Abrir PAILA/)
    expect(md).not.toMatch(/\d\. Preparar/)
  })
})

describe('el historial de NAPIA', () => {
  it('minutos por lista y por tema bajado, sin nombres', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'velocidad-napia-'))
    const f = path.join(dir, 'historial.json')
    const hoy = Date.now()
    const h = (min: number, total: number, bajados: number) => ({ lista: 'secreta', inicio: new Date(hoy - 3600_000).toISOString(), fin: new Date(hoy - 3600_000 + min * 60_000).toISOString(), total, bajados, noEncontrados: total - bajados })
    fs.writeFileSync(f, JSON.stringify([h(10, 5, 5), h(30, 12, 10), h(2, 3, 0), { ...h(5, 1, 1), inicio: '2020-01-01T00:00:00Z', fin: '2020-01-01T00:05:00Z' }]))
    try {
      const r = historialNapia(f)!
      expect(r).toMatchObject({ listas: 3, temasPedidos: 20, temasBajados: 15, noEncontrados: 5, minutosTotales: 42, minutosPorListaMediana: 10, minutosPorTemaBajadoMediana: 3, temasPorHora: 22.5 })
      expect(JSON.stringify(r)).not.toContain('secreta')
      expect(historialNapia(path.join(dir, 'no-esta.json'))).toBeNull()
    } finally { fs.rmSync(dir, { recursive: true, force: true }) }
  })
})
