// NAPIA, la carpeta entera de un disco (E177, 22/12), por lo que HACE el programa y no por cómo está escrito:
// - la etapa como la enchufa NAPIA (apps/napia/electron/disco.ts, registerDisco) con un sockseek contado a mano: la tanda se avisa
//   espaciada y el final sale ya, los temas se avisan con cada cosa, cada archivo es un renglón propio (el lector de la carpeta
//   queda enchufado), la pantalla ve los temas en marcha y la etapa queda en el registro de bajadas;
// - el historial cuenta cuántas veces se le sumó algo (apps/napia/electron/historial.ts);
// - de punta a punta con el sockseek de mentira (tests/fixtures/sockseek-falso.mjs), que avisa en la forma real: todos los archivos
//   pedidos juntos (con tapa y .cue), el avance cada tanto y por peso, dos mezclas con los mismos títulos, y el cambio de persona.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { avisosDeDatos, guardarLoQueEspera } from '@paila/core/datos/archivo-cuidado'
import { ESPACIO_TANDA_MS } from '@paila/core/sockseek/aviso-espaciado'
import { ARGS_CARPETA } from '@paila/core/sockseek/disco'
import { bajarCarpetaEntera, listaDeDisco } from '@paila/core/sockseek/disco-correr'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import { buildArgs } from '@paila/core/sockseek/args'
import { historialDeNapia } from '@paila/core/sockseek/tanda'
import { rutasTrabajo } from '@paila/core/sockseek/carpetas'
import type { Progress } from '@paila/core/sockseek/progress'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { Paso } from '@paila/core/sockseek/registro-flujo'
import type { EntradaHistorial, FaseCarpeta, IntentoCarpeta, NapiaOptions, RunStatus, TandaItem } from '@paila/shared/napia'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { contar } from '../apps/napia/ui/src/grupos'
import { Carpeta, ev, tema } from './napia-disco-ayuda'

// lo que NAPIA le pide a Electron y a sus vecinos, de mentira: la carpeta de datos es una temporal y «correr» lo maneja cada test
const guion = vi.hoisted(() => ({ datos: '', correr: null as null | ((avisar: () => void) => { progress: unknown; done: Promise<{ exitCode: number | null; cancelled: boolean }>; cancel: () => Promise<void> }) }))
vi.mock('electron', () => ({ app: { getVersion: () => '0.0.0', getPath: () => guion.datos } }))
vi.mock('../apps/napia/electron/pedidos', () => ({ pedido: () => {} }))
vi.mock('../apps/napia/electron/notas', () => ({ tropiezoNapia: () => {} }))
vi.mock('../apps/napia/electron/correr', async () => {
  const { RegistroFlujo } = await import('@paila/core/sockseek/registro-flujo')
  const p = await import('node:path')
  return {
    correr: (_exe: string, _args: string[], _filas: unknown[], avisar: () => void) => guion.correr!(avisar),
    extraArgs: () => [], motorDe: () => ({}), ventanaDe: () => undefined,
    registroDe: (lista: string) => new RegistroFlujo(p.join(guion.datos, 'registro-bajadas'), lista),
  }
})

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const edicion = (artista: string, titulo: string, temas: number) => ({ artista, titulo, edicion: { fuente: 'musicbrainz' as const, id: 'r', artista, titulo, anio: '1966', pais: 'GB', formato: 'CD', temas, tipo: 'Album' } })
// un disco con la mezcla estéreo y la mono: los mismos títulos dos veces, en subcarpetas
const TITULOS = ['Taxman', 'Eleanor Rigby']
const REVOLVER = listaDeDisco(edicion('The Beatles', 'Revolver', 4), [...TITULOS, ...TITULOS].map((t, i) => tema(i + 1, t, 'The Beatles')))
const ARCHIVOS = ['Stereo', 'Mono'].flatMap((d) => TITULOS.map((t, i) => `${d}/0${i + 1} - ${t}.flac`))

afterEach(() => { vi.useRealTimers(); if (guion.datos) fs.rmSync(guion.datos, { recursive: true, force: true }); guion.datos = '' })

describe('la etapa de la carpeta, como la enchufa NAPIA', () => {
  it('la tanda se avisa espaciada y el final sale ya; los temas, con cada cosa; cada archivo es su renglón; y queda en el registro', async () => {
    expect(ESPACIO_TANDA_MS).toBeGreaterThanOrEqual(300)
    expect(ESPACIO_TANDA_MS).toBeLessThanOrEqual(500)
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
    guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-app-'))
    const { registerDisco } = await import('../apps/napia/electron/disco')
    const item = { id: 't1', list: REVOLVER, estado: 'bajando', aBajar: null, reintento: false, resumen: null, folder: null, problema: null } as unknown as TandaItem
    const tanda: { hora: number; estado: string; fase: FaseCarpeta | null | undefined; llegaron: number | undefined }[] = [], vistas: RunStatus[] = []
    const disco = registerDisco({
      info: () => ({ exe: 'sockseek', exeFrom: null, version: null, freno: false, config: null }) as never, destino: () => ({ folder: path.join(guion.datos, 'NAPIA'), porDefecto: true }) as never,
      opciones: () => OPC, revisor: { revisar: null } as never, filas: (l) => l.tracks, fama: () => null, anotar: () => {},
      onTanda: () => tanda.push({ hora: Date.now(), estado: item.estado, fase: item.carpeta?.fase, llegaron: item.carpeta?.llegaron }),
      onTemas: () => { const s = disco.vivo(); if (s) vistas.push(s) },
    })
    let filas: Progress | null = null
    guion.correr = (avisar) => {
      const c = new Carpeta('The Beatles')
      c.p.carpeta = null // como sale de run.ts: el lector de la carpeta lo enchufa la etapa
      filas = c.p
      const dir = rutasTrabajo(guion.datos, 'The Beatles - Revolver - carpeta entera').carpeta
      const done = (async () => {
        await null
        c.p.stdout(ev('search_start', { artist: 'The Beatles', album: 'Revolver' })); avisar()
        const de = [...ARCHIVOS, 'cover.jpg'].map((f, i): [string, number] => [f, 1000 + i])
        c.pide(...de); avisar()
        for (const [f, size] of de) {
          // 50 avisos de avance por archivo, uno cada 20 ms: un segundo por archivo
          for (let p = 1; p <= 50; p++) { c.llega(size, p * 2); avisar(); vi.advanceTimersByTime(20) }
          fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), `audio de ${f}`)
          c.termina(f); avisar()
        }
        return { exitCode: 0, cancelled: false }
      })()
      return { progress: c.p, done, cancel: async () => {} }
    }
    expect(disco.pendiente(item)).toBe(true)
    expect(await disco.correr(item, () => {})).toBe('sigue')

    // la tanda: 5 segundos de bajada con más de 250 avisos de sockseek dan unos pocos avisos, separados por lo menos ESPACIO_TANDA_MS
    expect(vistas.length).toBeGreaterThan(250)
    expect(tanda.length).toBeGreaterThanOrEqual(8)
    expect(tanda.length).toBeLessThanOrEqual(5000 / ESPACIO_TANDA_MS + 6)
    const enMarcha = tanda.slice(0, -1)
    expect(enMarcha.slice(1).every((t, i) => t.hora - enMarcha[i].hora >= ESPACIO_TANDA_MS)).toBe(true)
    // el último estado sale siempre, y ya: la lista volvió a esperar, con lo que trajo la carpeta; después no sale ninguno más
    expect(tanda.at(-1)).toMatchObject({ estado: 'espera', fase: undefined, llegaron: 4 })
    const cuantos = tanda.length
    vi.advanceTimersByTime(10_000)
    expect(tanda.length).toBe(cuantos)
    expect(disco.vivo()).toBeNull()

    // cada archivo fue su renglón aunque dos tengan el mismo título (el lector de la carpeta quedó enchufado): los cuatro y la tapa
    expect(filas!.tracks.map((t) => t.title)).toEqual(['Taxman', 'Eleanor Rigby', 'Taxman', 'Eleanor Rigby', 'cover'])
    expect(item.carpeta).toMatchObject({ llegaron: 4, truchos: 0, de: 4 })
    // la pantalla vio los temas en marcha: uno llegando con su barra, y hasta los cuatro bajados sin revisar; ninguno «llegó» antes de tiempo
    const cifras = vistas.map((s) => contar(s.tracks))
    expect(cifras.some((c) => c.curso === 2 && c.revisar === 2 && c.espera === 0)).toBe(true)
    expect(Math.max(...cifras.map((c) => c.revisar))).toBe(4)
    expect(vistas.find((s) => s.tracks.some((t) => t.state === 'bajando'))?.tracks.find((t) => t.state === 'bajando')).toMatchObject({ fuente: 'ana', format: 'flac', total: 1000 })

    // el registro de bajadas de la etapa, en su archivo: cada archivo con a quién se le pidió y cómo terminó, y el cierre
    const dirReg = path.join(guion.datos, 'registro-bajadas'), archivo = fs.readdirSync(dirReg).find((f) => f.includes('Carpeta entera - The Beatles - Revolver'))
    const pasos = fs.readFileSync(path.join(dirReg, archivo!), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l) as Paso)
    expect(pasos.filter((p) => p.que === 'elige')).toHaveLength(5)
    expect(pasos.filter((p) => p.que === 'termina' && p.como === 'Succeeded')).toHaveLength(5)
    expect(pasos.filter((p) => p.que === 'carpetaFin')).toEqual([expect.objectContaining({ como: 'llego', llegaron: 4, archivos: 4, emparejados: 4 })])
    expect(pasos.length).toBeLessThan(40) // no crece con el avance
  })

  it('el historial cuenta cada vez que NAPIA le suma una lista (la pantalla lo relee solo cuando ese número cambia)', async () => {
    guion.datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-app-'))
    const { sumarContando, vecesHistorial } = await import('../apps/napia/electron/historial')
    const antes = vecesHistorial(), archivo = path.join(guion.datos, 'historial.json')
    sumarContando(archivo, { id: 'a', tandaId: 't', lista: 'Una', reintento: false, inicio: '', fin: '', carpeta: null } as unknown as EntradaHistorial)
    expect(vecesHistorial()).toBe(antes + 1)
    expect(JSON.parse(fs.readFileSync(archivo, 'utf8'))).toHaveLength(1)
    // si no se pudo guardar, igual cuenta: la pantalla lo muestra, NAPIA lo sigue intentando y lo dice (core/datos/archivo-cuidado.ts)
    fs.writeFileSync(path.join(guion.datos, 'no-es-carpeta'), '')
    const imposible = path.join(guion.datos, 'no-es-carpeta', 'historial.json')
    sumarContando(imposible, { id: 'b', lista: 'Dos' } as unknown as EntradaHistorial)
    expect(vecesHistorial()).toBe(antes + 2)
    expect(historialDeNapia(imposible).map((e) => e.id)).toEqual(['b'])
    guardarLoQueEspera()
    expect(avisosDeDatos()).toEqual([{ que: 'historial', pasa: 'sinGuardar' }])
  })
})

describe('de punta a punta con el sockseek de mentira, que avisa como el de verdad', () => {
  const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
  /** Baja la carpeta de Revolver (dos mezclas, tapa y .cue) con el proceso de mentira y anota lo que mostraría la pantalla. */
  async function bajar(mas: Record<string, string> = {}) {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-app-')), src = path.join(base, 'de-ana')
    guion.datos = base
    for (const [i, f] of ARCHIVOS.entries()) { fs.mkdirSync(path.dirname(path.join(src, f)), { recursive: true }); fs.writeFileSync(path.join(src, f), `audio de ${f} `.repeat(40 + i)) }
    fs.writeFileSync(path.join(src, 'cover.jpg'), 'tapa'); fs.writeFileSync(path.join(src, 'Revolver.cue'), 'cue')
    const todos = [...ARCHIVOS, 'cover.jpg', 'Revolver.cue'].map((f) => path.join(src, f))
    const env = { ...process.env, FALSO_DISCOS: JSON.stringify({ Revolver: todos }), FALSO_DISCO_PASOS: '30', FALSO_PAUSA_PASO: '2', FALSO_PROGRESO_CADA: '15', ...mas }
    let ver: (() => TemaVivo[]) | null = null, ultimo: IntentoCarpeta = { llegaron: 0, truchos: 0, de: 4 }
    const fotos = new Set<string>(), fases: (FaseCarpeta | null | undefined)[] = [], renglones: string[][] = []
    const intento = await bajarCarpetaEntera(REVOLVER, {
      datos: path.join(base, 'datos'), carpeta: path.join(base, 'NAPIA', 'Revolver'),
      correr: (csv, trabajo, indice, avance) => {
        const run: SockseekRun = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: trabajo, options: OPC, indexPath: indice }), ...ARGS_CARPETA], env }, [], () => {
          avance?.(run.progress)
          renglones.push(run.progress.tracks.map((t) => `${t.fuente}: ${t.archivo?.split('\\').slice(-2).join('/')}`))
          const c = contar(enCarpeta({ id: 't', nombre: REVOLVER.name, folder: 'X:/r', log: [], temas: REVOLVER.tracks, llegaron: ultimo.temas, vivos: ver?.() ?? [] }).tracks)
          fotos.add(`${c.curso} en curso, ${c.revisar} sin revisar, ${c.listo} llegaron`)
        })
        return run
      },
      revisar: async () => ({ motivo: null }),
      onCambio: (i) => { ultimo = i; fases.push(i.fase) },
      enVivo: (f) => { ver = f },
    })
    return { intento, fotos: [...fotos], fases, renglones, base, bajando: fases.filter((f): f is FaseCarpeta & { tipo: 'bajando' } => f?.tipo === 'bajando') }
  }

  it('pide los seis archivos juntos y esperan en la cola; después los cuatro temas pasan a «en curso», «bajados sin revisar» y «llegaron», y el disco llega al 100 %', async () => {
    const { intento, fotos, fases, renglones, bajando, base } = await bajar()
    expect(intento).toMatchObject({ llegaron: 4, truchos: 0, de: 4 })
    // seis renglones (cuatro de audio con dos títulos repetidos, la tapa y el .cue): ninguno pisó a otro
    expect(renglones.at(-1)).toEqual(['ana: Stereo/01 - Taxman.flac', 'ana: Stereo/02 - Eleanor Rigby.flac', 'ana: Mono/01 - Taxman.flac', 'ana: Mono/02 - Eleanor Rigby.flac', 'ana: The Beatles - Revolver/cover.jpg', 'ana: The Beatles - Revolver/Revolver.cue'])
    expect(fases).toContainEqual({ tipo: 'enCola', cola: null, archivos: 4 })
    for (const f of ['4 en curso, 0 sin revisar, 0 llegaron', '2 en curso, 2 sin revisar, 0 llegaron', '0 en curso, 4 sin revisar, 0 llegaron']) expect(fotos).toContain(f)
    expect(fotos).not.toContain('0 en curso, 0 sin revisar, 0 llegaron') // ni buscando ni en la cola (E208)
    expect(fotos.every((f) => f.endsWith('0 llegaron'))).toBe(true) // mientras baja no «llegó» ninguno
    const pct = bajando.map((f) => f.porcentaje)
    expect(pct.every((p, i) => i === 0 || p >= pct[i - 1])).toBe(true)
    expect(bajando.at(-1)).toMatchObject({ porcentaje: 100, va: 4, de: 4 })
    expect(bajando.every((f) => f.de === 4 && !f.otra)).toBe(true)
    expect(fs.readdirSync(path.join(base, 'NAPIA', 'Revolver')).filter((f) => f.endsWith('.flac'))).toHaveLength(4)
  })

  it('a la primera persona se le corta un archivo: baja la carpeta de otra, con el total de siempre, y lo dice', async () => {
    const { intento, fases, renglones, bajando } = await bajar({ FALSO_DISCO_FALLA: 'Mono.01' })
    expect(intento).toMatchObject({ llegaron: 4, truchos: 0, de: 4 })
    expect(renglones.at(-1)!.every((r) => r.startsWith('beto: '))).toBe(true)
    expect(renglones.every((r) => r.length <= 6)).toBe(true) // nunca los archivos de las dos personas juntos
    expect(bajando.every((f) => f.de === 4)).toBe(true)
    expect(fases).toContainEqual({ tipo: 'enCola', cola: null, archivos: 4, otra: 'persona' })
    expect(bajando.filter((f) => f.otra).at(-1)).toMatchObject({ porcentaje: 100, va: 4 })
  })
})
