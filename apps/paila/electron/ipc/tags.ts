// IPC de tags: cambios pendientes, acciones masivas, tapas, acciones guardadas, asistente de nombres y completar desde internet.
import { ajusteJsonO, guardarAjusteJson } from '@paila/core/datos/ajustes'
import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, nativeImage } from 'electron'
import { pedido } from '../pedidos'
import { sonidoDe } from '@paila/core/sonido-mb'
import { OnlineCache } from '@paila/core/online/http'
import { AcoustId, Deezer } from '@paila/core/online/sources'
import { codigoDe } from '@paila/core/mb-codigo'
import type { SavedAction, TagAction } from '@paila/shared/types'
import { coverFromBytes, readCover, type TagField } from '@paila/core/tagio'
import { caseAction, fileNameToTags, folderToTags, mojibakeAction, numberTracks, replaceText, tagsToFileName, youtubeClean } from '@paila/core/tagactions'
import { retirarLoFrenado } from '@paila/core/tidy-distingue'
import { keepKey, keptKeys, setKept, tidy, tidyFirst, toProposals, type TidyChange, type TidyStep } from '@paila/core/tidy'
import { TidyProfilesRunner, type AprendidasJob, type TidyJob } from '@paila/core/tidyserver'
import { Hilo } from '@paila/core/hilo'
import { PorMarca } from '@paila/core/estado-nombres'
import { marcaBase } from '@paila/core/marca-base'
import { propuestasEnHilo } from '@paila/core/mb-hilo'
import { kindFor } from '@paila/core/collections'
import type { TidyRule } from '@paila/shared/tidy-profiles'
import { CLAVE_REGLAS_NOMBRES as RULES_SETTING, reglasGuardadas } from '@paila/core/tidy-reglas'
import { ArtistDict } from '@paila/core/artistdict'
import { mainArtist } from '@paila/core/official-findings'
import { junkWordsOf } from '@paila/core/tidy-learned'
import { pendingDjTags, refreshDjTags } from '@paila/core/djtag'
import { soltar } from '@paila/core/confianza'
import { dejarNombres } from '@paila/core/estado-dejar'
import { paraAplicar } from '@paila/core/aplicar'
import { sumadoAMano } from '@paila/core/revision-apagados'
import { anotarNotas, notaDeFill, type PropuestaNet } from '@paila/core/revision-internet'
import { porQueNoSeEscribe } from '@paila/core/no-se-escribe'
import type { LearnedReport, LearnedState } from '@paila/shared/types'
import { cant, idioma, num, plural, textos } from '@paila/shared/idioma'

const T = textos({
  elegiTapa: { es: 'Elegí la tapa', en: 'Choose the cover' },
  imagenes: { es: 'Imágenes JPG o PNG', en: 'JPG or PNG images' },
  buscandoMb: { es: 'Buscando en MusicBrainz', en: 'Searching MusicBrainz' },
  buscados: {
    es: (looked: number, found: number, errors: number) => `${plural(looked, 'Se buscó', 'Se buscaron')} ${cant(looked, 'tema', 'temas')} y ${plural(found, 'se encontró', 'se encontraron')} ${num(found)}${errors ? `; ${errors} con error` : ''}`,
    en: (looked: number, found: number, errors: number) => `Looked up ${cant(looked, 'track', 'tracks')} and found ${num(found)}${errors ? `; ${num(errors)} with an error` : ''}`,
  },
  leyendoBpm: { es: 'Leyendo el BPM y el tono de los tags', en: 'Reading the BPM and key from the tags' },
  leidosBpm: {
    es: (read: number, found: number) => `Se leyeron ${cant(read, 'tema', 'temas')}: ${num(found)} con BPM o tono en el tag`,
    en: (read: number, found: number) => `Read ${cant(read, 'track', 'tracks')}: ${num(found)} with a BPM or key in the tag`,
  },
})

import type { Ctx } from '../context'
import { servicios } from './albums'
import { aPanel } from '@paila/core/online/avance'
import { registerAplicar } from './aplicar'
import { registerOrdenar } from './ordenar'
import { agente } from '@paila/core/online/agente'

const NO_WRITE = ['wma', 'wmv', 'asf']

export function registerTags(c: Ctx) {
  const { lib, changes, musicbrainz } = c
  // diccionario de artistas: cada corrección de artista hecha a mano se recuerda (si parece el mismo nombre, ver core/artistdict.ts)
  const dict = new ArtistDict(lib.db)
  const artistOf = lib.db.prepare('SELECT artist FROM files WHERE id = ?')
  const learn = (ids: number[], value: string | null, origin: 'edicion' | 'aceptado') => {
    for (const id of ids) dict.learn((artistOf.get(id) as { artist: string | null } | undefined)?.artist ?? null, value, origin)
  }

  // ---- cambios pendientes ----
  pedido('changes:stage', (_e, ids: number[], field: TagField, value: string | null) => {
    if (field === 'artist') learn(ids, value, 'edicion')
    const r = changes.stage(ids, field, value, 'mano')
    // escrito a mano y no entró nada: se dice por qué (a un WebM o a un WMA con tapa no se le escriben tags) en vez de no hacer nada
    if (!r.staged && !r.held && r.skipped) { const no = ids.map((id) => porQueNoSeEscribe(lib.db, (i) => lib.trackPath(i), id, field)).find(Boolean); if (no) throw new Error(no) }
    sumadoAMano(lib.db, { cambios: changes.armados }) // escrito a mano: entra aunque estuviera destildado en Ordenar
    return paraAplicar(lib.db, changes)
  })
  registerAplicar(c) // la lista única, descartar y aplicar todo en orden (ipc/aplicar.ts)
  registerOrdenar(c) // Ordenar, la revisión única (ipc/ordenar.ts)
  pedido('changes:batches', () => changes.batches())
  pedido('changes:undo', (_e, id: number) => c.withPaused(() => changes.undo(id)))

  // ---- acciones masivas ----
  pedido('changes:action', (_e, ids: number[], a: TagAction) => {
    const ts = changes.tracksFor(ids)
    const props = a.type === 'replace' ? replaceText(ts, a.field, a.find, a.repl, { regex: a.regex })
      : a.type === 'case' ? caseAction(ts, a.field, a.mode)
      : a.type === 'number' ? numberTracks(ts, { pad: a.pad, start: a.start })
      : a.type === 'mojibake' ? mojibakeAction(ts, ['title', 'artist', 'albumArtist', 'album', 'genre'])
      : a.type === 'youtube' ? youtubeClean(ts)
      : a.type === 'filenameToTag' ? fileNameToTags(ts, a.pattern)
      : a.type === 'tagToFilename' ? tagsToFileName(ts, a.pattern)
      : a.type === 'refresh' ? []
      : folderToTags(ts)
    changes.stageMany(props, 'mano') // una acción que eligió la persona sobre los temas que marcó
    sumadoAMano(lib.db, { cambios: changes.armados })
    return props.length
  })

  // ---- acciones guardadas ----
  const savedActions = (): SavedAction[] => ajusteJsonO(lib.db, 'saved_actions', 'leer las acciones guardadas de tags', [], Array.isArray)
  const putSaved = (list: SavedAction[]) => { guardarAjusteJson(lib.db, 'saved_actions', list); return list }
  pedido('saved:list', () => savedActions())
  pedido('saved:save', (_e, name: string, action: TagAction) => putSaved([...savedActions().filter((s) => s.name !== name), { name, action }]))
  pedido('saved:delete', (_e, name: string) => putSaved(savedActions().filter((s) => s.name !== name)))

  // ---- tapas ----
  pedido('cover:get', (_e, id: number) => {
    const f = lib.trackPath(id)
    if (!f || !fs.existsSync(f) || NO_WRITE.includes(path.extname(f).slice(1).toLowerCase())) return null
    try { const cv = readCover(f); if (!cv) return null; const o = JSON.parse(cv) as { mime: string; data: string }; return `data:${o.mime};base64,${o.data}` } catch { return null }
  })
  pedido('cover:set', async (_e, ids: number[], mode: 'pick' | 'remove') => {
    const aMano = () => sumadoAMano(lib.db, { cambios: changes.armados }) // la tapa la elegiste vos, en la ficha
    if (mode === 'remove') { changes.stageMany(ids.map((id) => ({ id, field: 'cover' as const, value: null }))); aMano(); return true }
    const r = await dialog.showOpenDialog(c.win()!, { title: T.elegiTapa, properties: ['openFile'], filters: [{ name: T.imagenes, extensions: ['jpg', 'jpeg', 'png'] }] })
    if (r.canceled || !r.filePaths[0]) return false
    let bytes: Uint8Array = fs.readFileSync(r.filePaths[0])
    coverFromBytes(bytes) // valida que sea JPG o PNG
    // Para no inflar los archivos: las tapas de más de 1000 px se achican a 1000 px (JPG).
    const img = nativeImage.createFromBuffer(Buffer.from(bytes))
    const { width, height } = img.getSize()
    if (Math.max(width, height) > 1000) {
      const k = 1000 / Math.max(width, height)
      bytes = img.resize({ width: Math.round(width * k), height: Math.round(height * k), quality: 'best' }).toJPEG(90)
    }
    const cover = coverFromBytes(bytes)
    changes.stageMany(ids.map((id) => ({ id, field: 'cover' as const, value: cover })))
    aMano()
    return true
  })

  // ---- asistente "Arreglar nombres y tags" ----
  // las reglas elegidas (un perfil o "a medida") se guardan para la próxima vez
  const savedRules = (): TidyRule[] => reglasGuardadas((k) => c.setting(k)) // core/tidy-reglas.ts (también la usa Ordenar)
  const pathOf = (i: number) => lib.trackPath(i)
  // lo que propone el perfil elegido en el último análisis: el hilo de los perfiles no lo vuelve a calcular
  let lastTidy: { rules: TidyRule[]; changes: TidyChange[] } | null = null
  const profiles = new TidyProfilesRunner(path.join(__dirname, 'tidy-worker.js'))
  // el BPM y el tono del tag, para el paso que borra los que seguro están mal (core/tidy-djtag.ts): la primera vez se leen
  // todos (~20 s cada 6.000 temas, con su avance); después, solo lo nuevo o cambiado. Si no se pueden leer, el paso cuenta lo que hay.
  const readDjTags = async () => {
    if (!pendingDjTags(lib.db, pathOf)) return
    await c.jobs.run('djtags', T.leyendoBpm, (h) => refreshDjTags(lib.db, pathOf, (done, total) => h.update({ done, total }), h.cancelled),
      (r) => T.leidosBpm(r.read, r.found)).catch(() => { /* ya se está leyendo (otro Analizar) o se cortó */ })
  }
  // Arreglar nombres recorre toda la Música (con los nombres oficiales y las palabras aprendidas, ~1 s con 5.000 temas, más mientras se
  // buscan los nombres oficiales): se calcula en el hilo de Arreglar nombres (core/tidyworker.ts), de a uno y en orden; si el hilo
  // falla, acá como antes. Trababa la ventana hasta 1,1 s al sumar a Cambios pendientes (tropiezos del 14/12).
  const hiloTidy = new Hilo<TidyJob, unknown>(path.join(__dirname, 'tidy-worker.js'), false)
  let filaTidy: Promise<unknown> = Promise.resolve()
  const enHilo = <R>(job: Pick<TidyJob, 'tidy' | 'rules' | 'steps'>, aca: () => R): Promise<R> => {
    const correr = async (): Promise<R> => {
      const roots = Object.fromEntries(lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
      try { const r = await hiloTidy.correr({ file: path.join(c.userData, 'paila.db'), roots, idioma: idioma(), ...job }); if (r) return r as R } catch { /* acá, como antes */ }
      return aca()
    }
    const p = filaTidy.then(correr, correr)
    filaTidy = p.catch(() => {})
    return p
  }
  pedido('tidy:analyze', async (_e, rules?: TidyRule[]) => {
    await readDjTags()
    if (rules) { c.setSetting(RULES_SETTING, JSON.stringify(rules)); c.setSetting('tidy.reglas.dicc', '1'); c.setSetting('tidy.reglas.aprendidas', '1'); c.setSetting('tidy.reglas.vinilo', '1') }
    const chosen = rules ?? savedRules()
    const { screen, changes: ch } = await enHilo({ tidy: 'primero', rules: chosen }, () => tidyFirst(lib.db, pathOf, chosen))
    lastTidy = { rules: chosen, changes: ch }
    retirarLoFrenado(lib.db, screen.frenados) // lo que las reglas habían dejado armado y hoy se frena sale de «para aplicar»
    return screen
  })
  // los números de los demás perfiles, en un hilo aparte (cada uno es una pasada entera); null si ya se pidió otra cosa
  pedido('tidy:profiles', (_e, rules: TidyRule[]) => {
    const same = lastTidy && JSON.stringify(lastTidy.rules) === JSON.stringify(rules) ? lastTidy.changes : undefined
    lastTidy = null
    const roots = Object.fromEntries(lib.roots().filter((r) => r.available).map((r) => [r.id, r.path]))
    return profiles.run({ file: path.join(c.userData, 'paila.db'), roots, idioma: idioma(), rules, changes: same })
  })
  pedido('tidy:stage', async (_e, steps: TidyStep[], rules: TidyRule[]) => {
    const p = await enHilo({ tidy: 'sumar', steps, rules }, () => toProposals(tidy(lib.db, steps, pathOf, rules).changes))
    changes.stageMany(p); sumadoAMano(lib.db, { cambios: changes.armados }); return p.length
  })
  pedido('tidy:accept', (_e, items: { id: number; field: TagField | 'filename'; value: string }[]) => {
    for (const it of items) if (it.field === 'artist') learn([it.id], it.value, 'aceptado')
    changes.stageMany(items, 'mano') // aceptado a mano (también lo de "para mirar a mano"): manda sobre lo demás
    sumadoAMano(lib.db, { cambios: changes.armados })
    return items.length
  })
  // palabras que sobran, aprendidas de la biblioteca (core/junkwords.ts): la lista con casillas y "No es basura"
  // (en el hilo de Arreglar nombres: aprender recorre todo lo buscado en internet y, mientras se busca, cambia a cada rato; trababa 0,7 s)
  const hiloAprendidas = new Hilo<AprendidasJob, LearnedReport>(path.join(__dirname, 'tidy-worker.js'), false)
  const aprendidas = new PorMarca<LearnedReport>(() => marcaBase(lib.db), async () => {
    try { const r = await hiloAprendidas.correr({ file: path.join(c.userData, 'paila.db'), idioma: idioma(), aprendidas: true }); if (r) return r } catch { /* acá, como antes */ }
    return junkWordsOf(lib.db).report()
  })
  pedido('learned:list', () => aprendidas.pedir(true))
  pedido('learned:set', (_e, key: string, state: LearnedState) => { junkWordsOf(lib.db).setState(key, state); return aprendidas.pedir(true) })
  pedido('tidy:keep', (_e, items: { id: number; field: string; from: string | null; origin?: 'oficial' }[], reset?: boolean) => {
    // "dejar como está" un nombre oficial que vino de internet: así está bien para todos los temas de ese artista
    for (const it of items) if (it.origin === 'oficial' && it.field === 'artist' && it.from) dict.set(mainArtist(it.from), mainArtist(it.from), 'aceptado')
    setKept(lib.db, reset ? [] : [...keptKeys(lib.db), ...items.map(keepKey)])
    // y cuenta para el estado de la colección y las demás pantallas: el nombre de ese tema queda como está (core/estado-dejar.ts)
    // (salvo decirle que no a un nombre para un tema que no tiene: ese sigue sin nombre y tiene que seguir apareciendo)
    dejarNombres(lib.db, items, reset)
    for (const it of items) soltar(lib.db, it.id, it.field) // lo retenido por el orden de confianza: ya se decidió
  })
  // "Sets y en vivo": una regla por tema (no se mueve ningún archivo); volver = la colección de la carpeta de arriba
  pedido('tidy:sets', (_e, ids: number[], back?: boolean) => {
    let n = 0
    for (const id of ids) {
      const f = lib.db.prepare('SELECT root_id AS rootId, rel_path AS rel FROM files WHERE id = ?').get(id) as { rootId: number; rel: string } | undefined
      if (!f) continue
      const parent = f.rel.includes('/') ? f.rel.slice(0, f.rel.lastIndexOf('/')) : ''
      const kind = back ? kindFor(parent, lib.rules(f.rootId).filter((x) => x.rel !== f.rel)) : 'sets'
      if (kind === 'produccion' && !back) continue // los samples nunca
      lib.setRule(f.rootId, f.rel, kind)
      n++
    }
    return n
  })

  // ---- completar desde internet (MusicBrainz) ----
  // el disco y el año, primero por el sonido: lo que AcoustID reconoce por la huella (si hay clave de AcoustID)
  // además del sonido y del nombre, el código de grabación que trae el archivo (core/mb-codigo.ts); Deezer, solo si está prendido
  musicbrainz.deezerDe = () => (c.useDeezer?.() ?? true ? new Deezer() : null)
  musicbrainz.sonidoDe = sonidoDe(lib.db, new OnlineCache(lib.db), () => { const k = c.onlineKeys?.()?.acoustid; return k ? new AcoustId(k, agente('PAILA', app.getVersion())) : null })
  const codigo = codigoDe(lib.db)
  pedido('mb:status', () => {
    const cands = musicbrainz.candidates()
    let found = 0, none = 0, errors = 0, pending = 0
    for (const t of cands) { const k = musicbrainz.cached(t.id, t); if (!k) pending++; else if (k.status === 'ok') found++; else if (k.status === 'sin_resultado') none++; else errors++ }
    return { candidates: cands.length, pending, found, none, errors, conCodigo: cands.filter((t) => codigo(t.id)).length, porSonido: !!c.onlineKeys?.()?.acoustid, deezer: c.useDeezer?.() ?? true }
  })
  const correrMb = (retry: boolean) => c.jobs.run('mb', T.buscandoMb,
    (h) => musicbrainz.run((p) => h.update(aPanel(p)), h.cancelled, { retryFailed: retry }),
    (r) => T.buscados(r.looked, r.found, r.errors), servicios('mb', c))
  pedido('mb:run', (_e, retry: boolean) => correrMb(retry))
  c.internet = { ...c.internet, mb: () => correrMb(false) }
  // armar las propuestas son ~1,6 s: se arman en un hilo aparte (core/mbworker.ts) y se guardan mientras la base no cambie (mb:stage las pide de nuevo justo después; 14/12)
  const propuestas = propuestasEnHilo(lib.db, path.join(__dirname, 'mb-worker.js'), path.join(c.userData, 'paila.db'), () => musicbrainz.proposals())
  pedido('mb:proposals', () => propuestas())
  pedido('mb:stage', async (_e, items: { fileId: number; fields: string[] }[]) => {
    const props = new Map((await propuestas()).map((p) => [p.fileId, p]))
    const out: (PropuestaNet & { field: 'album' | 'year' | 'genre' | 'track'; value: string })[] = []
    for (const it of items) for (const f of props.get(it.fileId)?.fills ?? []) if (it.fields.includes(f.field)) { const nota = notaDeFill(f, props.get(it.fileId)); out.push({ id: it.fileId, field: f.field, value: f.value, ...(nota ? { nota } : {}) }) }
    const r = changes.stageMany(out, 'internet')
    anotarNotas(lib.db, out) // «Año original: 1982 (el tuyo dice 2008)» (D137) o «Por el código de grabación del archivo» (D227), en Cambios pendientes
    sumadoAMano(lib.db, { cambios: changes.armados })
    return { staged: r.staged, held: r.held }
  })
}
