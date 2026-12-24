// NAPIA, «se clava la búsqueda por uno o dos minutos» (el autor, 14/12, Los Gardelitos - Ciudad Oculta): una sola persona tenía el
// disco, sin lugar libre y con 20 en cola. La carpeta entera se quedaba en «0 de 12» sin decir nada (y la buscaba de nuevo como
// «LosGardelitos»), cada tema esperaba en esa cola sin decirlo y al final decía «no se pudo conectar». Ahora cada paso dice en qué
// está y el final dice la verdad. Sin reloj ni red.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { Progress } from '@paila/core/sockseek/progress'
import { bajarCarpetaEntera, faseDeCorrida } from '@paila/core/sockseek/disco-correr'
import { subAnuncio } from '../apps/napia/ui/src/anuncio'
import type { FaseCarpeta, IntentoCarpeta, TrackProgress } from '@paila/shared/napia'

const ev = (type: string, data: Record<string, unknown>) => JSON.stringify({ type, data })
const tema = (x: Partial<TrackProgress>): TrackProgress => ({ artist: 'Los Gardelitos', title: 'Puño y Letra', state: 'espera', percent: null, detail: null, path: null, format: null, ...x })
const enCola = { ext: 'flac', peso: 27_779_623, duracion: 217, kbps: null, hz: 44100, bits: 16, libre: false, velocidad: 753_120, cola: 20, duda: null }

describe('cuando el único que lo tiene lo tiene en cola', () => {
  it('todos los intentos vencidos en la cola: lo dice así, no «no se pudo conectar»', () => {
    const p = new Progress([{ artist: 'Los Gardelitos', title: 'Puño y Letra' }])
    for (const f of ['a.flac', 'b.flac']) p.stdout(ev('download_failed', { artist: 'Los Gardelitos', title: 'Puño y Letra', username: 'uno', filename: f, error: 'Soulseek.StaleDownloadException', message: 'stale' }))
    p.stdout(ev('track_state', { artist: 'Los Gardelitos', title: 'Puño y Letra', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' }))
    expect(p.tracks[0].state).toBe('fallo')
    expect(p.tracks[0].detail).toMatch(/quien lo tiene no empezó a mandarlo: tiene gente en cola/)
    expect(p.tracks[0].detail).not.toMatch(/conectar/)
  })
  it('si alguno no se pudo conectar, sigue diciendo «no se pudo conectar»', () => {
    const p = new Progress([{ artist: 'A', title: 'B' }])
    p.stdout(ev('download_failed', { artist: 'A', title: 'B', username: 'uno', filename: 'a', error: 'Soulseek.StaleDownloadException', message: '' }))
    p.stdout(ev('download_failed', { artist: 'A', title: 'B', username: 'dos', filename: 'b', error: 'Soulseek.ConnectionException', message: 'Failed to establish a direct or indirect transfer connection' }))
    p.stdout(ev('track_state', { artist: 'A', title: 'B', terminalOutcome: 'Failed', failureReason: 'AllDownloadsFailed' }))
    expect(p.tracks[0].detail).toMatch(/no se pudo conectar/)
  })
  it('mientras espera sin un byte, el tema dice en qué está', () => {
    expect(subAnuncio(tema({ state: 'bajando', percent: 0, bytes: 0, anuncio: enCola }))).toBe('En la cola de quien lo tiene (20 antes): todavía no empezó a mandarlo')
    expect(subAnuncio(tema({ state: 'bajando', percent: 0, bytes: 0, anuncio: enCola, notaAnticipada: 'A' }))).toBe('FLAC · se espera nota A · en la cola de quien lo tiene (20 antes): todavía no empezó a mandarlo')
    expect(subAnuncio(tema({ state: 'bajando', percent: 0, bytes: 0, anuncio: { ...enCola, libre: true, cola: 0 } }))).toBe('Conectando con quien lo tiene')
    expect(subAnuncio(tema({ state: 'bajando', percent: 3, bytes: 900_000, anuncio: enCola }))).toBe('')
  })
})

describe('la carpeta entera dice en qué está', () => {
  it('buscando, esperando turno, en la cola, bajando', () => {
    expect(faseDeCorrida(null, 'Los Gardelitos', false)).toEqual({ tipo: 'buscando', artista: 'Los Gardelitos', otroNombre: false })
    expect(faseDeCorrida({ tracks: [], problem: { kind: 'pausaBusquedas', text: '' } }, 'X', false)).toEqual({ tipo: 'turno' })
    expect(faseDeCorrida({ tracks: [tema({ state: 'bajando', percent: 0, bytes: 0, anuncio: enCola })], problem: null }, 'X', false)).toEqual({ tipo: 'enCola', cola: 20, archivos: 1 })
    const b = [tema({ state: 'bajando', bytes: 50, total: 100 }), tema({ state: 'bajando', bytes: 25, total: 100 }), tema({ state: 'bajando', bytes: 0, total: 100 })]
    // sin saber cuántos archivos tiene la carpeta: el porcentaje es de lo que llega ahora, y dice por qué archivo va (tests/napia-disco-avance.test.ts)
    expect(faseDeCorrida({ tracks: b, problem: null }, 'X', false)).toEqual({ tipo: 'bajando', archivos: 2, porcentaje: 38, va: 1, de: null })
  })

  it('la encontró pero no llegó nada: no la busca de nuevo con otro nombre, y al terminar no queda ninguna fase', async () => {
    const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-clava-'))
    const nombres: string[] = [], fases: (FaseCarpeta | null | undefined)[] = []
    const list = { name: 'Los Gardelitos - Ciudad Oculta', source: 'MusicBrainz', skipped: [], tracks: [{ artist: 'Los Gardelitos', title: 'Puño y Letra', album: 'Ciudad Oculta', duration: 217 }],
      disco: { artista: 'Los Gardelitos', titulo: 'Ciudad Oculta', edicion: { fuente: 'musicbrainz' as const, id: 'g-1', artista: 'Los Gardelitos', titulo: 'Ciudad Oculta', anio: '2005', pais: 'AR', formato: 'CD', temas: 1, tipo: 'Album' } } }
    let ultimo: IntentoCarpeta | null = null
    const r = await bajarCarpetaEntera(list, {
      datos, carpeta: path.join(datos, 'salida'),
      correr: (csv, _trabajo, _indice, avance) => {
        nombres.push(fs.readFileSync(csv, 'utf8').split(/\r?\n/)[1].split(',')[0])
        // la encontró: un archivo en la cola de quien la tiene, que nunca empezó
        avance?.({ tracks: [tema({ state: 'bajando', percent: 0, bytes: 0, fuente: 'uno', anuncio: enCola })], problem: null })
        return { done: Promise.resolve({ cancelled: false }), cancel: async () => {} }
      },
      onCambio: (i) => { fases.push(i.fase); ultimo = i },
    })
    expect(nombres).toEqual(['Los Gardelitos']) // no «LosGardelitos»: era la misma cola
    expect(fases).toContainEqual({ tipo: 'buscando', artista: 'Los Gardelitos', otroNombre: false })
    expect(fases).toContainEqual({ tipo: 'enCola', cola: 20, archivos: 1 })
    expect(ultimo!.fase).toBeUndefined()
    expect(r.llegaron).toBe(0)
    fs.rmSync(datos, { recursive: true, force: true })
  })

  it('si no la encontró nadie, sí prueba con el otro nombre (y lo dice)', async () => {
    const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-clava-'))
    const nombres: string[] = [], fases: (FaseCarpeta | null | undefined)[] = []
    const list = { name: 'Los Gardelitos - Ciudad Oculta', source: 'MusicBrainz', skipped: [], tracks: [{ artist: 'Los Gardelitos', title: 'Puño y Letra', album: 'Ciudad Oculta', duration: 217 }],
      disco: { artista: 'Los Gardelitos', titulo: 'Ciudad Oculta', edicion: { fuente: 'musicbrainz' as const, id: 'g-1', artista: 'Los Gardelitos', titulo: 'Ciudad Oculta', anio: '2005', pais: 'AR', formato: 'CD', temas: 1, tipo: 'Album' } } }
    await bajarCarpetaEntera(list, {
      datos, carpeta: path.join(datos, 'salida'),
      correr: (csv) => { nombres.push(fs.readFileSync(csv, 'utf8').split(/\r?\n/)[1].split(',')[0]); return { done: Promise.resolve({ cancelled: false }), cancel: async () => {} } },
      onCambio: (i) => fases.push(i.fase),
    })
    expect(nombres).toEqual(['Los Gardelitos', 'LosGardelitos'])
    expect(fases).toContainEqual({ tipo: 'buscando', artista: 'LosGardelitos', otroNombre: true })
    fs.rmSync(datos, { recursive: true, force: true })
  })
})
