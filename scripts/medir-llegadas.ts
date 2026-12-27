// Medición del índice de «el mismo archivo» (packages/core/mismo-archivo.ts) con la carpeta de NAPIA adentro de tu música:
// 100.000 temas en la base (solo filas) y 500 llegadas de verdad en el disco, sin fila, esperando en la Bandeja. Mide lo que hace
// la Bandeja con cada una (mirar si es un tema tuyo y guardar lo revisado), mostrar la lista, reemplazar, y cuánto le cuesta al
// escaneo que el índice siga los cambios. Todo en una carpeta temporal, que se borra al terminar.
// Uso (solo en la PC, mide tiempos): node C:/…/fila.mjs --solo <quién> "node scripts/run-ts.mjs scripts/medir-llegadas.ts [temas] [llegadas]"
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Library } from '@paila/core/library'
import { transaction } from '@paila/core/db'
import { findFfprobe } from '@paila/core/probe'
import { carpetasDeMusica, temaDeEsteArchivo } from '@paila/core/mismo-archivo'

const TEMAS = Number(process.argv[2]) || 100_000, LLEGADAS = Number(process.argv[3]) || 500
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-medir-llegadas-'))
const M = path.join(dir, 'M'), lista = path.join(M, 'NAPIA', 'lista')
const medir = async (que: string, fn: () => void | Promise<void>) => { const t = performance.now(); await fn(); console.log(`${((performance.now() - t) / 1000).toFixed(2).padStart(8)} s  ${que}`) }

try {
  fs.mkdirSync(lista, { recursive: true })
  const llegadas = Array.from({ length: LLEGADAS }, (_, i) => path.join(lista, `Artista ${i} - Tema ${i}.mp3`))
  llegadas.forEach((f, i) => fs.writeFileSync(f, 'x'.repeat(1000 + i)))
  const lib = new Library(path.join(dir, 'paila.db'), findFfprobe())
  const raiz = (await lib.addRoot(M, [{ rel: '', kind: 'musica' }])).id
  const alta = lib.db.prepare("INSERT INTO files (root_id, rel_path, size, mtime, kind, ext) VALUES (?, ?, ?, 0, 'musica', 'mp3')")
  transaction(lib.db, () => { for (let i = 0; i < TEMAS; i++) alta.run(raiz, `Artista ${i % 2000}/Disco ${i % 20_000}/Tema ${i}.mp3`, 5_000_000 + i) })
  const rootPath = (id: number) => lib.roots().find((r) => r.id === id)?.path ?? null
  const carpetas = carpetasDeMusica(lib.db, rootPath)
  const mirar = (f: string, aFondo = false) => { if (temaDeEsteArchivo(lib.db, f, { carpetas, aFondo })) throw new Error(`${f} no es un tema tuyo`) }
  const guardar = lib.db.prepare("INSERT INTO inbox_items (path, size, mtime, result, checked_at) VALUES (?, 1, 1, '{}', '') ON CONFLICT (path) DO UPDATE SET size = size + 1")
  console.log(`${TEMAS} temas en la base, ${LLEGADAS} llegadas adentro de tu música`)

  await medir('la primera pregunta (arma el índice)', () => mirar(llegadas[0]))
  await medir(`revisar las ${LLEGADAS}: mirar cada una dos veces y guardar lo revisado`, () => { for (const f of llegadas) { mirar(f); mirar(f, true); guardar.run(f) } })
  await medir(`mostrar la lista de la Bandeja (${LLEGADAS} miradas, sin escribir)`, () => { for (const f of llegadas) mirar(f) })
  const mover = lib.db.prepare("UPDATE files SET rel_path = rel_path || '.flac', size = size + 1 WHERE id = ?")
  await medir(`reemplazar con las ${LLEGADAS}: mirar, cambiar un tema de la biblioteca, mirar`, () => { llegadas.forEach((f, i) => { mirar(f, true); mover.run(i + 1); mirar(f) }) })
  await medir(`un escaneo le cambia el tamaño a ${TEMAS} temas (de a uno)`, () => {
    const u = lib.db.prepare('UPDATE files SET size = size + 1 WHERE id = ?')
    transaction(lib.db, () => { for (let i = 1; i <= TEMAS; i++) u.run(i) })
  })
  await medir('la pregunta siguiente', () => mirar(llegadas[1]))
  await medir('un escaneo suma 20.000 temas nuevos', () => transaction(lib.db, () => { for (let i = 0; i < 20_000; i++) alta.run(raiz, `Nuevos/Tema ${i}.mp3`, 9_000_000 + i) }))
  await medir('la pregunta siguiente', () => mirar(llegadas[2]))
  lib.close()
} finally { fs.rmSync(dir, { recursive: true, force: true }) }
