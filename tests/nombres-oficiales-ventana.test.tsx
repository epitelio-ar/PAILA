// Nombres y tags mientras se buscan los nombres oficiales (tropiezos del autor con la 1.1.0, 14/12/2026): la cuenta de la franja
// («names:status») trababa la ventana de 1 a 3,5 s varias veces por minuto, y también sumar a Cambios pendientes (1,1 s) y las palabras
// aprendidas (0,7 s). Ahora se calculan en el hilo de Arreglar nombres y la ventana recibe al instante lo último (core/estado-nombres.ts).
// Además, tocar la franja que busca abre el detalle (cada fuente, cuánto le falta, a qué ritmo, a qué hora termina) y el tiempo largo dice
// de qué depende. Sin reloj.
import fs from 'node:fs'
import path from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Db } from '@paila/core/db'
import type { JobState } from '@paila/shared/types'
import { estadoNombres, PorMarca } from '@paila/core/estado-nombres'
import { cleanedRows, OfficialSearch, SIN_CLAVES } from '@paila/core/official-run'
import { artistKey, recKey } from '@paila/core/official-findings'
import { OnlineCache } from '@paila/core/online/http'
import { fuentesDe } from '@paila/core/online/avance'
import { EtaFuentes } from '@paila/shared/eta'
import { LARGO_MIN, ritmoDe } from '@paila/shared/ritmo-fuentes'
import { rulesOf } from '@paila/shared/tidy-profiles'
import { JobPanel } from '../apps/paila/ui/src/jobs'
import { baseDePrueba } from './nombres-oficiales-base'

const base = baseDePrueba()
let db: Db
beforeEach(() => { db = base.db })
const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
/** Una promesa que se resuelve a mano. */
const aMano = <T,>() => { let ok!: (v: T) => void; const p = new Promise<T>((r) => { ok = r }); return { p, ok } }

describe('lo último calculado, al instante (PorMarca)', () => {
  it('con la misma marca no recalcula; si cambió, da lo de antes enseguida, recalcula por detrás y avisa lo nuevo', async () => {
    let marca = 'a', calculos = 0
    const avisos: number[] = []
    const pendientes: ((v: number) => void)[] = []
    const g = new PorMarca<number>(() => marca, () => { calculos++; return new Promise((r) => pendientes.push(r)) }, (v) => avisos.push(v))
    const primera = g.pedir() // la primera vez se espera
    pendientes.shift()!(1)
    expect(await primera).toBe(1)
    expect(await g.pedir()).toBe(1)
    expect(calculos).toBe(1)
    marca = 'b'
    expect(await g.pedir()).toBe(1) // lo de antes, sin esperar
    expect(await g.pedir()).toBe(1) // mientras calcula, no larga otro cálculo
    expect(calculos).toBe(2)
    pendientes.shift()!(2)
    await Promise.resolve(); await Promise.resolve()
    expect(avisos).toEqual([1, 2])
    expect(await g.pedir()).toBe(2)
    expect(calculos).toBe(2)
  })

  it('lo pedido mientras calcula, con la base cambiada otra vez, se calcula una vez más al terminar (y `esperar` espera eso)', async () => {
    let marca = 'a'
    const pendientes: ((v: string) => void)[] = []
    const g = new PorMarca<string>(() => marca, () => new Promise((r) => pendientes.push(r)))
    const uno = g.pedir()
    marca = 'b'
    const dos = g.pedir(true), tres = g.pedir(true)
    pendientes.shift()!('con a')
    expect(await uno).toBe('con a')
    await new Promise((r) => setImmediate(r))
    expect(pendientes).toHaveLength(1) // uno solo más, para los dos que esperaban
    pendientes.shift()!('con b')
    expect([await dos, await tres]).toEqual(['con b', 'con b'])
  })

  it('si no cambió nada mientras calculaba, lo que esperaba recibe eso mismo sin otro cálculo', async () => {
    let calculos = 0
    const c = aMano<number>()
    const g = new PorMarca<number>(() => 'igual', () => { calculos++; return c.p })
    const a = g.pedir(), b = g.pedir(true)
    c.ok(7)
    expect([await a, await b]).toEqual([7, 7])
    expect(calculos).toBe(1)
  })
})

describe('arrancar la búsqueda sin leer cada respuesta guardada (trababa 2 s al empezar con 3.000 temas)', () => {
  it('hay y estado dicen lo guardado sin leer la respuesta; releer suma lo que guardó otra búsqueda; reintentar olvida los errores', () => {
    const a = new OnlineCache(db), b = new OnlineCache(db)
    a.put('discogs', 'r:x', 'ok', [])
    a.releer('discogs', 'musicbrainz')
    expect([a.hay('discogs', 'r:x'), a.hay('discogs', 'r:y'), a.estado('discogs', 'r:x')]).toEqual([true, false, 'ok'])
    b.put('discogs', 'r:y', 'ok', []) // otra búsqueda (Géneros) guardó mientras
    expect(a.hay('discogs', 'r:y')).toBe(false)
    a.releer('discogs')
    expect(a.hay('discogs', 'r:y')).toBe(true)
    a.put('musicbrainz', 'r:z', 'error', { error: '503' })
    expect(a.estado('musicbrainz', 'r:z')).toBe('error')
    a.forgetErrors()
    expect(a.hay('musicbrainz', 'r:z')).toBe(false)
    expect(leer('packages/core/official-run.ts')).toMatch(/this\.cache\.releer\('musicbrainz', 'deezer', 'discogs', 'acoustid', 'audd'\)/)
  })
})

describe('la cuenta de la franja (estadoNombres)', () => {
  it('da lo mismo que la búsqueda dice que falta, y de qué fuente depende el tiempo', () => {
    for (let i = 0; i < 4; i++) base.add(`t${i}.mp3`, 'Sumo', `Tema ${i}`, 200)
    const cache = new OnlineCache(db)
    cache.put('musicbrainz', artistKey('Sumo'), 'ok', [{ source: 'musicbrainz', id: 'sumo', name: 'Sumo', score: 100, aliases: [] }])
    cache.put('musicbrainz', recKey('Sumo', 'Tema 0'), 'ok', [])
    const reglas = rulesOf('prolijo')
    const st = estadoNombres(db, reglas, SIN_CLAVES)
    const t = new OfficialSearch(db, { ua: '', keys: () => ({}), activas: SIN_CLAVES }).todo(cleanedRows(db, reglas))
    expect(st).toMatchObject({ tracks: 4, artists: 1, left: { musicbrainz: t.musicbrainz, deezer: 4, discogs: 0, acoustid: 0, audd: 0 }, minutes: Math.ceil(t.seconds / 60), limita: t.limita })
    expect(st.limita).toBe('deezer') // 4 temas para Deezer (3,2 s) contra 3 para MusicBrainz (3 s)
    expect(st.done.musicbrainz).toEqual({ ok: 2, error: 0 })
    expect(st.proposals).toBe(0) // el perfil no usa los nombres oficiales
  })

  it('se calcula en el hilo de Arreglar nombres, y la ventana lo recibe sin esperar', () => {
    const w = leer('packages/core/tidyworker.ts'), on = leer('apps/paila/electron/ipc/online.ts'), tags = leer('apps/paila/electron/ipc/tags.ts')
    expect(w).toMatch(/'estadoNombres' in job\) result = estadoNombres\(db, job\.rules, job\.activas\)/)
    expect(w).toMatch(/'filasNombres' in job\) result = cleanedRows\(db, job\.rules\)/)
    expect(w).toMatch(/'aprendidas' in job\) result = junkWordsOf\(db\)\.report\(\)/)
    expect(w).toMatch(/job\.tidy === 'primero' \? tidyFirst\(db, pathOf, job\.rules\) : toProposals\(tidy\(db, job\.steps, pathOf, job\.rules\)\.changes\)/)
    // el pedido de la ventana ya no calcula nada: lo último, y lo nuevo llega por 'names:estado'
    expect(on).toMatch(/pedido\('names:status', async \(\): Promise<NamesStatus> => \{ await listo; return estado\.pedir\(\) \}\)/)
    expect(on).toMatch(/\(st\) => c\.send\('names:estado', st\)/)
    expect(on).not.toMatch(/search\.todo\(/)
    expect(leer('apps/paila/ui/src/OfficialNames.tsx')).toMatch(/window\.paila\.onNamesStatus\(setSt\)/)
    // sumar a Cambios pendientes, entrar y las palabras aprendidas, también en el hilo
    expect(tags).toMatch(/await enHilo\(\{ tidy: 'sumar', steps, rules \}/)
    expect(tags).toMatch(/await enHilo\(\{ tidy: 'primero', rules: chosen \}/)
    expect(tags).toMatch(/pedido\('learned:list', \(\) => aprendidas\.pedir\(true\)\)/)
  })
})

describe('de qué depende el tiempo', () => {
  it('cada fuente con regla dice su ritmo; desde 5 minutos la franja lo dice', () => {
    expect(ritmoDe('discogs')).toBe('Discogs deja 60 por minuto')
    expect(ritmoDe('musicbrainz')).toBe('MusicBrainz deja un pedido por segundo')
    expect(ritmoDe('audd')).toBeNull()
    expect(LARGO_MIN).toBe(5)
    const f = fuentesDe({ discogs: { done: 1, total: 10 }, deezer: { done: 2, total: 10 } })
    expect(f.find((x) => x.nombre === 'Discogs')?.ritmo).toBe('Discogs deja 60 por minuto')
    expect(f.find((x) => x.nombre === 'Deezer')?.ritmo).toBeUndefined() // sin regla: el panel dice lo medido
    expect(leer('apps/paila/ui/src/OfficialNames.tsx')).toMatch(/st\.limita && st\.minutes >= LARGO_MIN && ritmoDe\(st\.limita\) \? T\.unosPor\(st\.minutes, ritmoDe\(st\.limita\)!\)/)
  })

  it('la fuente de la que depende es la que más tarda en terminar, no la más lenta por tema', () => {
    const eta = new EtaFuentes()
    const rapida = { nombre: 'Deezer', done: 0, total: 100 }, lenta = { nombre: 'Discogs', done: 0, total: 1000 }
    // a los 0 y a los 60 s: Deezer hizo 75, Discogs 60 (con 1.000 por hacer, Discogs tarda más)
    eta.add(0, [rapida, lenta])
    for (let s = 10; s <= 120; s += 10) eta.add(s * 1000, [{ ...rapida, done: Math.min(99, Math.round(s * 1.25)) }, { ...lenta, done: s }])
    expect(eta.lenta([{ ...rapida, done: 99 }, { ...lenta, done: 120 }])?.nombre).toBe('Discogs')
  })
})

describe('tocar la franja que busca abre el detalle', () => {
  const job: JobState = {
    kind: 'names', label: 'Buscando nombres oficiales', running: true, done: 120, total: 1800, current: 'Sumo - La Rubia Tarada', found: 40, errors: 0,
    startedAt: Date.UTC(2026, 11, 14, 8, 42), finishedAt: null, summary: null, cancelling: false, failed: false, problems: [], waiting: null,
    fuentes: fuentesDe({ musicbrainz: { done: 20, total: 23 }, deezer: { done: 60, total: 600 }, discogs: { done: 40, total: 1176 } }),
  }

  it('cerrado: lo justo y cómo abrirlo; el panel entero se puede tocar', () => {
    const html = renderToStaticMarkup(<JobPanel job={job} unit="búsquedas" />)
    expect(html).toContain('job running abre-detalle')
    expect(texto(html)).toContain('Ver qué está haciendo')
    expect(texto(html)).not.toContain('faltan 1.136')
  })

  it('abierto: cada fuente con cuánto le falta y su ritmo, y desde qué hora busca', () => {
    const t = texto(renderToStaticMarkup(<JobPanel job={job} unit="búsquedas" abierto />))
    expect(t).toContain('Ocultar el detalle')
    expect(t).toMatch(/Discogs .*faltan 1\.136 .*Discogs deja 60 por minuto/)
    expect(t).toMatch(/MusicBrainz .*faltan 3/)
    expect(t).toMatch(/Empezó a las \d\d:\d\d/)
    // y un trabajo que terminó no se abre (no hay nada que mirar en vivo)
    expect(renderToStaticMarkup(<JobPanel job={{ ...job, running: false, finishedAt: job.startedAt + 1000 }} unit="búsquedas" abierto />)).not.toContain('tocable')
  })

  it('el clic en un botón del panel (Cancelar, problemas) no abre ni cierra el detalle', () => {
    expect(leer('apps/paila/ui/src/jobs.tsx')).toMatch(/!\(e\.target as HTMLElement\)\.closest\('button, a, summary, details, input'\)\) setDetalle/)
  })
})
