// Escaneo incremental de la biblioteca: recorre las carpetas, lee formato y tags de lo nuevo o modificado, y nunca borra
// nada: lo que no aparece queda "desaparecido" y se reconecta solo si vuelve (movido o renombrado). Entra a todas las carpetas,
// también a la que vigila la Bandeja: ahí reconoce lo que ya era tuyo y deja afuera solo lo nuevo, que espera en la Bandeja
// (core/llegada.ts: la regla es una sola). Primero se resuelve toda la biblioteca; recién después se mira si alguna llegada es un
// tema tuyo movido a mano (core/scan-llegadas.ts). Lo de un canasto (`usados`, `no-sirvió`, `descartados`) no recibe ninguna fila.
// Cuándo un archivo sin fila es un tema desaparecido lo dice core/mismo-tema.ts, y lo aplica core/scan-reconectar.ts.
import path from 'node:path'
import fs from 'node:fs'
import type { ScanStatus } from '@paila/shared/types'
import { listed, transaction } from './db'
import { kindFor } from './collections'
import { walkAudio } from './files'
import { probe, type ProbeResult } from './probe'
import { COLUMNAS_LEIDAS, valoresLeidos } from './leer-a-la-base'
import { DE_BLOQUES } from './bloques'
import { corregirLeido } from './lugares'
import { SinAvance } from './sinavance'
import { NoAhora } from './sonda'
import type { Library } from './library'
import { anotadorDeVistos } from './vistos'
import { syncArchives, type FoundArchive } from './archives'
import { cant, num, textos } from '@paila/shared/idioma'
import { errorLegible } from './analysis/errores.textos'
import { clave, reglaDelEscaneo } from './llegada'
import { reconectarLlegadas } from './scan-llegadas'
import { anotarMudanzas, mudarPorVersion, reconectarAlLeer, type Encontrado, type Fila } from './scan-reconectar'
import { mismaVersion } from './fecha-archivo'

// Lo que se ve mientras escanea y cómo terminó (solo se muestra: lo que se compara va en `status.outcome`).
const T = textos({
  buscando: { es: 'Buscando archivos…', en: 'Looking for files…' },
  noEncontrado: {
    es: (p: string, label: string | null) => `No se encontró ${p}${label ? ` (${label})` : ''}. ¿Está conectado el disco? Sus temas quedan guardados.`,
    en: (p: string, label: string | null) => `Couldn't find ${p}${label ? ` (${label})` : ''}. Is the drive connected? Its tracks stay saved.`,
  },
  leyendo: { es: 'Leyendo formato y tags…', en: 'Reading format and tags…' },
  comparando: { es: 'Comparando el sonido de lo que cambió de lugar…', en: 'Comparing the sound of what was moved…' },
  sinCambios: { es: 'Sin cambios', en: 'No changes' },
  comprimidos: { es: 'Mirando adentro de los ZIP y RAR…', en: 'Looking inside the ZIP and RAR files…' },
  comprimidosError: { es: (m: string) => `No se pudieron revisar los ZIP y RAR: ${m}`, en: (m: string) => `Couldn't check the ZIP and RAR files: ${m}` },
  reconectados: { es: (n: number) => (n === 1 ? '1 reconectado (estaba movido o renombrado)' : `${num(n)} reconectados (estaban movidos o renombrados)`), en: (n: number) => `${num(n)} reconnected (${n === 1 ? 'it' : 'they'} had been moved or renamed)` },
  desaparecidos: {
    es: (n: number) => (n === 1 ? '1 no se encontró: queda como desaparecido, en sus playlists' : `${num(n)} no se encontraron: quedan como desaparecidos, con sus playlists`),
    en: (n: number) => `${num(n)} not found: ${n === 1 ? 'it stays as missing, in its' : 'they stay as missing, with their'} playlists`,
  },
  ilegibles: {
    es: 'hubo carpetas que no se pudieron leer: ahí no se marcó nada como desaparecido',
    en: "some folders couldn't be read: nothing in them was marked as missing",
  },
  aDestiempo: {
    es: (n: number, uno: string) => `${n === 1 ? `«${uno}» no se pudo leer a tiempo` : `${num(n)} archivos no se pudieron leer a tiempo (entre ellos «${uno}»)`}: el archivo o el disco dejó de responder. PAILA vuelve a probar en el próximo escaneo.`,
    en: (n: number, uno: string) => `${n === 1 ? `«${uno}»` : `${num(n)} files (one of them «${uno}»)`} couldn't be read in time: the file or the drive stopped responding. PAILA tries again on the next scan.`,
  },
  paraDespues: {
    es: (n: number, uno: string, porque: string) => `${n === 1 ? `«${uno}» no se pudo leer en este escaneo: ${porque}` : `${num(n)} archivos no se pudieron leer en este escaneo (entre ellos «${uno}»: ${porque})`}. PAILA vuelve a probar en el próximo.`,
    en: (n: number, uno: string, porque: string) => `${n === 1 ? `«${uno}» couldn't be read in this scan: ${porque}` : `${num(n)} files couldn't be read in this scan (one of them «${uno}»: ${porque})`}. PAILA tries again on the next one.`,
  },
  detenido: {
    // `n`: los que quedaron guardados (no los leídos: lo que esperaba a comparar el sonido se guarda al resolverse)
    es: (n: number, de: number) => `Escaneo detenido: ${num(n)} de ${num(de)} guardados (el resto, en el próximo escaneo)`,
    en: (n: number, de: number) => `Scan stopped: ${num(n)} of ${num(de)} saved (the rest, on the next scan)`,
  },
  listo: { es: (n: number) => `Último escaneo: ${cant(n, 'archivo nuevo o modificado', 'archivos nuevos o modificados')}`, en: (n: number) => `Last scan: ${cant(n, 'new or changed file', 'new or changed files')}` },
  listoSinCambios: { es: 'Último escaneo: no había cambios', en: 'Last scan: there were no changes' },
  error: { es: (m: string) => `Error: ${m}`, en: (m: string) => `Error: ${m}` },
})

/** El escaneo en sí (ya con el candado de operaciones tomado): recorre las carpetas, lee lo nuevo y marca lo que falta. */
export async function scanLibrary(lib: Library, ffprobe: string, concurrency: number): Promise<ScanStatus> {
  lib.begin('scan', T.buscando)

  try {
    const known = new Map<string, Fila>()
    // El mismo lugar sin mirar mayúsculas ni la forma de los acentos (null: más de una fila). La Bandeja decide «es un tema tuyo»
    // por el archivo, no por el texto de la ruta (core/mismo-archivo.ts); acá es la misma pregunta: una carpeta renombrada solo en
    // mayúsculas no deja a sus temas sin fila (quedaban desaparecidos, y la Bandeja no los tomaba porque para ella eran tuyos).
    const porLugar = new Map<string, Fila | null>()
    // con los desaparecidos: si vuelven a aparecer, se reconectan
    for (const r of lib.db.prepare(`SELECT id, root_id, rel_path, size, mtime, duration, missing_at FROM files WHERE ${listed()}`).all() as Fila[]) {
      known.set(`${r.root_id}|${r.rel_path}`, r)
      const c = `${r.root_id}|${clave(r.rel_path)}`
      porLugar.set(c, porLugar.has(c) ? null : r)
    }
    // Rutas que ya son de una fila que no se lista (la papelera, una carpeta excluida). La ruta es única en la base: reconectar ahí a
    // otro tema rompía el escaneo entero, cada vez. El archivo que aparece en ese lugar se anota en esa fila, como siempre.
    const ocupadas = new Set((lib.db.prepare(`SELECT root_id AS r, rel_path AS p FROM files WHERE NOT (${listed()})`).all() as { r: number; p: string }[]).map((x) => `${x.r}|${x.p}`))
    const seen = new Set<string>()
    const todo: Encontrado[] = []
    const sueltos: Encontrado[] = [] // sin fila con ese texto exacto: se resuelven al terminar de recorrer
    const llegadas: Encontrado[] = [] // esperan en la Bandeja (core/llegada.ts): no se suman
    const regla = reglaDelEscaneo(lib.db, lib.roots())
    const zips = new Set((lib.db.prepare('SELECT root_id AS r, rel_path AS p FROM archives').all() as { r: number; p: string }[]).map((a) => `${a.r}|${a.p}`))
    const scannedRoots: number[] = []
    let faltaron = 0 // carpetas de música que no estaban (el disco desenchufado)
    const unreadable = new Set<number>() // carpetas raíz donde algo no se pudo leer: ahí no se marca nada como desaparecido
    const archives: FoundArchive[] = [] // los ZIP y RAR (core/archives.ts): se anota qué tienen adentro, sin abrirlos

    for (const root of lib.roots()) {
      if (!root.available) {
        lib.status.warnings.push(T.noEncontrado(root.path, root.volumeLabel ?? null))
        faltaron++
        continue
      }
      scannedRoots.push(root.id)
      const rules = root.rules
      const skip = (rel: string) => kindFor(rel, rules) === 'excluir'
      for await (const f of walkAudio(root.path, skip, (w) => { lib.status.warnings.push(w); unreadable.add(root.id) }, (d) => { lib.status.current = d; lib.emit(false) },
        // un ZIP que llega a la Bandeja lo abre ella: acá no se cuenta de nuevo (el que ya estaba anotado, sigue)
        (a) => { if (zips.has(`${root.id}|${a.rel}`) || regla.lado(root.id, a.rel) === 'biblioteca') archives.push({ ...a, rootId: root.id, kind: kindFor(a.rel, rules) }) })) {
        if (lib.cancel) break
        const key = `${root.id}|${f.rel}`
        const k = known.get(key)
        const e = (): Encontrado => ({ rootId: root.id, rel: f.rel, abs: f.abs, size: f.size, mtime: f.mtime, kind: kindFor(f.rel, rules), fila: k })
        if (!k) { sueltos.push(e()); continue }
        seen.add(key)
        lib.status.found++
        if (!mismaVersion(k, f)) todo.push(e())
        lib.emit(false)
      }
      // Si el disco se desconectó en medio del recorrido, lo que faltó leer no "desapareció".
      if (!fs.existsSync(root.path)) unreadable.add(root.id)
      lib.reclassify(root.id)
    }
    // LA REGLA: con fila es biblioteca, siempre (nunca se esconde un tema que ya estaba). «Con fila» es también el mismo lugar con
    // otras mayúsculas u otros acentos, si es el único archivo que lo pide y la fila no encontró el suyo: sigue siendo ese tema, y
    // la fila toma el nombre de ahora. Sin fila, lo que diga `lado`: biblioteca, llegada (espera) o canasto (no recibe nada).
    const mudados: [string, number][] = [], piden = new Map<string, number>()
    for (const e of sueltos) { const c = `${e.rootId}|${clave(e.rel)}`; piden.set(c, (piden.get(c) ?? 0) + 1) }
    for (const e of sueltos) {
      const key = `${e.rootId}|${e.rel}`, c = `${e.rootId}|${clave(e.rel)}`, k = porLugar.get(c)
      const suya = k && piden.get(c) === 1 && !seen.has(`${k.root_id}|${k.rel_path}`) && !ocupadas.has(key) ? k : null
      const lado = suya ? 'biblioteca' : regla.lado(e.rootId, e.rel)
      if (lado === 'llegada' && !regla.devuelto(e.rootId, e.rel)) llegadas.push(e) // lo que volvió con «Deshacer» es una llegada y nada más
      if (lado !== 'biblioteca') continue
      if (suya) { mudados.push([e.rel, suya.id]); e.fila = suya } else e.ocupada = ocupadas.has(key)
      seen.add(suya ? `${suya.root_id}|${suya.rel_path}` : key)
      lib.status.found++
      if (!suya || !mismaVersion(suya, e)) todo.push(e)
    }
    // Lo que no se encontró NUNCA se borra de la base (se perderían sus playlists y su análisis): queda "desaparecido".
    // Si su archivo aparece en otro lugar (mismo tamaño y fecha: es el mismo archivo, movido o renombrado), la fila se muda con él.
    // De una carpeta que no se pudo leer entera no se saca ninguna conclusión: sus temas ni desaparecen ni se mudan.
    let movedBack = 0
    const rootOf = (key: string) => Number(key.slice(0, key.indexOf('|')))
    const marcadas = new Set<number>()
    let quizas = new Map<Encontrado, Fila>() // archivos nuevos que podrían ser un desaparecido por el nombre: se confirma al leerlos
    if (!lib.cancel) {
      const now = new Date().toISOString()
      transaction(lib.db, () => {
        const renombrar = lib.db.prepare('UPDATE files SET rel_path = ? WHERE id = ?')
        for (const [rel, id] of mudados) renombrar.run(rel, id)
        const back = lib.db.prepare('UPDATE files SET missing_at = NULL WHERE id = ?')
        for (const key of seen) { const k = known.get(key); if (k?.missing_at) { back.run(k.id); movedBack++ } }
        const gone = [...known].filter(([key]) => !seen.has(key) && scannedRoots.includes(rootOf(key)))
        const { mudanzas, porNombre } = mudarPorVersion(gone.filter(([key, r]) => r.missing_at || !unreadable.has(rootOf(key))).map(([, r]) => r), todo)
        anotarMudanzas(lib.db, mudanzas)
        quizas = porNombre
        const moved = new Set(mudanzas.map((m) => m.fila.id))
        movedBack += mudanzas.length
        const mark = lib.db.prepare('UPDATE files SET missing_at = ? WHERE id = ? AND missing_at IS NULL AND excluded_at IS NULL')
        gone.forEach(([key, r]) => {
          if (moved.has(r.id) || unreadable.has(rootOf(key)) || r.missing_at) return
          mark.run(now, r.id); lib.status.removed++; marcadas.add(r.id)
        })
      })
    }
    lib.status.toProbe = todo.length
    lib.status.phase = todo.length ? T.leyendo : T.sinCambios
    lib.emit()

    const upsert = lib.db.prepare(`
      INSERT INTO files (root_id, rel_path, size, mtime, kind, ext, ${COLUMNAS_LEIDAS.join(', ')})
      VALUES (?, ?, ?, ?, ?, ?${', ?'.repeat(COLUMNAS_LEIDAS.length)})
      ON CONFLICT(root_id, rel_path) DO UPDATE SET
        ${['size', 'mtime', 'kind', 'ext', ...COLUMNAS_LEIDAS].map((c) => `${c} = excluded.${c}`).join(', ')}`)

    const deQuien = lib.db.prepare('SELECT id FROM files WHERE root_id = ? AND rel_path = ?')
    const anotarVisto = anotadorDeVistos(lib.db) // la primera vez que ve cada tema (core/vistos.ts); un renombrado conserva la suya
    const relinkRenamed = lib.db.prepare('UPDATE files SET root_id = ?, rel_path = ?, missing_at = NULL WHERE id = ?')
    let pending: (() => void)[] = []
    const flush = () => {
      if (!pending.length) return
      const batch = pending
      pending = []
      transaction(lib.db, () => { for (const save of batch) save() })
    }

    // Lo que dejó de responder mientras se leía (core/sinavance.ts) no se anota: ni con error ni como un tema nuevo (podría ser uno
    // desaparecido que no se llegó a comparar). El próximo escaneo lo encuentra igual que ahora y lo vuelve a leer. Lo mismo lo que
    // no se pudo leer por algo del momento (`NoAhora`, core/sonda.ts): anotado como error quedaba así para siempre, porque un
    // archivo solo se vuelve a leer si cambia de tamaño o de fecha.
    const aDestiempo: string[] = [], paraDespues: NoAhora[] = [], sinLeer = new Set<number>()
    let primero = ''
    /** Lo leído de un archivo, a la base. `relinkId`: es ese tema, que estaba en otro lugar (el upsert actualiza esa misma fila). */
    const anotar = (t: Encontrado, m: Partial<ProbeResult>, error: string | null, relinkId: number | null) => {
      const ext = path.extname(t.rel).slice(1).toLowerCase()
      if (DE_BLOQUES.has(ext) && !error) m = corregirLeido(lib.db, relinkId ?? (deQuien.get(t.rootId, t.rel) as { id: number } | undefined)?.id ?? null, t.abs, m) // un dato está en varios lugares
      const row = [
        t.rootId, t.rel, t.size, t.mtime, t.kind, ext,
        ...valoresLeidos(m, error),
      ]
      pending.push(() => {
        if (relinkId != null) relinkRenamed.run(t.rootId, t.rel, relinkId)
        upsert.run(...(row as never[]))
        anotarVisto(t.rootId, t.rel, row[row.length - 1] as string)
      })
      if (pending.length >= 100) flush()
    }
    const dejar = (e: SinAvance, t: Encontrado) => { sinLeer.add(t.rootId); if (e instanceof NoAhora) { if (!paraDespues.length) primero = t.rel; paraDespues.push(e) } else aDestiempo.push(t.rel) }
    const yaNoFalta = (ids: number[]) => { movedBack += ids.length; for (const id of ids) if (marcadas.has(id)) lib.status.removed-- } // se había anotado como desaparecido en este mismo escaneo
    // `anotados`: lo que de verdad quedó guardado (lo que espera a comparar el sonido se guarda recién al resolverse)
    let anotados = 0
    const alLeer = reconectarAlLeer({ db: lib.db, porNombre: quizas, dejar, hilos: concurrency, cancel: () => lib.cancel, pausa: () => lib.pauseWait,
      anotar: (...a) => { anotados++; anotar(...a) },
      comparando: (hechos, de) => { lib.status.phase = T.comparando; lib.status.toProbe = de; lib.status.probed = hechos; lib.emit(hechos > 0 ? false : undefined) } })
    let next = 0
    const worker = async () => {
      while (next < todo.length && !lib.cancel) {
        if (lib.pauseWait) await lib.pauseWait
        if (lib.cancel) break
        const t = todo[next++]
        lib.status.current = t.abs
        let m: Partial<ProbeResult> = {}
        let error: string | null = null
        try { m = await probe(ffprobe, t.abs) } catch (e) {
          if (e instanceof SinAvance) { dejar(e, t); continue }
          error = errorLegible((e as Error).message); lib.status.errors++
        }
        alLeer.mirar(t, m, error)
        lib.status.probed++
        lib.emit(false)
      }
    }
    await Promise.all(Array.from({ length: Math.min(concurrency, Math.max(1, todo.length)) }, worker))
    yaNoFalta(await alLeer.terminar())
    lib.status.toProbe = todo.length; lib.status.probed = anotados
    flush()
    // Recién ahora, con toda la biblioteca resuelta, las llegadas. Si algo de la biblioteca quedó sin leer, o se canceló, no: el
    // candidato de verdad podría ser ese, y una llegada que espera un escaneo más no pierde nada.
    if (!lib.cancel && !aDestiempo.length && !paraDespues.length && llegadas.length) {
      const hechas = await reconectarLlegadas({ db: lib.db, ffprobe, llegadas: llegadas.filter((t) => !ocupadas.has(`${t.rootId}|${t.rel}`)), hilos: concurrency, cancel: () => lib.cancel,
        mover: (t, id) => { pending.push(() => relinkRenamed.run(t.rootId, t.rel, id)) }, anotar })
      flush()
      yaNoFalta(hechas)
    }
    if (aDestiempo.length) lib.status.warnings.push(T.aDestiempo(aDestiempo.length, path.posix.basename(aDestiempo[0])))
    if (paraDespues.length) lib.status.warnings.push(T.paraDespues(paraDespues.length, path.posix.basename(primero), paraDespues[0].porque))
    if (!lib.cancel) {
      lib.status.phase = T.comprimidos
      lib.emit()
      try { syncArchives(lib.db, archives, scannedRoots, unreadable) } catch (e) { lib.status.warnings.push(T.comprimidosError((e as Error).message)) }
    }

    if (!lib.cancel) lib.enteras = { raices: scannedRoots.filter((r) => !unreadable.has(r) && !sinLeer.has(r)), todas: !faltaron && !unreadable.size && !sinLeer.size } // core/escaneo-pedido.ts
    const extra = [
      movedBack ? T.reconectados(movedBack) : '',
      lib.status.removed ? T.desaparecidos(lib.status.removed) : '',
      unreadable.size ? T.ilegibles : '',
    ].filter(Boolean).join('; ')
    if (!lib.cancel && !todo.length && !extra && !lib.status.warnings.length) lib.status.nada = true
    lib.status.phase = lib.cancel
      ? T.detenido(lib.status.probed, lib.status.toProbe)
      : (todo.length ? T.listo(todo.length) : T.listoSinCambios) + (extra ? `. ${extra}` : '')
  } catch (e) {
    lib.status.phase = T.error((e as Error).message)
    lib.status.outcome = 'error'
  } finally {
    lib.finish()
  }
  return lib.status
}
