// Duplicados al azar (revisión del 27/12): grupos que se pisan, se parten, se juntan, copias que llegan y se van, y una persona que elige,
// destilda, deja para después, suma y aplica en cualquier orden, con los mismos clics de la pantalla. Después de cada paso, siempre:
//   1. nunca va a la papelera (ni se propone, ni se tilda) algo que lo último que ella dijo es que se quede, o que decide después;
//      Y tocar cuál se queda (la misma de nuevo, otra, o en una carta) no cambia lo que dijo de una que no tocó, salvo la que antes se quedaba;
//   2. ninguna copia se va sin que se quede la suya: está, no se va también, y sigue siendo su par. Salvo «Borrar todas»;
//   3. la pantalla, la lista de Aplicar, la columna y el Inicio, y lo que suma «Ordenar todo» dicen lo mismo.
// Lo que ella dijo se lleva acá aparte, con lo que mandó cada clic: no se le pregunta al código que se prueba. Semillas fijas.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { paraAplicar } from '@paila/core/aplicar'
import { Changes } from '@paila/core/changes'
import { openDb, type Db } from '@paila/core/db'
import { repetidos } from '@paila/core/estado-grupos'
import { dejarComoEsta } from '@paila/core/estado-dejar'
import { dejadosRepetidos } from '@paila/core/identidad/base'
import { Organizer } from '@paila/core/organizer'
import { decidirDespues, decir } from '@paila/core/repetidos-dicho'
import { guardarRepetidos, repetidosAlDia, sumarRepetidos } from '@paila/core/repetidos-guardados'
import { armarRepetidos, decidir } from '@paila/core/revision-armar'
import type { Dicho, DupGroup, GrupoAlDia } from '@paila/shared/types'
import { TODAS, alElegir, alTildar, claveGrupo, eleccionDe, planDeDuplicados } from '../apps/paila/ui/src/duplicadosElegir'

let dir: string, db: Db, changes: Changes, organizer: Organizer
const TEMAS = 9, PASOS = 45, CORRIDAS = Number(process.env.PAILA_AZAR ?? 60)
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-azar-')); db = openDb(path.join(dir, 'paila.db'))
  db.exec("INSERT INTO volumes (id, serial, last_mount) VALUES (1, 'X', 'C:/'); INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', 'x')")
  for (let id = 1; id <= TEMAS; id++) db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext) VALUES (?, 1, ?, 1000, 1000, 'musica', 'mp3')").run(id, `${id}.mp3`)
  changes = new Changes(db, () => null, 'x', path.join(dir, 'r')); organizer = new Organizer(db, () => null)
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })
const limpiar = () => db.exec("UPDATE files SET missing_at = NULL, trashed_at = NULL; DELETE FROM propuestas; DELETE FROM dejar_como_esta; DELETE FROM resultados; DELETE FROM settings WHERE key LIKE 'repetidos.%'")

/** Un azar que se puede repetir (mulberry32). */
function azar(semilla: number) {
  const r = () => { semilla = (semilla + 0x6d2b79f5) | 0; let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const uno = <T>(l: readonly T[]) => l[Math.floor(r() * l.length)]
  return { r, uno, varios: <T>(l: readonly T[], n: number) => [...l].map((x) => [r(), x] as const).sort((a, b) => a[0] - b[0]).slice(0, n).map((x) => x[1]) }
}
const grupo = (level: DupGroup['level'], ids: number[]): DupGroup => ({ level, keep: level === 'exact' || level === 'quality' ? ids[0] : null, label: '', why: 'x', warning: null, similarity: null, ...(level === 'probable' ? { decidir: true } : {}),
  items: ids.map((id) => ({ id, rel: `${id}.mp3`, ext: 'mp3', size: 1000, kbps: 320, duration: 200, grade: 'A', kind: 'musica', tagged: true, artist: null, title: null, playlists: [] })) })

function correr(semilla: number) {
  const z = azar(semilla), hecho: string[] = [], palabra = new Map<number, Dicho | 'dejada' | 'cambio'>(), despues = new Set<number>()
  let grupos: DupGroup[] = []
  const estan = () => new Set((db.prepare('SELECT id FROM files WHERE missing_at IS NULL AND trashed_at IS NULL').all() as { id: number }[]).map((x) => x.id))
  const hoy = () => repetidosAlDia(db)?.grupos ?? []
  const lista = () => paraAplicar(db, changes).filter((p) => p.field === 'papelera').map((p) => p.fileId).sort((a, b) => a - b)
  const plan = () => { const gs = hoy(); return planDeDuplicados(gs, { ...eleccionDe(gs), ocultos: new Set() }, paraAplicar(db, changes)) }
  const orden = (l: Iterable<number>) => [...l].sort((a, b) => a - b)
  const anota = (id: number, que: Dicho | 'dejada' | null) => { despues.delete(id); if (que) palabra.set(id, que); else palabra.delete(id) }
  /** Las que destildó y no está tocando: elegir cuál se queda no las puede mandar. */
  const destildadas = (ids: number[], toca: number | null) => ids.filter((id) => id !== toca && palabra.get(id) === 'deja')
  const elegir = (g: GrupoAlDia, id: number | null) => {
    const ids = g.items.map((i) => i.id), c = alElegir(g, id), siguen = id === TODAS ? [] : destildadas(ids, id), van = g.van.map((v) => v.id); hecho.push(`elegir ${JSON.stringify(c)}`); dice(c)
    const hay = new Set(plan().ids)
    if (siguen.some((x) => hay.has(x) || palabra.get(x) !== 'deja')) throw new Error(`semilla ${semilla}: tocar la ${id} volvió a mandar una destildada ${siguen}\n${hecho.join('\n')}`)
    if (id && id === g.queda && g.elegida && !g.despues && !g.espera) expect(orden(hay).filter((x) => ids.includes(x)), hecho.join('\n')).toEqual(expect.arrayContaining(orden(van)))
  }
  const dice = (cosas: [number, Dicho | null][]) => { decir(db, cosas); for (const [id, que] of cosas) anota(id, que) }

  const mirar = () => {
    const gs = hoy(), p = plan(), c = repetidos(gs, dejadosRepetidos(db)), vivos = estan(), van = new Map(p.items), enLista = lista()
    const mal = (que: string, x: unknown) => { throw new Error(`semilla ${semilla}: ${que} ${JSON.stringify(x)}\n${hecho.join('\n')}\nhoy: ${JSON.stringify(gs.map((g) => ({ n: g.level, ids: g.items.map((i) => i.id), queda: g.queda, van: g.van })))} lista ${enLista}`) }
    for (const id of [...enLista, ...van.keys()]) if (despues.has(id) || ['queda', 'deja', 'dejada', 'cambio'].includes(palabra.get(id) ?? '')) mal(`va la ${id} y dijo`, palabra.get(id))
    for (const g of gs) if (g.queda && palabra.get(g.queda) === 'cambio' && (g.elegida || !despues.has(g.queda))) mal('sigue como elegida y cambió', g.queda)
    for (const [id, por] of van) {
      if (!vivos.has(id)) mal('va una que no está', id)
      if (por == null) { if (palabra.get(id) !== 'todas') mal('se borra sin que lo pida', id) }
      else if (!vivos.has(por) || van.has(por)) mal(`la ${id} va por una que no se queda`, por)
      else if (!grupos.some((g) => [id, por].every((x) => g.items.some((i) => i.id === x)))) mal(`la ${id} va por una que no es su par`, por)
    }
    // un grupo de copias entero a la papelera: solo si cada una tiene la suya en otro lado, y nunca porque PAILA lo propuso
    const copias = c.filas!.flatMap((f) => f.ids)
    if (c.n !== p.contadas) mal('columna e Inicio contra la pantalla', [c.n, p.contadas])
    if (enLista.some((id) => !copias.includes(id))) mal('en la lista y no en la columna', enLista)
    if (copias.some((id) => !van.has(id))) mal('en la columna y no tildada', copias)
    const solas = gs.flatMap((g) => g.van).filter((v) => v.ya === 'sola').map((v) => v.id)
    if (`${orden(new Set([...enLista, ...solas]))}` !== `${orden(copias)}`) mal('lista más lo que suma Ordenar', { enLista, solas, copias })
  }

  const buscar = () => {
    const vivos = [...estan()]
    const nuevo = () => { const l = z.varios(vivos, 2 + Math.floor(z.r() * 3)); return l.length > 1 ? grupo(z.uno(['exact', 'exact', 'quality', 'probable', 'version'] as const), l) : null }
    const cambia = grupos.flatMap((g) => {
      const ids = g.items.map((i) => i.id).filter((id) => vivos.includes(id)), q = z.r()
      if (ids.length < 2 || q < 0.15) return []
      if (q < 0.3 && ids.length > 3) return [grupo(g.level, ids.slice(0, 2)), grupo(g.level, ids.slice(2))] // se parte
      if (q < 0.45) return [grupo(g.level, [...new Set([...ids, z.uno(vivos)])])] // llega una
      if (q < 0.55) return [grupo(g.level, z.varios(ids, ids.length))] // PAILA recomienda otra
      if (q < 0.6) { const con = z.uno(grupos).items.map((i) => i.id).filter((id) => vivos.includes(id)); return [grupo(g.level, [...new Set([...ids, ...con])])] } // se juntan
      return [grupo(g.level, ids)]
    })
    grupos = z.varios([...cambia, ...(z.r() < 0.6 || !cambia.length ? [nuevo(), nuevo()] : [])].filter((g) => g != null), 5)
    guardarRepetidos(db, grupos); hecho.push(`buscar ${grupos.map((g) => `${g.level}[${g.items.map((i) => i.id)}]`).join(' ')}`)
  }
  const pasos: (() => void)[] = [
    buscar, buscar,
    ...[1, 2, 3].map(() => () => { const g = z.uno(hoy()); if (!g) return; elegir(g, z.r() < 0.12 ? TODAS : z.r() < 0.12 ? null : z.uno(g.items).id) }),
    ...[1, 2].map(() => () => { const g = z.uno(hoy().filter((x) => x.queda)); if (g) elegir(g, g.queda) }), // tocar de nuevo la que ya se queda
    ...[1, 2].map(() => () => { // destildar o tildar una: solo donde la pantalla muestra el tilde
      const gs = hoy(), g = z.uno(gs); if (!g || g.queda == null) return
      const i = z.uno(g.items).id; if (i === g.queda) return
      const c = alTildar(g, g.queda, eleccionDe(gs).sobran.get(claveGrupo(g))!, i, z.r() < 0.4); hecho.push(`tildar ${JSON.stringify(c)}`); dice(c)
    }),
    () => { // «Decidir después», y ya no
      const g = z.uno(hoy()); if (!g || g.level === 'version') return
      const ids = g.items.map((i) => i.id); hecho.push(`despues ${!g.despues} ${ids}`); decidirDespues(db, ids, !g.despues)
      for (const id of ids) if (g.despues) despues.delete(id); else despues.add(id) // al sacarlo vuelve a valer lo que había elegido
    },
    () => { if (z.r() > 0.3) return; const g = z.uno(hoy()); if (!g) return; const ids = g.items.map((i) => i.id); hecho.push(`dejar ${ids}`); dejarComoEsta(db, 'repetidos', ids); for (const id of ids) anota(id, 'dejada') },
    ...[1, 2].map(() => () => { // «Sumar» no cambia nada de lo que se ve: solo lo pone en la lista
      const antes = plan(), que = JSON.stringify(eleccionDe(hoy()).keep.size); hecho.push(`sumar ${JSON.stringify(antes.items)}`)
      sumarRepetidos(db, antes.items, hoy().flatMap((g) => g.items.map((i) => i.id)))
      expect([orden(plan().ids), lista(), plan().cambia, JSON.stringify(eleccionDe(hoy()).keep.size)], hecho.join('\n')).toEqual([orden(antes.ids), orden(antes.ids), 0, que])
    }),
    ...[1, 2].map(() => () => {
      const antes = repetidos(hoy(), dejadosRepetidos(db)); hecho.push('ordenar todo'); armarRepetidos(db)
      expect([lista().length, repetidos(hoy(), dejadosRepetidos(db)).n], hecho.join('\n')).toEqual([antes.n, antes.n])
    }),
    () => { // una carta de Ordenar todo
      const g = hoy().find((x) => x.espera && z.r() < 0.5); if (!g) return
      const ids = g.items.map((i) => i.id), quedaId = z.uno(ids), van = g.falta && quedaId === g.propuesto ? g.falta : ids; hecho.push(`carta ${ids}: queda ${quedaId}`)
      decidir({ db, changes, organizer }, `par|${ids}`, { quedaId }, false)
      const siguen = [quedaId, ...destildadas(ids, quedaId), ...(g.queda ? ids.filter((id) => id !== g.queda && ['queda', 'cambio'].includes(palabra.get(id) ?? '')) : [])]
      for (const id of van) if (!siguen.includes(id)) anota(id, 'va')
      for (const id of siguen) if (palabra.get(id) === 'cambio') anota(id, 'deja')
      anota(quedaId, 'queda')
      expect(van.filter((id) => !siguen.includes(id) && !lista().includes(id)), hecho.join('\n')).toEqual([])
    },
    () => { const id = z.uno([...estan()]); if (id && z.r() < 0.5) { hecho.push(`se va ${id}`); db.prepare("UPDATE files SET missing_at = 'x' WHERE id = ?").run(id) } },
    () => { // un archivo se corta por afuera, y se busca de nuevo
      const id = z.uno([...estan()]); if (!id || z.r() < 0.5) return
      hecho.push(`cambia ${id}`); db.prepare('UPDATE files SET size = size + 1 WHERE id = ?').run(id); if (palabra.get(id) === 'queda') palabra.set(id, 'cambio')
      guardarRepetidos(db, grupos)
    },
    () => { hecho.push('vuelven'); db.exec('UPDATE files SET missing_at = NULL WHERE trashed_at IS NULL') },
    () => { // aplicar: lo de la lista se fue
      if (z.r() > 0.3) return
      const van = lista(); hecho.push(`aplicar ${van}`)
      for (const id of van) { db.prepare("UPDATE files SET trashed_at = 'x' WHERE id = ?").run(id); db.prepare('DELETE FROM propuestas WHERE file_id = ?').run(id) }
      if (z.r() < 0.5) db.exec('UPDATE files SET trashed_at = NULL') // y lo deshace
    },
  ]
  buscar(); mirar()
  for (let n = 0; n < PASOS; n++) { z.uno(pasos)(); mirar() }
}

describe('Duplicados, con grupos y decisiones al azar', () => {
  it(`${CORRIDAS} historias distintas: nunca se va lo que dijo que se queda, ninguna copia se va sin la suya, y todos los números dicen lo mismo`, () => {
    for (let s = 1; s <= CORRIDAS; s++) { limpiar(); correr(s) }
  }, Math.max(60_000, CORRIDAS * 500))
})
