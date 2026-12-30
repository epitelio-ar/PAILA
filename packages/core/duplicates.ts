// Duplicados: el mismo archivo copiado, el mismo audio en otra calidad (por la huella acústica), versiones del mismo tema
// (radio edit, extended, remix: se muestran juntas pero NO son duplicados) y los probables por nombre (mismos tags y duración).
// Solo propone: mandar a la papelera lo decide el usuario. Los sample packs ("produccion") nunca entran.
// Acá se JUNTAN los candidatos; qué se propone tildado, qué va «Para mirar» y qué es otra versión lo contesta core/identidad
// (E179): cada archivo contra el que queda, sin sacar solo un tema que es parte de un disco.
import { FLAGS_CON_SUMA } from './flac-suma'
import { anotarFalla } from './fallas'
import { allRows, huellaVigente, visible, type Db } from './db'
import { deEstaVersion } from './fecha-archivo'
import { fileSha1 } from './ops/delta'
import { buildFromDb, fingerprintOf } from './soundindex-base'
import { DIFFERENT_SIM, FRAMES_PER_SECOND, VERSION_SECONDS, bestAlignment, closeLength, sameAudioLonger, sameLength, soundRelation, withShared, type Alignment } from './soundmatch'
import { GENERIC_TITLES, namesSayDifferent, normalize, stripAlbumPrefix, titleCore, titlesDisagree } from './dupnames'
import { compararSonido, elNombreDiceOtra as otraToma, type Tema } from './identidad/mismo'
import { decidirGrupo } from './identidad/grupo'
import { carpetasNumeradas, hermanosDe, partesDeDisco } from './identidad/disco'
import { codigosDe, dejadosRepetidos } from './identidad/base'
import { claseCanales } from '@paila/shared/canales'
import { setReason } from '@paila/shared/sets'
import { pickKeeper } from './dupkeeper'
import { T } from './duplicates.textos'
import type { DupGroup, DupItem, DupLevel } from '@paila/shared/types'

export type { DupLevel }
// otros módulos (Bandeja, Mejorar playlist) y los tests los usan desde acá
export { isCopyName, normalize, titleCore } from './dupnames'
export { soundRelation } from './soundmatch'
export { pickKeeper } from './dupkeeper'

/** Uniones de conjuntos (para armar los grupos a partir de pares). */
class Groups {
  private parent = new Map<number, number>()
  find(x: number): number {
    let p = this.parent.get(x) ?? x
    if (p === x) return x
    p = this.find(p)
    this.parent.set(x, p)
    return p
  }
  join(a: number, b: number) { const x = this.find(a), y = this.find(b); if (x !== y) this.parent.set(y, x) }
  components(ids: Iterable<number>): number[][] {
    const by = new Map<number, number[]>()
    for (const id of ids) { const r = this.find(id); by.set(r, [...(by.get(r) ?? []), id]) }
    return [...by.values()]
  }
}

type Row = Omit<DupItem, 'tagged' | 'playlists' | 'inAlbum' | 'gaps'> & { flags: string | null; artist: string | null; title: string | null; album: string | null; track: string | null; md5: string | null; lra: number | null; printed: number | null; channels: number | null; bits: number | null; corr: number | null }

const isSet = (r: Row) => setReason(r.rel, r.duration, r) != null

/** Qué tan seguros estamos de cada unión, de más a menos: así se arma el título del grupo. */
type Edge = 'archivo' | 'audio' | 'sonido' | 'nombre' | 'largo' | 'corto'

/** Más corto que esto, la huella acústica no alcanza para comparar cómo suenan (10 s de huella son ~12 s de audio). */
const SHORT_SECONDS = 12
/** El nombre del archivo sin carpeta, extensión ni " (1)" de copia. */
const fileStem = (rel: string) => (rel.split('/').pop() ?? rel).replace(/\.[^.]+$/, '').replace(/(\s*\(\d\))+$|\s-\s(copia|copy)(\s*\(\d+\))?$/i, '')

export async function findDuplicates(
  db: Db, pathOf: (id: number) => string | null, onProgress: (msg: string, done?: number, total?: number) => void = () => {}, isCancelled: () => boolean = () => false,
  /** `raiz`: solo los temas de esa carpeta de música (con varias, el usuario elige dónde buscar). */
  opts: { raiz?: number } = {},
): Promise<DupGroup[]> {
  const rows = allRows<Row>(db,
    `SELECT f.id, f.rel_path AS rel, f.ext, f.size, f.kbps, f.duration, f.kind, f.artist, f.title, f.album, f.track, a.grade, a.clip_events AS clipEvents, a.lufs, ${FLAGS_CON_SUMA} AS flags, a.cutoff, a.encoder, f.sample_rate AS sampleRate, f.channels, f.bits, a.lra,
            CASE WHEN ${deEstaVersion('a', 'f', 'src_')} THEN a.stereo_corr END AS corr,
            CASE WHEN ${huellaVigente('a', 'f')} THEN a.audio_md5 END AS md5,
            a.chromaprint IS NOT NULL AND ${deEstaVersion('a', 'f', 'src_')} AS printed
     FROM files f LEFT JOIN analysis a ON a.file_id = f.id
     WHERE ${visible('f')} AND f.error IS NULL AND f.kind IN ('musica', 'revisar')${opts.raiz != null ? ` AND f.root_id = ${Math.trunc(opts.raiz)}` : ''}`)
  const byId = new Map(rows.map((r) => [r.id, r]))
  // el título para comparar nombres: sin el disco y el n.º de tema repetidos adelante (todavía puede no estar arreglado)
  const song = (r: Row) => stripAlbumPrefix(r.title!, r.album, r.track, r.artist, r.rel)?.title ?? r.title!
  const dup = new Groups() // duplicados: se propone quedarse con uno
  const edges = new Map<number, Set<Edge>>() // raíz del grupo → cómo se unió (se recalcula al final)
  const pairEdges: [number, number, Edge][] = [] // [a, b, cómo se unieron]
  const link = (a: number, b: number, how: Edge) => { dup.join(a, b); pairEdges.push([a, b, how]) }

  // 1) Mismo archivo: mismo tamaño primero (barato) y recién ahí se calcula el hash.
  onProgress(T.buscandoIdenticos)
  const bySize = new Map<number, Row[]>()
  for (const r of rows) if (r.size > 0) bySize.set(r.size, [...(bySize.get(r.size) ?? []), r])
  const candidates = [...bySize.values()].filter((g) => g.length >= 2)
  const shaDe = new Map<number, string>() // los que se leyeron enteros: dos con la misma son el mismo archivo, byte a byte
  const totalFiles = candidates.reduce((n, g) => n + g.length, 0)
  let hashed = 0
  for (const same of candidates) {
    const byHash = new Map<string, Row[]>()
    for (const r of same) {
      if (isCancelled()) return []
      const p = pathOf(r.id)
      if (!p) continue
      onProgress(r.rel, hashed++, totalFiles)
      try { const h = await fileSha1(p); shaDe.set(r.id, h); byHash.set(h, [...(byHash.get(h) ?? []), r]) } catch (e) { anotarFalla('duplicados: leer un archivo para compararlo', e) } // ilegible: se saltea
    }
    for (const g of byHash.values()) for (let i = 1; i < g.length; i++) link(g[0].id, g[i].id, 'archivo')
  }

  // 2) Mismo audio exacto (la huella del sonido, MD5 del audio decodificado): cambian solo los tags, el nombre o el
  //    contenedor (un WAV y un FLAC con el mismo audio). Ya está calculada: no hace falta leer nada.
  const byMd5 = new Map<string, Row[]>()
  for (const r of rows) if (r.md5) byMd5.set(r.md5, [...(byMd5.get(r.md5) ?? []), r])
  for (const g of byMd5.values()) for (let i = 1; i < g.length; i++) if (dup.find(g[0].id) !== dup.find(g[i].id)) link(g[0].id, g[i].id, 'audio')

  // 3) Mismo audio en otra calidad, y versiones: la huella acústica con el índice (sin comparar todos contra todos).
  if (isCancelled()) return []
  onProgress(T.comparando)
  const index = await buildFromDb(db, (done, total) => onProgress(T.leyendoHuellas, done, total))
  // las huellas enteras se leen de la base solo para los pares candidatos (y se guardan mientras dura la búsqueda)
  const fps = new Map<number, Uint32Array | null>()
  const fpOf = (id: number) => {
    if (!fps.has(id)) fps.set(id, fingerprintOf(db, id))
    return fps.get(id) ?? null
  }
  const versionPairs: [number, number, string][] = []
  const soundSim = new Map<string, number>() // "a|b" → parecido, para mostrar
  const pairs = await index.pairsAsync(undefined, (done, total) => onProgress(T.buscandoParecidos, done, total), isCancelled)
  for (let k = 0; k < pairs.length; k++) {
    if (k % 2000 === 0) { if (isCancelled()) return []; onProgress(T.comparando, k, pairs.length) }
    const p = pairs[k]
    const a = byId.get(index.ids[p.a]), b = byId.get(index.ids[p.b])
    const fa = a && fpOf(a.id), fb = b && fpOf(b.id)
    if (!a || !b || !fa || !fb) continue
    let al = bestAlignment(fa, fb, p.offset)
    let rel = soundRelation(al, a.duration, b.duration, fa.length, fb.length)
    // suenan igual pero el nombre dice otra toma (un instrumental, un remix, en vivo; dupnames.ts otraToma): va a Versiones, que nunca se tiran
    if (rel === 'same' && otraToma(a, b)) { versionPairs.push([a.id, b.id, sharedWhy(al)]); continue }
    if (rel === 'same') { soundSim.set(`${Math.min(a.id, b.id)}|${Math.max(a.id, b.id)}`, al.sim); if (dup.find(a.id) !== dup.find(b.id)) link(a.id, b.id, 'sonido') }
    // un set largo "comparte" un pedazo con cada tema que tiene adentro: no es una versión de ninguno (y los encadenaría a todos)
    if (rel === 'same' || isSet(a) || isSet(b)) continue
    // si no son el mismo audio, se mira qué comparten de verdad (una intro o un sample cuenta; un tramo de solo bombo, no)
    al = withShared(fa, fb, al)
    rel = soundRelation(al, a.duration, b.duration, fa.length, fb.length)
    if (rel === 'version') versionPairs.push([a.id, b.id, sharedWhy(al)])
  }

  // 4) Probables por nombre: mismos artista y título (normalizados) y duración parecida (±3 s o 2 %, el mismo
  //    margen que por sonido: el FLAC y el MP3 de "Madonna - Music" difieren 3,4 s). Si los dos tienen huella y suenan distinto, NO es un duplicado (un tema con el nombre cambiado, otra versión): va a Versiones.
  //    Si la huella confirma que suenan igual, se acepta hasta ±10 s o 4 % (closeLength: la intro de un video, aplausos, silencio
  //    de más); van como probables, con un aviso para escucharlos antes de elegir.
  onProgress(T.buscandoMismoTema)
  const byName = new Map<string, Row[]>()
  for (const r of rows) {
    if (!r.artist || !r.title || (r.duration != null && r.duration < SHORT_SECONDS)) continue // los muy cortos, en el paso 4b
    const key = `${normalize(r.artist)}|${normalize(song(r))}`
    if (key.length < 5) continue
    byName.set(key, [...(byName.get(key) ?? []), r])
  }
  const soundSays = (a: Row, b: Row): 'same' | 'longer' | 'different' | 'unknown' => {
    const fa = a.printed ? fpOf(a.id) : null, fb = b.printed ? fpOf(b.id) : null
    if (!fa || !fb) return 'unknown'
    // el índice ya encontró los que suenan igual; acá se confirma con una búsqueda de corrimientos de ±10 s
    let best: Alignment | null = null
    for (let off = -80; off <= 80; off += 4) { const x = bestAlignment(fa, fb, off, 2); if (!best || x.matched > best.matched || (x.matched === best.matched && x.sim > best.sim)) best = x }
    if (soundRelation(best!, a.duration, b.duration, fa.length, fb.length) === 'same') return 'same'
    if (sameAudioLonger(best!, a.duration, b.duration, fa.length, fb.length)) return 'longer' // igual, pero uno dura más
    // "distinto" solo si no se parecen en ningún corrimiento; si se parecen pero no alcanza (otro master, techno que se
    // parece a todo), la huella no decide y queda lo que dicen los tags
    return best!.sim < DIFFERENT_SIM ? 'different' : 'unknown'
  }
  for (const g of byName.values()) {
    if (g.length < 2) continue
    // se separan por duración: una versión de 3:30 y otra de 7:00 (extended) no son el mismo archivo
    const sorted = [...g].sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0))
    let cluster: Row[] = []
    const flush = () => {
      for (let i = 0; i < cluster.length; i++) {
        for (let j = i + 1; j < cluster.length; j++) {
          const a = cluster[i], b = cluster[j]
          if (dup.find(a.id) === dup.find(b.id) || namesSayDifferent(a, b)) continue
          const s = soundSays(a, b)
          if (!sameLength(a.duration ?? 0, b.duration ?? 0)) { if (s === 'longer' && !otraToma(a, b)) link(a.id, b.id, 'largo'); continue } // solo con la huella
          if (s === 'different') versionPairs.push([a.id, b.id, T.suenanDistinto])
          else if (otraToma(a, b)) versionPairs.push([a.id, b.id, T.otraVersion]) // en vivo contra estudio, otra mezcla
          else link(a.id, b.id, s === 'same' ? 'sonido' : 'nombre')
        }
      }
      cluster = []
    }
    for (const r of sorted) {
      const prev = cluster.length ? cluster[cluster.length - 1].duration ?? 0 : null, cur = r.duration ?? 0
      if (prev != null && !closeLength(cur, prev)) flush()
      cluster.push(r)
    }
    flush()
  }

  // 4b) Muy cortos (un efecto, un grito, un jingle): la huella acústica no existe por debajo de ~3 s y la comparación por
  //     sonido pide 10 s. Si no son el mismo audio bit a bit (paso 2), se juntan por nombre (los tags o, sin tags, el
  //     nombre del archivo) y casi la misma duración, como probables y con aviso.
  const byShort = new Map<string, Row[]>()
  for (const r of rows) {
    if (r.duration == null || r.duration >= SHORT_SECONDS) continue
    const name = r.artist && r.title ? `${normalize(r.artist)}|${normalize(song(r))}` : normalize(fileStem(r.rel))
    if (name.length < 3 || GENERIC_TITLES.has(name)) continue
    byShort.set(name, [...(byShort.get(name) ?? []), r])
  }
  for (const g of byShort.values()) {
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        const a = g[i], b = g[j], da = a.duration!, db = b.duration!
        if (dup.find(a.id) !== dup.find(b.id) && Math.abs(da - db) <= Math.max(0.2, 0.05 * Math.max(da, db))) link(a.id, b.id, 'corto')
      }
    }
  }

  // 5) Versiones por nombre: mismo artista y el mismo título "núcleo" (sin "(Remix)", "- Radio Edit", "(En vivo)"…).
  const byCore = new Map<string, Row[]>()
  for (const r of rows) {
    if (!r.artist || !r.title) continue
    const core = titleCore(song(r), r.artist)
    if (core.length < 3 || GENERIC_TITLES.has(core)) continue
    const key = `${normalize(r.artist)}|${core}`
    byCore.set(key, [...(byCore.get(key) ?? []), r])
  }
  for (const g of byCore.values()) {
    if (g.length > 40) continue // 40 "versiones" del mismo título: es un título genérico, no un tema
    for (let i = 0; i < g.length; i++) {
      for (let j = i + 1; j < g.length; j++) {
        const a = g[i], b = g[j]
        if (dup.find(a.id) !== dup.find(b.id) && !isSet(a) && !isSet(b) && !namesSayDifferent(a, b)) versionPairs.push([a.id, b.id, T.otraVersion])
      }
    }
  }

  // ---------- armar los grupos ----------
  onProgress(T.armando)
  for (const [a, , how] of pairEdges) { const r = dup.find(a); edges.set(r, new Set([...(edges.get(r) ?? []), how])) }
  const playlists = playlistsOf(db)
  // qué es cada tema para el módulo que contesta (core/identidad): sus pruebas, si es parte de un disco y lo que ya se contestó
  const enCarpeta = rows.map((r) => ({ id: r.id, rel: r.rel, album: r.album, track: r.track, artist: r.artist, ext: r.ext, sampleRate: r.sampleRate ?? null, bits: r.bits }))
  const parte = partesDeDisco(enCarpeta), numerada = carpetasNumeradas(enCarpeta), hermanos = hermanosDe(enCarpeta)
  const codigos = codigosDe(db), dejados = dejadosRepetidos(db)
  // lo medido vale si el análisis es del archivo de hoy (`corr` ya viene así); un archivo de un solo canal es mono sin medir nada
  const tema = (r: Row): Tema => ({ id: r.id, rel: r.rel, artist: r.artist, title: r.title, album: r.album, track: r.track, duration: r.duration, md5: r.md5, sha: shaDe.get(r.id) ?? null, canales: claseCanales(r.channels, r.corr), isrc: codigos(r.id), sinNumerar: !numerada(r.rel),
    corr: r.channels === 1 ? 1 : r.corr, lufs: r.corr == null ? null : r.lufs, lra: r.corr == null ? null : r.lra })
  const sonido = (a: Tema, b: Tema) => compararSonido(byId.get(a.id)!.printed ? fpOf(a.id) : null, byId.get(b.id)!.printed ? fpOf(b.id) : null, a.duration, b.duration)
  const toItem = (r: Row): DupItem => ({
    id: r.id, rel: r.rel, ext: r.ext, size: r.size, kbps: r.kbps, duration: r.duration, grade: r.grade, kind: r.kind,
    tagged: !!(r.artist && r.title), artist: r.artist, title: r.title, playlists: playlists(r.id), inAlbum: parte(r.id) === 'si',
    clipEvents: r.clipEvents, lufs: r.lufs, cutoff: r.cutoff, encoder: r.encoder, sampleRate: r.sampleRate, canales: claseCanales(r.channels, r.corr),
    // un FLAC con la suma mal (core/flac-suma.ts) está dañado por dentro, y a uno cortado le falta un pedazo: pierden igual que uno con huecos
    gaps: /,(gaps|flac_suma|cortado),/.test(',' + (r.flags ?? '') + ','),
  })
  const groups: DupGroup[] = []
  const keeperOf = new Map<number, number>() // raíz del grupo de duplicados → el que se queda
  const otras: [number, number, string][] = [] // lo que el módulo saca de un grupo por ser otra versión del que queda
  for (const ids of dup.components(pairEdges.flatMap(([a, b]) => [a, b]))) {
    const uniq = [...new Set(ids)]
    if (uniq.length < 2) continue
    const items = uniq.map((id) => toItem(byId.get(id)!)), item = new Map(items.map((i) => [i.id, i]))
    const how = edges.get(dup.find(uniq[0])) ?? new Set<Edge>()
    const d = decidirGrupo(uniq.map((id) => ({ ...tema(byId.get(id)!), disco: parte(id), hermanos: hermanos(id), dejado: dejados.has(id) })), pickKeeper(items), { sonido })
    keeperOf.set(dup.find(uniq[0]), d.keep)
    for (const o of d.otras) otras.push([d.keep, o.id, o.motivo])
    // lo que se propone, en dos grupos con el mismo «queda»: los idénticos ('exact': probado) y los que suenan igual ('quality':
    // no se sabe si son la misma versión; qué se hace con cada uno, core/identidad/grupo.ts)
    for (const [c, sobran, level] of [d, ...d.gemelos].flatMap((x) => [[x, x.identicos, 'exact'], [x, x.iguales, 'quality']] as [typeof x, number[], DupLevel][])) {
      if (!sobran.length) continue
      const claros = [c.keep, ...sobran].map((id) => item.get(id)!)
      const sims = claros.flatMap((x) => claros.map((y) => soundSim.get(`${x.id}|${y.id}`))).filter((x): x is number => x != null)
      groups.push({ level, items: claros, keep: c.keep, label: T[level], why: level === 'exact' ? [how.has('archivo') ? T.porArchivo : '', how.has('audio') || !how.has('archivo') ? T.porAudio : ''].filter(Boolean).join('; ') : T.porSonido, warning: titlesDisagree(claros) ? T.titulosDistintos : null, similarity: sims.length ? Math.min(...sims) : null })
    }
    // «Para mirar»: no se sabe, o algo frena (es parte de un disco, ya dijo que no). Sin tildar y sin copia recomendada
    if (d.mirar.length) {
      const dudosos = [d.keep, ...d.mirar.map((m) => m.id)].map((id) => item.get(id)!)
      groups.push({
        decidir: true, level: 'probable', items: dudosos, keep: null, label: T.probable, why: [...new Set(d.mirar.map((m) => m.motivo))].join('; '),
        warning: titlesDisagree(dudosos) ? T.titulosDistintos : how.has('corto') ? T.muyCortos : how.has('largo') ? T.unoDuraMas(dudosos.length > 2, secs(dudosos)) : null, similarity: null,
      })
    }
  }

  // Versiones: de cada grupo de duplicados va solo el que se queda (son grabaciones distintas, no copias).
  const vers = new Groups()
  const reasons = new Map<number, Set<string>>()
  // (lo que el módulo sacó de un grupo por ser otra versión va él mismo, no el que queda en su lugar)
  const aparte = new Set(otras.map((o) => o[1]))
  const rep = (id: number) => (aparte.has(id) ? id : keeperOf.get(dup.find(id)) ?? id)
  for (const [a, b, why] of [...versionPairs, ...otras]) {
    const x = rep(a), y = rep(b)
    if (x === y) continue
    vers.join(x, y)
    reasons.set(x, new Set([...(reasons.get(x) ?? []), why]))
  }
  for (const [x, w] of reasons) { const r = vers.find(x); if (r !== x) { reasons.set(r, new Set([...(reasons.get(r) ?? []), ...w])); reasons.delete(x) } }
  for (const ids of vers.components([...versionPairs, ...otras].flatMap(([a, b]) => [rep(a), rep(b)]))) {
    const uniq = [...new Set(ids)]
    if (uniq.length < 2) continue
    const items = uniq.map((id) => toItem(byId.get(id)!)).sort((a, b) => (a.duration ?? 0) - (b.duration ?? 0))
    groups.push({ level: 'version', items, keep: null, label: T.version, why: [...(reasons.get(vers.find(uniq[0])) ?? [])].join('; '), warning: null, similarity: null })
  }

  const ORDER: Record<DupLevel, number> = { exact: 0, quality: 1, probable: 2, version: 3 }
  return groups.sort((a, b) => ORDER[a.level] - ORDER[b.level] || a.items[0].rel.localeCompare(b.items[0].rel))
}

/** Qué comparten dos versiones por sonido: "comparten 40 s de audio" o, si es poco, "comparten un pedazo de 12 s". */
function sharedWhy(al: Alignment): string {
  const s = Math.round((al.shared ?? al.matched) / FRAMES_PER_SECOND)
  const moved = Math.abs(al.offset) > 2 * FRAMES_PER_SECOND ? T.corrido(Math.round(Math.abs(al.offset) / FRAMES_PER_SECOND)) : ''
  return s < VERSION_SECONDS ? T.compartenPedazo(s, moved) : T.compartenAudio(s, moved)
}

/** Cuánto más dura el más largo de un grupo ("6 s"). */
const secs = (items: DupItem[]) => { const d = items.map((i) => i.duration ?? 0); return `${Math.round(Math.max(...d) - Math.min(...d))} s` }

/** Nombres de las playlists comunes donde está cada tema (para ver qué se pierde o se pasa al que se queda). */
function playlistsOf(db: Db): (id: number) => string[] {
  const rows = db.prepare(
    `SELECT pi.file_id AS id, p.name FROM playlist_items pi JOIN playlists p ON p.id = pi.playlist_id ORDER BY p.name`,
  ).all() as { id: number; name: string }[]
  const by = new Map<number, string[]>()
  for (const r of rows) by.set(r.id, [...(by.get(r.id) ?? []), r.name])
  return (id) => by.get(id) ?? []
}
