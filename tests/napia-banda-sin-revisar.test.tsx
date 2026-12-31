// La banda de NAPIA en PAILA mientras baja la carpeta entera de un disco (E177, 22/12). Lo bajado sin revisar no cuenta como hecho
// ni como llegado (no «llegó» hasta revisarlo), así que la banda decía «0 de 27 · faltan 27» toda la bajada y parecía frenada.
// Ahora el enlace manda cuántos bajaron y falta revisar (`sinRevisar`: core/sockseek/enlace-armar.ts) y PAILA lo dice en la banda
// (NapiaBanda.tsx) y en la barra de trabajos (enlacenapia.ts). El campo es opcional: una NAPIA vieja con una PAILA nueva, y al
// revés, siguen andando como antes.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { armarEnlace } from '@paila/core/sockseek/enlace-armar'
import { escribirEnlace, leerEnlace, vigente, type EnlaceNapia } from '@paila/core/sockseek/enlace'
import { Jobs } from '@paila/core/jobs'
import { ponerIdioma } from '@paila/shared/idioma'
import type { EstadoNapia } from '@paila/shared/types'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import NapiaBanda from '../apps/paila/ui/src/NapiaBanda'

// lo que PAILA le pide a Electron, de mentira: acá solo se mira lo que arma con el enlace
vi.mock('electron', () => ({ app: { getPath: () => os.tmpdir(), getVersion: () => '0.0.0' }, BrowserWindow: { getAllWindows: () => [] }, Notification: { isSupported: () => false } }))
vi.mock('../apps/paila/electron/pedidos', () => ({ pedido: () => {} }))
vi.mock('../apps/paila/electron/abrirnapia', () => ({ abrirNapia: () => {} }))

afterEach(() => { ponerIdioma('es'); vi.useRealTimers() })

// un disco de 27 temas con la carpeta a medio bajar: 14 ya bajaron (falta revisarlos), uno está llegando, 12 esperan
const temas = Array.from({ length: 27 }, (_, i) => ({ artist: 'Los Redondos', title: `Tema ${i + 1}` }))
const aMedias = () => enCarpeta({ id: 't', nombre: 'Los Redondos - Oktubre', folder: 'X:/o', log: [], temas,
  vivos: [...temas.slice(0, 14).map((t) => ({ clave: `los redondos|${t.title.toLowerCase()}`, estado: 'faltaRevisar' as const })), { clave: 'los redondos|tema 15', estado: 'bajando' as const }] })
const enlace = (hora = Date.now()) => armarEnlace(aMedias(), { carpeta: 'X:/NAPIA', fin: null, enEspera: 0, falta: null, hora })
const banda = (e: EstadoNapia | null) => renderToStaticMarkup(<NapiaBanda e={e} />).replace(/<[^>]+>/g, '')

describe('lo que NAPIA le cuenta a PAILA de la carpeta que baja', () => {
  it('el enlace dice cuántos bajaron y falta revisar; no cuentan como hechos ni como bajados', () => {
    expect(enlace()).toMatchObject({ corriendo: true, hechos: 0, bajados: 0, total: 27, sinRevisar: 14, ultimos: [] })
    // una lista común (o la carpeta ya revisada): cero
    const comun = enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas: temas.slice(0, 3), llegaron: ['los redondos|tema 1'] })
    expect(armarEnlace(comun, { carpeta: null, fin: null, enEspera: 0, falta: null, hora: 1 })).toMatchObject({ hechos: 1, bajados: 1, sinRevisar: 0 })
  })

  it('PAILA lo muestra en la banda: «0 de 27 · 14 bajados, falta revisarlos · faltan 13» (antes, «0 de 27 · faltan 27» toda la bajada)', async () => {
    const { estadoDe } = await import('../apps/paila/electron/ipc/sonido')
    const e = estadoDe(enlace())!
    expect(e).toMatchObject({ corriendo: true, hechos: 0, total: 27, bajados: 0, sinRevisar: 14 })
    expect(banda(e)).toContain('0 de 27 · 14 bajados, falta revisarlos · faltan 13')
    expect(banda({ ...e, sinRevisar: 1 })).toContain('0 de 27 · 1 bajado, falta revisarlo · faltan 26')
    // ya revisados (o una lista común): la banda de siempre
    expect(banda({ ...e, hechos: 14, bajados: 14, sinRevisar: 0 })).toContain('14 de 27 · faltan 13')
    expect(banda({ ...e, hechos: 14, bajados: 14, sinRevisar: 0 })).not.toContain('revisar')
    ponerIdioma('en')
    expect(banda(e)).toContain('0 of 27 arrived · 14 downloaded, not checked yet · 13 to go')
  })

  it('una NAPIA vieja (no escribe el campo) con esta PAILA: la banda de antes, sin romperse', async () => {
    const { estadoDe } = await import('../apps/paila/electron/ipc/sonido')
    const { sinRevisar: _nuevo, ...viejo } = enlace()
    const e = estadoDe(viejo as EnlaceNapia)!
    expect(e.sinRevisar).toBe(0)
    expect(banda(e)).toContain('0 de 27 · faltan 27')
    // y el estado que arma una PAILA anterior (sin el campo) también se dibuja
    const { sinRevisar: _n, ...estadoViejo } = e
    expect(banda(estadoViejo as EstadoNapia)).toContain('0 de 27 · faltan 27')
  })

  it('una PAILA vieja con esta NAPIA: el archivo se lee igual y lo que ya miraba sigue ahí, con el mismo significado', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-banda-'))
    escribirEnlace(dir, enlace())
    const leido = leerEnlace([dir])!
    expect(vigente(leido)).toBe(true)
    expect(Object.keys(leido).sort()).toEqual(['bajados', 'carpeta', 'corriendo', 'enEspera', 'falta', 'fin', 'hechos', 'hora', 'lista', 'noEncontrados', 'problema', 'sinRevisar', 'total', 'truchos', 'ultimos'])
    fs.rmSync(dir, { recursive: true, force: true })
  })

  it('en la barra de trabajos de PAILA dice lo bajado sin revisar en vez de «0 bajados»', async () => {
    vi.useFakeTimers()
    const { vigilarNapia } = await import('../apps/paila/electron/enlacenapia')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-banda-'))
    escribirEnlace(dir, enlace())
    const jobs = new Jobs(() => {})
    const parar = vigilarNapia({ jobs, db: null as never, carpetasNapia: () => [dir], setting: () => null, setSetting: () => {}, raices: () => [], cambiarBandeja: () => {}, cambioLista: () => {} })
    vi.advanceTimersByTime(1600)
    expect(jobs.list().find((j) => j.kind === 'napia')).toMatchObject({ done: 0, total: 27, current: '14 bajados, falta revisarlos' })
    // con todo revisado, lo de siempre
    escribirEnlace(dir, { ...enlace(), hechos: 27, bajados: 27, sinRevisar: 0 })
    vi.advanceTimersByTime(3000)
    expect(jobs.list().find((j) => j.kind === 'napia')).toMatchObject({ done: 27, current: '27 bajados' })
    parar()
    fs.rmSync(dir, { recursive: true, force: true })
  })
})
