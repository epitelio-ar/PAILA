// NAPIA, las cifras de Bajando con una lista enorme (E208, el autor, 23/12: 49 clics sobre contadores que decían «0 en curso» con una
// lista de cientos de temas bajando). Con el sockseek de mentira como proceso y una lista de 520 temas: en cada etapa de la carpeta
// entera de un disco (buscándola, en la cola de quien la tiene, bajando, revisando) «en curso» no es 0 y dice qué hace cada uno.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { buildArgs } from '@paila/core/sockseek/args'
import { ARGS_CARPETA } from '@paila/core/sockseek/disco'
import { SockseekRun } from '@paila/core/sockseek/run'
import type { TemaVivo } from '@paila/core/sockseek/disco-avance'
import { bajarCarpetasDeLista, discosDeLista } from '@paila/core/sockseek/disco-correr'
import type { IntentoCarpeta, NapiaList, NapiaOptions, RunStatus, TrackProgress } from '@paila/shared/napia'
import { ponerIdioma } from '@paila/shared/idioma'
import { cero, enCarpeta } from '../apps/napia/electron/corriendo'
import { contar, enOrden, haciendo } from '../apps/napia/ui/src/grupos'
import Temas from '../apps/napia/ui/src/Temas'

const OPC: NapiaOptions = { calidad: 'cualquiera', sacarRemaster: true, primeros: null, saltearTenes: false, arreglarNombres: false }
const FALSO = path.join(__dirname, 'fixtures', 'sockseek-falso.mjs')
// dos discos de 12 temas y 496 temas sueltos, cada uno de un disco distinto
const DE_DISCO = ['Uno', 'Otro'].flatMap((album) => Array.from({ length: 12 }, (_, i) => ({ artist: 'Virus', title: `${album} tema ${i + 1}`, album, duration: null })))
const LISTA = { name: 'Una enorme', source: 'csv', tracks: [...DE_DISCO, ...Array.from({ length: 496 }, (_, i) => ({ artist: `Artista ${i}`, title: `Suelto ${i}`, album: `Disco ${i}`, duration: null }))] } as unknown as NapiaList

let base = ''
afterEach(() => { ponerIdioma('es'); if (base) fs.rmSync(base, { recursive: true, force: true }); base = '' })
const pantalla = (status: RunStatus, carpeta: IntentoCarpeta | null) => renderToStaticMarkup(<Temas status={status} running carpeta={carpeta} accionDe={() => null} onReintentar={() => {}} />)
/** La solapa «Bajando» como se lee: el número y, al lado, en qué anda cada uno. */
const enCurso = (html: string) => { const m = /class="filtro[^>]*>(?:Bajando|Downloading) <b class="num">([\d.,]+)</.exec(html); return m && [m[1], /filtros-dice">([^<]*)/.exec(html)?.[1] ?? ''] }

describe('con 520 temas, mientras prueba la carpeta entera de cada disco', () => {
  it('en cada etapa «en curso» dice cuántos y qué hacen; nunca 0 mientras pasa algo', async () => {
    base = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-enorme-'))
    const discos: Record<string, string[]> = {}
    for (const album of ['Uno', 'Otro']) discos[album] = Array.from({ length: 12 }, (_, i) => {
      const f = path.join(base, 'de-ana', album, `${String(i + 1).padStart(2, '0')} - ${album} tema ${i + 1}.flac`)
      fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `audio ${i} `.repeat(60 + i)); return f
    })
    const env = { ...process.env, FALSO_DISCOS: JSON.stringify(discos), FALSO_DISCO_PASOS: '6', FALSO_PAUSA_PASO: '4', FALSO_PROGRESO_CADA: '8', FALSO_DISCO_COLA: '120' }
    let ver: (() => TemaVivo[]) | null = null, ultimo: IntentoCarpeta = { llegaron: 0, truchos: 0, de: 0 }
    const vistas: { etapa: string | undefined; s: RunStatus; carpeta: IntentoCarpeta }[] = []
    const mirar = () => { if (ver) vistas.push({ etapa: ultimo.fase?.tipo, carpeta: ultimo, s: enCarpeta({ id: 't', nombre: LISTA.name, folder: 'X:/l', log: [], temas: LISTA.tracks, llegaron: ultimo.temas, vivos: ver() }) }) }
    const pedidos = discosDeLista(LISTA.tracks as never)
    expect(pedidos.map((p) => p.temas.length)).toEqual([12, 12])
    const intento = await bajarCarpetasDeLista(LISTA, pedidos, {
      datos: path.join(base, 'datos'), carpeta: path.join(base, 'NAPIA'),
      correr: (csv, trabajo, indice, avance) => {
        const run: SockseekRun = new SockseekRun({ command: process.execPath, args: [FALSO, ...buildArgs({ csvPath: csv, outputDir: trabajo, options: OPC, indexPath: indice }), ...ARGS_CARPETA], env }, [], () => { avance?.(run.progress); mirar() })
        return run
      },
      revisar: async () => { mirar(); return { motivo: null } },
      onCambio: (i) => { ultimo = i; mirar() },
      enVivo: (f) => { ver = f },
    })
    expect(intento).toMatchObject({ llegaron: 24, de: 24 })
    const de = (etapa: string) => { const v = vistas.filter((x) => x.etapa === etapa); expect(v.length, etapa).toBeGreaterThan(0); return v }
    for (const v of vistas) { const c = contar(v.s.tracks); expect(Object.values(c).reduce((a, b) => a + b, 0)).toBe(520) }
    for (const v of de('buscando')) expect(enCurso(pantalla(v.s, v.carpeta))).toEqual(['12', '12 buscando'])
    // sockseek los pide uno atrás de otro: van apareciendo en la cola hasta estar los doce
    for (const { s } of de('enCola')) { const c = contar(s.tracks); expect(c.curso).toBeGreaterThan(0); expect(haciendo(s.tracks).cola).toBe(c.curso) }
    expect(de('enCola').some((v) => enCurso(pantalla(v.s, v.carpeta))?.join(' / ') === '12 / 12 en cola')).toBe(true)
    // bajando: el que llega y los que esperan en la cola; 0 recién cuando bajaron los doce
    for (const { s } of de('bajando')) { const c = contar(s.tracks), listos = s.counts.bajado; expect(c.curso + c.revisar).toBe(12); expect(c.listo).toBe(listos) }
    expect(de('bajando').some(({ s }) => { const h = haciendo(s.tracks); return h.bajando === 1 && h.cola > 5 })).toBe(true)
    expect(de('revisando').some((v) => enCurso(pantalla(v.s, v.carpeta))?.join(' / ') === '1 / 1 revisando')).toBe(true)
    // lo que se revisa no cuenta como llegado: ningún «x de y» se adelanta ni retrocede
    const hechos = vistas.map(({ s }) => s.counts.bajado)
    expect(hechos.every((x, i) => i === 0 || x >= hechos[i - 1])).toBe(true)
  }, 60_000)
})

describe('con la misma lista, tema por tema', () => {
  const fila = (i: number, x: Partial<TrackProgress> = {}): TrackProgress => ({ artist: 'A', title: `T${i}`, state: 'espera', percent: null, detail: null, path: null, format: null, ...x })
  const revisando = { estado: 'revisando', nota: null, es: null, motivo: null, descartadas: 0, intentos: 0 } as const
  const st = (primeros: Partial<TrackProgress>[], mas: Partial<RunStatus> = {}): RunStatus => ({ running: true, preparando: false, tandaId: 't', listName: 'L', folder: 'X:/l', counts: cero(), peerErrors: 0, problem: null, puerto: null, finished: null, log: [], calidad: null, fama: null, sacar: false, ...mas, tracks: Array.from({ length: 520 }, (_, i) => fila(i, primeros[i])) })
  const VARIOS: Partial<TrackProgress>[] = [{ state: 'bajando', percent: 0, bytes: 0 }, { state: 'bajando', percent: 0, bytes: 0 }, { state: 'bajando', percent: 40, bytes: 400 }, { state: 'buscando' }, { state: 'bajado', calidad: revisando }, { state: 'bajado', calidad: { ...revisando, estado: 'otraFuente' } }]

  it('dice cuántos bajan, esperan en la cola, se buscan y se revisan', () => {
    expect(enCurso(pantalla(st(VARIOS), null))).toEqual(['6', '1 bajando · 2 en cola · 2 buscando · 1 revisando'])
    ponerIdioma('en')
    expect(enCurso(pantalla(st(VARIOS), null))).toEqual(['6', '1 downloading · 2 queued · 2 searching · 1 checking'])
  })
  it('entre una búsqueda y otra no hay ninguno en curso: dice que espera; preparando o terminada, no agrega nada', () => {
    expect(enCurso(pantalla(st([]), null))).toEqual(['0', 'Esperando para seguir'])
    expect(enCurso(pantalla(st([], { preparando: true }), null))).toEqual(['0', ''])
    expect(enCurso(renderToStaticMarkup(<Temas status={st([])} running={false} accionDe={() => null} onReintentar={() => {}} />))).toEqual(['0', ''])
  })
  it('ningún tema queda sin poder verse: al pie de los primeros 500 se piden los que siguen', () => {
    ponerIdioma('es')
    const temas = Array.from({ length: 520 }, (_, i) => fila(i))
    expect(pantalla({ ...st([]), tracks: temas }, null)).toContain('>Ver los 20 que siguen</button>')
    expect(pantalla({ ...st([]), tracks: temas.slice(0, 500) }, null)).not.toContain('que siguen')
  })
  it('arriba de todo, el que está llegando, y no el primero de los que esperan en la cola', () => {
    expect(enOrden(st(VARIOS).tracks)[0].title).toBe('T2')
    expect(enOrden(st(VARIOS.slice(0, 2)).tracks)[0].title).toBe('T0')
  })
})
