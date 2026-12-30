// Organizador de carpetas: arma una vista previa de "dónde iría cada tema" según una regla, y lo aplica moviendo archivos
// dentro de su misma carpeta de música (mismo disco, instantáneo). Todo se anota para poder deshacerlo.
// Solo toca la colección Música: sample packs, proyectos y sets nunca se mueven, y los sets largos que todavía están en
// Música (shared/sets.ts) se saltean: no se les arma "Artista/Álbum/Título".
import fs from 'node:fs'
import path from 'node:path'
import { liberarLugar } from './lugar'
import { enPaila, type Db } from './db'
import { runMovesAsync, type RunOpts } from './ops/run'
import type { Step } from './ops/types'
import { isPlaceholder, isSite, loose } from './names'
import { temasBorrados } from './borrados'
import type { OrganizeBatch, OrganizeOptions, OrganizePlan, OrganizeResult, PlannedMove } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'; import { generoPrincipal } from '@paila/shared/generos'
import { extrasFor, lyricsFor } from './organizer-extras'
import { prepararTemas } from './organizer-preparar'
import { esperas } from './organizer-espera'
import { sinPisar } from './heredar'
import { ejemplosDe } from './organizer-ejemplos'
import { inRekordbox } from './rbmoving'
import { anioDe, carpetaSegura, numeroDe, firstOfList } from './organizer-names'
import type { Futuro } from './organizer-futuro'; import { clave } from './mayusculas-disco'; import { anotarCreadas, podar, vaciarOrigen } from './restos'; import { ahora } from './reloj'

// Lo que se muestra en la vista previa. Las carpetas que arma ("Varios Artistas", "Desconocido", "Sin género") NO van acá:
// son nombres que se escriben en el disco y quedan iguales en los dos idiomas.
const T = textos({
  campo: { es: (k: string) => `Campo desconocido en la regla: %${k}%`, en: (k: string) => `Unknown field in the rule: %${k}%` },
  set: { es: (why: string) => `${why}. No se le arma carpeta de artista: pasalo a "Sets y en vivo" desde Nombres y tags`, en: (why: string) => `${why}. It doesn't get an artist folder: move it to "Sets and live" from Names and tags` },
  sinTags: { es: 'Le faltan tags (título o artista)', en: "It's missing tags (title or artist)" },
  mismosTags: {
    es: (n: number, cual: string) => `${n} temas distintos tienen los mismos tags (${cual}) y se llamarían igual: arreglá los tags primero (en Nombres y tags, o a mano)`,
    en: (n: number, cual: string) => `${n} different tracks have the same tags (${cual}) and would get the same name: fix the tags first (Names and tags, or by hand)`,
  },
  cambio: { es: 'Cambió de lugar o de nombre después (o está en la papelera): queda donde está', en: 'It was moved or renamed later (or is in the trash): it stays where it is' },
  dejado: { es: 'Lo dejaste como está', en: 'You chose to leave it as it is' },
  esperando: { es: 'Espera que decidas si es un duplicado', en: 'Waiting for you to decide whether it is a duplicate' },
})
export const DEFAULT_RULE = '%artista%/%año% - %album%/%n% - %titulo%'
export const VARIOS = /^(various( artists)?|varios( artistas)?|v\.?a\.?|v[_/]a|artisti vari|verschiedene interpreten|vários artistas)$/i

/**
 * El artista de la carpeta: el principal, sin invitados. "Beyoncé feat. JAY Z" va en "Beyoncé" y "Bizarrap, Duki" en "Bizarrap"
 * (los duos con "&", como "Wisin & Yandel", quedan enteros). Así un artista no queda repartido en veinte carpetas. Un nombre con
 * coma que es un solo artista ("Earth, Wind & Fire", `whole`) no se corta. El ";" separa igual que la coma.
 */
export const mainArtist = (a: string, whole?: (name: string) => boolean) => firstOfList(a.split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i)[0], whole)

/** Saca lo que Windows no permite en un nombre y los puntos o espacios del final. */
export function cleanName(s: string): string {
  return s.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').replace(/\s{2,}/g, ' ').replace(/^[\s.]+|[\s.]+$/g, '')
}

export interface TagRow { id: number; rootId: number; rel: string; ext: string; kind: string; artist: string | null; albumArtist: string | null; title: string | null; album: string | null; track: string | null; year: string | null; genre: string | null; duration?: number | null
  /** Un tema de compilado que va suelto: cómo se escribe la carpeta de su artista (lo votado entre todas las formas). */
  folderArtist?: string
  /** Los nombres con coma que son un solo artista ("Earth, Wind & Fire"): la carpeta no se corta ahí (organizer-names.ts). */
  whole?: (name: string) => boolean }
/**
 * Los tags que cuentan: "Unknown Artist", "Artista sconosciuto", "Album", un título "Track11" o una página ("www.htrk.org",
 * "y2mate.com") son vacíos: el tema no se ordena con eso y Ordenar pregunta de quién es (corrida supervisada, 13/11).
 */
const dudosos = new Map<string, boolean>() // el mismo artista se mira muchas veces por plan: se recuerda (como `fold` en names.ts)
const vale = (v: string | null) => {
  if (!v) return null
  let no = dudosos.get(v)
  if (no == null) { no = isSite(v) || isPlaceholder(v); if (dudosos.size >= 200_000) dudosos.clear(); dudosos.set(v, no) }
  return no ? null : v
}
export function usable(row: TagRow) {
  return { ...row, artist: vale(row.artist), albumArtist: vale(row.albumArtist), album: vale(row.album), title: vale(row.title) }
}

/** Carpeta del artista de un tema (sin invitados; "Varios Artistas" para los compilados). */
export function folderArtistOf(row: TagRow): string {
  const de = vale(row.albumArtist) // sin `usable`: copiar el tema entero por cada pregunta era un cuarto del plan
  return de && VARIOS.test(de.trim()) ? 'Varios Artistas' : variosName(mainArtist(de || vale(row.artist) || '', row.whole))
}
/** "Various Artists" como artista del tema también va a "Varios Artistas" (no a una carpeta aparte con el nombre en inglés). */
export const variosName = (a: string) => (VARIOS.test(a) ? 'Varios Artistas' : a)

/**
 * Un compilado ("Varios Artistas") lleva su carpeta solo si sus temas están juntos donde están hoy: 3 o más en la misma carpeta, y
 * son la mitad o más de ella (como un disco en Duplicados). Dos temas sueltos que de tag traen el mismo compilado (lo que dejan
 * las descargas: "Saturday Night Party 80's", "Now #1s") van con su artista; si no, "Stayin' Alive" quedaba escondido en
 * "Varios Artistas/2021 - Saturday Night Party 80's" (repaso de criterios del 24/10).
 */
export const COMPILATION_HERE = 3

/**
 * Arma la ruta nueva (relativa a la carpeta de música) de un tema. null si le faltan los datos mínimos.
 * `alone`: es el único tema de su disco en la biblioteca (o no tiene disco). Entonces no se arma carpeta de disco: va directo
 * a la carpeta del artista, sin n.º de tema (decidido el 20/10: "puede ser directo dentro del artista").
 */
export function targetFor(row: TagRow, opts: OrganizeOptions, alone = !row.album): string | null {
  const t = usable(row)
  if (!t.title) return null
  const isVarios = !!t.albumArtist && VARIOS.test(t.albumArtist.trim())
  // un compilado del que tenés un solo tema va con su artista (una carpeta "Varios Artistas" con un tema suelto no ordena nada);
  // si el artista del tema también dice "VA", se queda en la carpeta del compilado
  if (isVarios && alone && t.album && (!t.artist || VARIOS.test(t.artist.trim()))) alone = false
  const folderArtist = isVarios && !alone ? 'Varios Artistas' : variosName(mainArtist((isVarios ? row.folderArtist ?? t.artist : t.albumArtist || t.artist) || '', row.whole))
  if (!folderArtist && !t.artist) return null
  const segs = opts.rule.split('/').map((s) => s.trim()).filter(Boolean)
  const single = (alone || !t.album) && segs.slice(0, -1).some((s) => /%(?:album|álbum)%/i.test(s))
  const out = segs.map((seg, i) => {
    const last = i === segs.length - 1
    // sin carpeta de disco, la parte del disco (con su año) se va, y el n.º de tema también: suelto no ordena nada
    if (single && !last && /%(?:album|álbum)%/i.test(seg)) seg = seg.replace(/%(?:album|álbum|año|anio)%/gi, '')
    if (single && last) seg = seg.replace(/%n%/gi, '')
    const filled = seg.replace(/%([^%]+)%/g, (_m, k: string) => {
      switch (k.toLowerCase()) {
        case 'artista': return last ? (t.artist || folderArtist) : (folderArtist || 'Desconocido')
        case 'albumartista': return t.albumArtist || folderArtist
        case 'album': case 'álbum': return t.album || ''
        case 'año': case 'anio': return anioDe(t.year) ?? ''
        case 'n': return numeroDe(t.track)
        case 'titulo': case 'título': return t.title ?? ''
        case 'genero': case 'género': return generoPrincipal(t.genre) ?? 'Sin género'
        default: throw new Error(T.campo(k))
      }
    })
    // si faltó un dato ("%año% - %album%" sin año) se limpian los separadores que quedaron colgando (también "_" y espacios,
    // del nombre armado con piezas)
    return cleanName(carpetaSegura(filled.replace(/^[\s\-–._]+|[\s\-–._]+$/g, '').replace(/(\s[-–]\s){2,}/g, ' - ').replace(/_{2,}/g, '_').replace(/\s{2,}/g, ' '), last))
  }).filter(Boolean)
  if (!out.length) return null
  const file = `${out[out.length - 1]}.${t.ext}`
  return [...(opts.dest ? opts.dest.split('/').map(cleanName).filter(Boolean) : []), ...out.slice(0, -1), file].join('/')
}
/** Lo que se anota de un movimiento (en el diario antes de mover, y en moves_log después). */
export interface MoveData { batchId: number; rootId: number; fileId: number | null; from: string; to: string }
/** Anota en la base un movimiento ya hecho (también lo usa la recuperación al abrir, si el corte fue justo después de mover). */
export function logMove(db: Db, m: MoveData) {
  if (m.fileId != null) { liberarLugar(db, m.rootId, m.to, m.fileId); db.prepare('UPDATE files SET rel_path = ? WHERE id = ?').run(m.to, m.fileId) }
  // lo que se anota como hecho sale de la lista en el mismo momento (como en trash.ts, `logTrash`): si PAILA se corta en pleno Aplicar,
  // la lista no sigue ofreciendo lo que ya se hizo (E208, ronda 2: con 145 ya movidos decía «600 cambios, todavía no se hizo ninguno»)
  if (m.fileId != null) db.prepare("DELETE FROM propuestas WHERE file_id = ? AND tipo = 'mover'").run(m.fileId)
  else db.prepare("DELETE FROM propuestas_rutas WHERE tipo = 'limpieza' AND root_id = ? AND rel = ?").run(m.rootId, m.from)
  db.prepare('INSERT INTO moves_log (batch_id, root_id, file_id, from_rel, to_rel, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(m.batchId, m.rootId, m.fileId, m.from, m.to, ahora())
}

/** Anota en la base que un movimiento se deshizo (el archivo ya volvió a `fromRel`). */
export function logMoveUndo(db: Db, u: { logId: number; fileId: number | null; fromRel: string }) {
  if (u.fileId != null) db.prepare('UPDATE files SET rel_path = ? WHERE id = ?').run(u.fromRel, u.fileId)
  db.prepare('UPDATE moves_log SET undone_at = ? WHERE id = ?').run(new Date().toISOString(), u.logId)
}

/**
 * ¿Es el mismo archivo con otra extensión (lo reemplazó o convirtió el Reemplazo: "Tema.mp3" → "Tema.flac") o escrito con otras
 * mayúsculas? Al reabrir, el escaneo anota la carpeta como está en el disco ("La Esquina" en vez de "La esquina"): no se movió.
 */
export const sameButExtension = (a: string, b: string) => a !== b && clave(a).replace(/\.[^./]+$/, '') === clave(b).replace(/\.[^./]+$/, '')

export class Organizer {
  constructor(private db: Db, private rootPath: (rootId: number) => string | null) {}

  // futuro: con lo que está para aplicar, todo o solo lo elegido (core/organizer-futuro.ts). quietos: los temas de una carta "¿Son el mismo?" sin contestar
  // (Ordenar): no se mueven ni cuentan para armar la carpeta de un disco, y su lugar sigue ocupado (corrida supervisada, 13/11)
  plan(opts: OrganizeOptions, futuro: Futuro = false, quietos?: ReadonlySet<number>): OrganizePlan {
    const p = prepararTemas(this.db, futuro, quietos), { rows, sets, dejados } = p // cómo se escribe cada carpeta y qué va junto (organizer-preparar.ts)
    const plan: OrganizePlan = { moves: [], alreadyOk: 0, skipped: [], extras: [], conflicts: 0, clashes: [] }
    const taken = new Set(rows.map((r) => `${r.rootId}|${r.rel.toLowerCase()}`)) // destinos ocupados (por otro tema o por el mismo)
    const planned = new Set<string>()
    // quién va a cada destino: para avisar antes con quién choca un "(2)" (casi siempre es el mismo tema repetido)
    const plannedFrom = new Map<string, { t: TagRow; m: PlannedMove }>()
    const sameName = new Map<string, TagRow[]>() // destino sin "(2)" → los temas que van ahí
    const busy = (key: string, self: string) => (taken.has(key) && key !== self) || planned.has(key)
    const { suelto, lugar, pide, juntos } = p.con(opts, this.rootPath), porLugar = new Map(rows.map((r) => [`${r.rootId}|${r.rel.toLowerCase()}`, r.id]))
    for (const t of rows) {
      // un set o un enganchado largo no tiene "Artista - Título": no se le arma carpeta (va a la colección "Sets y en vivo")
      const set = sets.get(t.id)
      if (set || dejados.has(t.id) || quietos?.has(t.id)) { plan.skipped.push({ fileId: t.id, rel: t.rel, reason: set ? T.set(set) : quietos?.has(t.id) ? T.esperando : T.dejado, motivo: set ? 'set' : quietos?.has(t.id) ? 'espera' : 'dejado' }); continue }
      const alone = suelto(t)
      let to = lugar(t, alone)
      if (!to) { plan.skipped.push({ fileId: t.id, rel: t.rel, reason: T.sinTags, motivo: 'sinTags' }); continue }
      if (to === t.rel) { plan.alreadyOk++; continue }
      const self = `${t.rootId}|${t.rel.toLowerCase()}`
      // dos temas sueltos con el mismo título (de discos distintos): antes que "(2)", cada uno en la carpeta de su disco
      if (alone && t.album && busy(`${t.rootId}|${to.toLowerCase()}`, self)) {
        const alt = lugar(t, false)
        if (alt && !busy(`${t.rootId}|${alt.toLowerCase()}`, self)) to = alt
      }
      if (to === t.rel) { plan.alreadyOk++; continue }
      const base = to; let k = 1
      let key = `${t.rootId}|${to.toLowerCase()}`
      // choque: otro tema ya va (o ya está) ahí
      const baseKey = key
      while (busy(key, self)) {
        k++
        const ext = path.posix.extname(base)
        to = `${base.slice(0, base.length - ext.length)} (${k})${ext}`
        key = `${t.rootId}|${to.toLowerCase()}`
      }
      if (to === t.rel) { plan.alreadyOk++; continue }
      planned.add(key)
      const otro = plannedFrom.get(baseKey), m: PlannedMove = { fileId: t.id, rootId: t.rootId, from: t.rel, to }
      plan.moves.push(m)
      // un choque cuenta solo si se va a mover (el que ya quedó en su "(2)" la vez anterior no es un choque nuevo)
      if (k > 1) {
        plan.conflicts++
        // el lugar sin «(2)» es del que está con más temas de su disco: por orden de carpeta lo ocupaba la copia de «Celular» (prueba con personas, 29/12)
        const cambia = k === 2 && !!otro && juntos(t) > juntos(otro.t) && otro.t.rel !== to
        if (cambia) { m.to = base; otro.m.to = to; plannedFrom.set(baseKey, { t, m }); plannedFrom.set(key, otro) }
        const [sale, queda] = cambia ? [otro.t, t] : [t, otro?.t]
        plan.clashes!.push({ fileId: sale.id, from: sale.rel, to, with: queda?.rel ?? base, conId: queda?.id ?? porLugar.get(baseKey) ?? null })
      }
      if (!plannedFrom.has(key)) plannedFrom.set(key, { t, m })
      const van = sameName.get(baseKey); if (van) van.push(t); else sameName.set(baseKey, [t])
    }
    // tres temas o más que irían al mismo nombre no son un duplicado: son tags rotos (un disco entero con artista "AL046" y título
    // "KAS:ST"). Con "(2)", "(3)"… perderían el único nombre que los distingue, el del archivo: no se mueven
    const rotos = new Set<number>()
    for (const [, ts] of sameName) {
      if (ts.length < 3) continue
      const cual = [usable(ts[0]).artist, usable(ts[0]).title].filter(Boolean).join(' — ')
      for (const t of ts) { rotos.add(t.id); plan.skipped.push({ fileId: t.id, rel: t.rel, reason: T.mismosTags(ts.length, cual), motivo: 'mismosTags' }) }
    }
    if (rotos.size) { // de una sola pasada: con miles de títulos repetidos, filtrar todo por cada uno era cuadrático
      plan.moves = plan.moves.filter((m) => !rotos.has(m.fileId))
      const quedan = plan.clashes!.filter((c) => !rotos.has(c.fileId))
      plan.conflicts -= plan.clashes!.length - quedan.length; plan.clashes = quedan
    }
    plan.extras = extrasFor(this.db, this.rootPath, plan.moves, rows)
    const esperan = esperas(this.db, plan, rows, { artista: (t) => loose(folderArtistOf(t)), pide: (t) => pide(t, !t.album), suelto }, !!futuro)
    return { ...plan, ...(esperan ? { esperan } : {}), inRekordbox: inRekordbox(this.db, plan.moves.map((m) => m.fileId)) }
  }

  /** Unos pocos temas de ejemplo para cada forma, sin armar el plan (core/organizer-ejemplos.ts). */
  /** Las letras (.lrc) de esos temas, con su lugar nuevo, sin pisar la que ya esté ahí. */
  letras(moves: PlannedMove[]) { return sinPisar(this.rootPath, lyricsFor(this.rootPath, moves)) }
  ejemplos(opciones: OrganizeOptions[], quietos?: ReadonlySet<number>, fuera?: ReadonlySet<number>) { return ejemplosDe(this.db, this.rootPath, opciones, quietos, fuera) }

  /**
   * Aplica el plan con el motor de operaciones: mueve los archivos, actualiza la base y anota todo para poder deshacerlo.
   * Asíncrono a propósito: mientras mueve, la app sigue respondiendo (avance y Cancelar).
   */
  async apply(plan: OrganizePlan, opts: { onProgress?: (p: { done: number; total: number; current: string; errors: number }) => void; isCancelled?: () => boolean; versiones?: Map<number, { size: number | null; mtime: number | null }>; vaciar?: boolean; onStep?: RunOpts<MoveData>['onStep'] } = {}): Promise<OrganizeResult> {
    const res: OrganizeResult = { batchId: null, moved: 0, extras: 0, failed: [] }
    if (!plan.moves.length && !plan.extras.length) return res
    const batchId = (this.db.prepare('SELECT COALESCE(MAX(batch_id), 0) AS m FROM moves_log').get() as { m: number }).m + 1
    const v = (fileId: number | null) => { const x = fileId != null ? opts.versiones?.get(fileId) : undefined; return x?.size != null ? { size: x.size, mtime: x.mtime ?? undefined } : {} } // si cambió, no se mueve
    const step = (rootId: number, fileId: number | null, from: string, to: string): Step<MoveData> => ({ kind: 'mover', op: 'organizar', rootId, fileId, src: from, dst: to, data: { batchId, rootId, fileId, from, to }, ...v(fileId) })
    const deps = {
      rootPath: this.rootPath, annotate: (s: Step<MoveData>) => logMove(this.db, s.data),
      // las carpetas que creó cada movimiento se anotan con él, para sacarlas al deshacer si quedan vacías (core/restos.ts)
      creo: (s: Step<MoveData>, carpetas: string[]) => anotarCreadas(this.db, 'organizar', batchId, s.rootId!, this.rootPath(s.rootId!), carpetas),
    }
    const r = await runMovesAsync(this.db, plan.moves.map((m) => step(m.rootId, m.fileId, m.from, m.to)), deps, {
      isCancelled: opts.isCancelled,
      onStep: (done, total, s, errors) => { opts.onStep?.(done, total, s, errors); if (done % 20 === 0) opts.onProgress?.({ done, total, current: s.src, errors }) },
    })
    res.moved = r.done.length
    if (res.moved) res.batchId = batchId
    res.failed = r.failed.map((x) => ({ rel: x.step.src, error: x.error, rootId: x.step.rootId ?? undefined }))
    if (r.cancelled) { res.cancelled = true; return res }
    // lo que acompaña al disco (tapas, .cue): solo si sigue ahí y su lugar nuevo está libre (no pisa)
    const extras = plan.extras.filter((x) => {
      const root = this.rootPath(x.rootId)
      return !!root && fs.existsSync(path.join(root, ...x.from.split('/'))) && !fs.existsSync(path.join(root, ...x.to.split('/')))
    })
    const e = await runMovesAsync(this.db, extras.map((x) => step(x.rootId, null, x.from, x.to)), deps)
    res.extras = e.done.length
    if (res.extras) res.batchId = batchId
    res.failed.push(...e.failed.map((x) => ({ rel: x.step.src, error: x.error, rootId: x.step.rootId ?? undefined })))
    // con `vaciar` (el Aplicar): las carpetas de donde salió todo quedan vacías y se sacan, anotadas en su tanda (core/restos.ts)
    if (opts.vaciar) res.carpetas = vaciarOrigen(this.db, this.rootPath, [...r.done, ...e.done].map((s) => ({ rootId: s.rootId!, from: s.src! })))
    return res
  }

  batches(): OrganizeBatch[] {
    return (this.db.prepare(
      `SELECT batch_id AS batchId, MIN(created_at) AS createdAt, SUM(file_id IS NOT NULL) AS files, SUM(file_id IS NULL) AS extras, MIN(undone_at IS NOT NULL) AS undone, MAX(purged_at) AS purgedAt
       FROM moves_log GROUP BY batch_id ORDER BY batch_id DESC`,
    ).all() as { batchId: number; createdAt: string; files: number; extras: number; undone: number; purgedAt: string | null }[]).map((b) => ({ ...b, undone: !!b.undone }))
  }

  /** Deshace una tanda, o solo esos renglones (`solo`, los números de moves_log): devuelve cada archivo a su lugar. Las carpetas nuevas que quedan vacías se sacan (nunca otras). */
  async undo(batchId: number, solo?: ReadonlySet<number>): Promise<OrganizeResult> {
    const res: OrganizeResult = { batchId, moved: 0, extras: 0, failed: [] }
    const rows = this.db.prepare(
      `SELECT m.id, m.root_id AS rootId, m.file_id AS fileId, m.from_rel AS fromRel, m.to_rel AS toRel, m.purged_at AS purgedAt, f.rel_path AS nowRel, f.trashed_at IS NOT NULL AS trashed
       FROM moves_log m LEFT JOIN files f ON f.id = m.file_id WHERE m.batch_id = ? AND m.undone_at IS NULL AND ${enPaila('m.root_id')} ORDER BY m.id DESC`,
    ).all(batchId) as unknown as { id: number; rootId: number; fileId: number | null; fromRel: string; toRel: string; purgedAt: string | null; nowRel: string | null; trashed: number }[]
    type U = { logId: number; fileId: number | null; fromRel: string; toRel: string }
    const steps: Step<U>[] = [], idos = temasBorrados(this.db)
    for (const r of rows) {
      if (solo && !solo.has(r.id)) continue
      // lo que se borró para siempre no vuelve, y no es una falla (D229): lo de Espacio que se vació de la papelera se cuenta; el tema
      // que después se borró, no (lo cuenta la tanda que lo mandó a la papelera)
      if (r.purgedAt) { res.borrados = (res.borrados ?? 0) + 1; continue }
      if (r.fileId != null && idos.has(r.fileId)) continue
      // el tema de hoy: si después se reemplazó o convirtió (otra extensión), vuelve con la extensión de hoy; si cambió de
      // lugar, de nombre o está en la papelera, queda donde está (lo avisa el Historial)
      let src = r.toRel, dst = r.fromRel
      if (r.fileId != null && r.nowRel !== r.toRel) {
        if (r.trashed || !r.nowRel || !sameButExtension(r.nowRel, r.toRel)) { res.failed.push({ rel: r.toRel, error: T.cambio }); if (r.nowRel && !r.trashed) (res.tuyos ??= []).push(r.toRel); continue }
        src = r.nowRel
        if (clave(path.posix.extname(r.nowRel)) !== clave(path.posix.extname(r.fromRel))) dst = r.fromRel.replace(/\.[^./]+$/, '') + path.posix.extname(r.nowRel)
      }
      steps.push({ kind: 'mover', op: 'deshacer-organizar', rootId: r.rootId, fileId: r.fileId, src, dst, data: { logId: r.id, fileId: r.fileId, fromRel: dst, toRel: r.toRel } })
    }
    const r = await runMovesAsync(this.db, steps, {
      rootPath: this.rootPath,
      annotate: (s) => logMoveUndo(this.db, s.data),
      after: (s) => { const root = this.rootPath(s.rootId!); if (root) podar(this.db, batchId, s.rootId!, root, path.posix.dirname(s.src)) },
    })
    for (const s of r.done) if (s.fileId != null) res.moved++; else res.extras++
    res.failed.push(...r.failed.map((x) => ({ rel: x.step.data.toRel, error: x.error })))
    return res
  }
}
