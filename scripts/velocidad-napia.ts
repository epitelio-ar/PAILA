// La parte de NAPIA del banco de velocidad (scripts/velocidad-banco.ts), sin bajar nada ni conectarse a Soulseek:
// - abrir NAPIA hasta que se ve (con una carpeta de datos vacía: no retoma ninguna bajada ni ve la cuenta);
// - "Saltear lo que ya tenés": leer la copia de la base de PAILA y emparejar una lista de 300 temas (lo que pasa antes de cada bajada);
// - la revisión de calidad de cada tema que llega (core/sockseek/calidad.ts), de a uno como NAPIA, sobre los temas nuevos de la prueba;
// - lo que ya bajó (historial.json de NAPIA, solo lectura): minutos por lista y por tema bajado. Sin nombres de listas ni de temas.
// Lo que necesita la red (si buscar mientras baja frena la bajada, ir primero a los usuarios buenos) no se puede medir acá.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { abrirApp, type App } from './conducir'
import type { Medidor } from './velocidad-medidor'
import { readPailaLibrary, saltearTenes } from '@paila/core/sockseek/yatenes'
import { revisarArchivo } from '@paila/core/sockseek/calidad'
import type { NapiaList } from '@paila/shared/napia'

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))
const mediana = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null }

/** Una lista de `n` temas armada con la base: dos de cada tres los tenés; el tercero, con otro título (no lo tenés). */
export function listaDePrueba(dbFile: string, n: number): NapiaList['tracks'] {
  const db = new DatabaseSync(dbFile, { readOnly: true })
  try {
    const rs = db.prepare("SELECT artist, title, duration FROM files WHERE kind = 'musica' AND artist IS NOT NULL AND title IS NOT NULL AND trashed_at IS NULL ORDER BY id").all() as { artist: string; title: string; duration: number | null }[]
    const paso = Math.max(1, Math.floor(rs.length / n))
    return rs.filter((_, i) => i % paso === 0).slice(0, n).map((r, i) => ({ artist: r.artist, title: i % 3 === 2 ? `${r.title} (versión que no está)` : r.title, album: null, duration: r.duration }))
  } finally { db.close() }
}

/** Lo que dice el historial de NAPIA de las listas bajadas (sin nombres): minutos por lista y por tema que llegó. */
export function historialNapia(archivo: string, desdeDias = 60) {
  let h: { inicio?: string; fin?: string; total?: number; bajados?: number; noEncontrados?: number; descartados?: number; cortada?: boolean }[]
  try { h = JSON.parse(fs.readFileSync(archivo, 'utf8')) } catch { return null }
  const desde = Date.now() - desdeDias * 86_400_000
  const xs = h.filter((x) => x.inicio && x.fin && Date.parse(x.inicio) >= desde).map((x) => ({
    min: (Date.parse(x.fin!) - Date.parse(x.inicio!)) / 60_000, total: x.total ?? 0, bajados: x.bajados ?? 0, noEncontrados: x.noEncontrados ?? 0, descartados: x.descartados ?? 0, cortada: !!x.cortada,
  })).filter((x) => x.min >= 0)
  if (!xs.length) return { listas: 0 }
  const con = xs.filter((x) => x.bajados > 0)
  const r1 = (x: number | null) => (x == null ? null : Math.round(x * 10) / 10)
  return {
    listas: xs.length, dias: desdeDias,
    temasPedidos: xs.reduce((a, x) => a + x.total, 0), temasBajados: xs.reduce((a, x) => a + x.bajados, 0),
    noEncontrados: xs.reduce((a, x) => a + x.noEncontrados, 0), descartados: xs.reduce((a, x) => a + x.descartados, 0), cortadas: xs.filter((x) => x.cortada).length,
    minutosTotales: Math.round(xs.reduce((a, x) => a + x.min, 0)),
    minutosPorListaMediana: r1(mediana(xs.map((x) => x.min))),
    minutosPorTemaBajadoMediana: r1(mediana(con.map((x) => x.min / x.bajados))),
    temasPorHora: r1(con.reduce((a, x) => a + x.bajados, 0) / Math.max(1 / 60, con.reduce((a, x) => a + x.min, 0) / 60)),
  }
}

/** Espera a que el texto de la ventana deje de cambiar 1 s seguido (NAPIA no tiene los ayudantes de PAILA). */
async function textoQuieto(app: App, tope = 60_000) {
  const t0 = Date.now()
  let antes = '', desde = Date.now()
  while (Date.now() - t0 < tope) {
    const t = await app.texto().catch(() => '')
    if (t !== antes) { antes = t; desde = Date.now() } else if (Date.now() - desde >= 1000 && t.length > 20) return desde
    await espera(100)
  }
  return Date.now()
}

export async function medirNapia(m: Medidor, o: { dbFile: string; nuevos: string[]; ffmpeg: string; ffprobe: string; puerto: number; calidad: number; historial: string; log: (s: string) => void }) {
  const res: Record<string, unknown> = {}
  // 1) abrir NAPIA, con una carpeta de datos vacía
  const datos = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-velocidad-napia-'))
  let app: App | null = null
  try {
    res.abrir = await m.etapa('NAPIA: abrir hasta que se ve', async () => {
      const t0 = Date.now()
      app = await abrirApp(datos, { napia: true, puerto: o.puerto })
      return { ms: (await textoQuieto(app)) - t0 }
    }, { pid: () => app?.pid ?? null, extra: (r) => r }).catch((e) => ({ error: (e as Error).message }))
  } finally {
    if (app) { const a = app as App; await a.cerrar().catch(() => a.matar()) }
    fs.rmSync(datos, { recursive: true, force: true })
  }
  // 2) "Saltear lo que ya tenés": leer la base y emparejar una lista
  res.yaTenes = await m.etapa('NAPIA: ¿ya lo tenés? (lista de 300 contra la base)', async () => {
    const lista = listaDePrueba(o.dbFile, 300)
    const t0 = performance.now()
    const lib = readPailaLibrary([o.dbFile])
    const t1 = performance.now()
    const r = saltearTenes(lista, lib)
    const t2 = performance.now()
    return { temasEnLaBase: lib?.length ?? 0, lista: lista.length, tenes: r.tenes.length, faltan: r.faltan.length, leerBaseMs: Math.round(t1 - t0), emparejarMs: Math.round(t2 - t1) }
  }, { extra: (r) => r }).catch((e) => ({ error: (e as Error).message }))
  // 3) la revisión de calidad de lo que llega, de a uno
  const temas = o.nuevos.slice(0, o.calidad)
  if (temas.length) {
    res.calidad = await m.etapa(`NAPIA: revisar la calidad de ${temas.length} temas que "llegan" (de a uno)`, async () => {
      const ms: number[] = []
      for (const f of temas) ms.push((await revisarArchivo(f, 'buena', { ffmpeg: o.ffmpeg, ffprobe: o.ffprobe })).ms)
      return { temas: ms.length, msPorTemaMediana: mediana(ms), msPorTemaMax: Math.max(...ms), totalS: Math.round(ms.reduce((a, b) => a + b, 0) / 100) / 10 }
    }, { extra: (r) => r }).catch((e) => ({ error: (e as Error).message }))
  }
  // 4) lo que ya bajó
  res.historial = historialNapia(o.historial)
  o.log(`  Historial de NAPIA: ${JSON.stringify(res.historial)}`)
  return res
}
