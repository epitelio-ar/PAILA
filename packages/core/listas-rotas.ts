// Las listas .m3u y .m3u8 de tus carpetas de música y qué temas tuyos nombran: con esto la pantalla avisa, antes de aplicar, cuáles van a
// dejar de encontrar temas (shared/listas-rotas.ts hace la cuenta). Solo lee: PAILA no modifica las listas de la persona.
// Recorrer las carpetas es lo caro: se hace de a poco, sin trabar la ventana, y queda guardado mientras no se aplique nada ni cambien los
// discos (a lo sumo 10 minutos). Qué tema es cada renglón sale de la base. Tests: tests/listas-rotas.test.ts.
import fsp from 'node:fs/promises'
import path from 'node:path'
import { kindFor, type Rule } from './collections'
import { visible, type Db } from './db'
import { isSystemDir, toAbs } from './files'
import { parseM3u } from './listparse'
import { guardarPorMarcaLuego } from './marca-base'
import type { ListaDeMusica } from '@paila/shared/listas-rotas'

export interface RaizDeListas { id: number; path: string; available: boolean; rules: Rule[] }
/** Una lista como está escrita: los renglones con la ruta entera ya armada. */
interface Leida { rootId: number; rel: string; lineas: { abs: string; completa: boolean }[] }

/** Más grande que esto no es una lista de temas. */
const TOPE = 5 * 1024 * 1024
const ESPERA = 10 * 60_000
const clave = (abs: string) => path.normalize(abs).normalize('NFC').toLowerCase()

/** Los reproductores viejos las escriben con el alfabeto de Windows y no en UTF-8: leída mal, «Canción» no se encontraba. */
function texto(b: Buffer): string {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { return new TextDecoder('windows-1252').decode(b) }
}

/** Un renglón de una lista, como ruta entera de esta compu; null si no es un archivo (una radio de internet). */
function ruta(dir: string, linea: string): { abs: string; completa: boolean } | null {
  if (/^[a-z][a-z0-9+.-]+:\/\//i.test(linea)) return null
  const completa = path.isAbsolute(linea)
  return { abs: path.resolve(dir, path.sep === '/' ? linea.replace(/\\/g, '/') : linea), completa }
}

/** Las listas de las carpetas de música. No entra en samples, proyectos ni lo excluido: PAILA ahí no mueve nada. */
export async function leerListas(raices: RaizDeListas[]): Promise<Leida[]> {
  const out: Leida[] = []
  for (const r of raices) {
    if (!r.available) continue
    const pila = ['']
    while (pila.length) {
      const dir = pila.pop()!, hijos = await fsp.readdir(dir ? toAbs(r.path, dir) : r.path, { withFileTypes: true }).catch(() => [])
      for (const e of hijos) {
        const rel = dir ? `${dir}/${e.name}` : e.name
        if (e.isDirectory()) { if (!isSystemDir(e.name) && !['excluir', 'produccion', 'proyectos'].includes(kindFor(rel, r.rules))) pila.push(rel); continue }
        if (!e.isFile() || !/\.m3u8?$/i.test(e.name) || e.name.startsWith('._')) continue
        const abs = toAbs(r.path, rel)
        const b = await fsp.stat(abs).then((s) => (s.size > TOPE ? null : fsp.readFile(abs))).catch(() => null) // la borraron recién, o no se deja leer
        if (!b) continue
        let entradas: { path: string | null }[] = []
        try { entradas = parseM3u(texto(b)).entries } catch { continue } // un «file:» con un % suelto
        out.push({ rootId: r.id, rel, lineas: entradas.flatMap((x) => (x.path && ruta(path.dirname(abs), x.path)) || []) })
      }
    }
  }
  return out
}

/** Qué temas de tu música nombra cada lista. */
export function conSusTemas(db: Db, leidas: Leida[], raices: RaizDeListas[]): ListaDeMusica[] {
  if (!leidas.length) return []
  const busca = new Set(leidas.flatMap((l) => l.lineas.map((x) => clave(x.abs)))), dir = new Map(raices.map((r) => [r.id, r.path]))
  const tema = new Map<string, { fileId: number; rootId: number; rel: string }>(), vecinos = new Map<string, number>()
  for (const f of db.prepare(`SELECT id AS fileId, root_id AS rootId, rel_path AS rel, kind = 'musica' AND error IS NULL AS cuenta FROM files WHERE ${visible()}`).iterate() as Iterable<{ fileId: number; rootId: number; rel: string; cuenta: number }>) {
    const raiz = dir.get(f.rootId); if (!raiz) continue
    const k = clave(toAbs(raiz, f.rel)); if (busca.has(k)) tema.set(k, { fileId: f.fileId, rootId: f.rootId, rel: f.rel })
    if (f.cuenta) { const v = `${f.rootId}|${path.posix.dirname(f.rel)}`; vecinos.set(v, (vecinos.get(v) ?? 0) + 1) }
  }
  return leidas.map((l) => ({
    rootId: l.rootId, rel: l.rel, nombre: path.posix.basename(l.rel), total: l.lineas.length, vecinos: vecinos.get(`${l.rootId}|${path.posix.dirname(l.rel)}`) ?? 0,
    temas: l.lineas.flatMap((x) => { const t = tema.get(clave(x.abs)); return t ? [{ ...t, completa: x.completa }] : [] }),
  }))
}

/** Lo mismo, guardado: las carpetas se recorren de nuevo solo si se aplicó o deshizo algo, cambiaron los discos o pasaron 10 minutos. */
export function listasGuardadas(db: Db, raices: () => RaizDeListas[], ahora: () => number = Date.now): () => Promise<ListaDeMusica[]> {
  let g: { firma: string; at: number; leidas: Promise<Leida[]> } | null = null
  const firma = () => {
    const m = db.prepare('SELECT (SELECT COUNT(*) FROM moves_log) AS n, (SELECT COUNT(*) FROM moves_log WHERE undone_at IS NOT NULL) AS d').get() as { n: number; d: number }
    return `${m.n}|${m.d}|${raices().map((r) => `${r.id}${r.available ? '+' : '-'}${r.path}`).join('|')}`
  }
  return guardarPorMarcaLuego(db, async () => {
    const f = firma()
    if (!g || g.firma !== f || ahora() - g.at >= ESPERA) {
      const nuevo = g = { firma: f, at: ahora(), leidas: leerListas(raices()) }
      nuevo.leidas.catch(() => { if (g === nuevo) g = null })
    }
    return conSusTemas(db, await g.leidas, raices())
  }, { vigencia: ESPERA, ahora })
}
