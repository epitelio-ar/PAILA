// "Arreglar nombres y tags", paso 2: artista, título, n.º de tema, año y álbum desde el nombre del archivo, solo donde faltan.
// Cada carpeta acepta los formatos que encajan en varios de sus archivos; lo que podría estar al revés o es dudoso no se
// propone: va a "para mirar a mano". Las reglas de texto están en names.ts y artists.ts.
import path from 'node:path'
import { ArtistSpelling } from './artists'
import { cleanBase, fold, isSite, tidySpaces, unbalanced, underscoreDoubt, prepName } from './names'
import { parsePattern } from './tagactions'
import { titleMatch } from './official'
import { stripAlbumPrefix } from './dupnames'
import { cleanArtist, folderOrders } from './tidy-orden'
import type { TagField } from './tagio'
import { blank, folderOf } from './tidy-steps'
import { fixBrokenTags } from './tidy-broken'
import { completarDesdeNombre, esElMismoDato } from './nombre-en-disco'
import { TN, TRACK_ARTIST, TRACK_TITLE, fromName } from './tidy-nombre-leido'
import type { TidyCtx, TidyRow as Row } from './tidy'
import { textos } from '@paila/shared/idioma'

// los motivos y avisos que se ven en "para mirar a mano" y en "se proponen con un aviso"
const T = textos({
  dosEspacios: { es: 'Artista y título estaban separados solo por dos espacios (ahí había un signo que Windows no deja usar)', en: 'Artist and title were only separated by two spaces (there was a symbol there that Windows does not allow)' },
  guionBajo: { es: 'El nombre tenía "_" en lugar de los espacios: se puede leer, pero no es seguro', en: 'The name had "_" instead of spaces: it can be read, but it is not certain' },
  rehecho: { es: (d: string) => `Lo había completado PAILA el ${d} con reglas que tenían errores; ahora sale distinto`, en: (d: string) => `PAILA had filled it in on ${d} with rules that had mistakes; now it comes out different` },
  trackArtista: { es: (a: string) => `El artista era "${a}": es el n.º de tema, no un artista`, en: (a: string) => `The artist was "${a}": that is the track number, not an artist` },
  enCarpeta: { es: (d: string) => `; el disco está en la carpeta de ${d}`, en: (d: string) => `; the album is in the folder for ${d}` },
  carpetaArriba: { es: (d: string) => `. ¿Es de "${d}", la carpeta de arriba?`, en: (d: string) => `. Is it by "${d}", the folder above?` },
  cortado30: { es: 'El título estaba cortado en 30 letras (tags viejos); el nombre del archivo lo trae entero', en: 'The title was cut off at 30 letters (old tags); the file name has it whole' },
  cortadoExt: { es: 'El título estaba cortado en 30 letras (tags viejos) y arrastraba un pedazo de la extensión del archivo', en: 'The title was cut off at 30 letters (old tags) and carried a piece of the file extension' },
  empiezaNum: { es: 'El título empezaba con el n.º de tema', en: 'The title started with the track number' },
  discoNumero: { es: 'El título repetía adelante el disco y el n.º de tema', en: 'The title repeated the album and the track number at the start' },
})

// Del más específico al más general. Los que no traen artista solo completan título y n.º de tema.
const PATTERNS = [
  '%n% - %artista% - %titulo%', '%n%. %artista% - %titulo%', '%n% %artista% - %titulo%', '%artista% - %titulo%',
  '%n%. %titulo%', '%n% - %titulo%', '%n% %titulo%', '%n%-%titulo%',
]

const STRONG = new Set(['%n% - %artista% - %titulo%', '%artista% - %titulo%'])


// 2) del nombre del archivo, solo donde faltan artista o título. En cada carpeta se aceptan los formatos que encajan en
//    varios archivos y cada archivo usa el más específico que le sirve ("1. Plan B - Tema" y "Otro - Tema" conviven).
export function fillFromFilenames(c: TidyCtx) {
  const { rows, on, isSet, val, setField, doubt, authored, pailas } = c
  // un "artista" que es el nombre de una página ("m.youtube.com") o el n.º de tema ("Track01", con el título "Track01 - Billy":
  // un disco de Luca Prodan, 22/10) cuenta como vacío
  const missing = (id: number, f: TagField) => blank(val(id, f)) || (f === 'artist' && (isSite(val(id, f)!) || TRACK_ARTIST.test(val(id, f)!.trim())))
    || (f === 'title' && TRACK_TITLE.test(val(id, f)!)) || pailas(id, f)
  const byDir = new Map<string, Row[]>()
  for (const r of rows) if (!isSet.has(r.id) && (missing(r.id, 'artist') || missing(r.id, 'title'))) byDir.set(folderOf(r.rel), [...(byDir.get(folderOf(r.rel)) ?? []), r])
  const ambiguous = new Set<number>() // "100 BPM - A - B": no se sabe cuál es el artista; se decide más abajo con los artistas conocidos
  const parse = (t: Row, p: string) => {
    try {
      const prepped = prepName(t.rel)
      const bpm = prepped !== t.rel && p.includes('%artista%') && p.includes('%titulo%')
      if (bpm && p !== '%artista% - %titulo%') return null
      const file = prepped.slice(prepped.lastIndexOf('/') + 1)
      const ext = path.extname(file)
      const r = parsePattern(cleanBase(file.slice(0, file.length - ext.length)) + ext, p)
      // un artista que es solo un número ("01 - Tema") o "Track03" es en realidad el n.º de tema
      if (r?.artist && /^(?:track|pista)?\s*\d{1,3}$/i.test(r.artist.trim())) {
        if (p !== '%artista% - %titulo%' || !/^(?:track|pista)/i.test(r.artist.trim())) return null
        return { track: r.artist.replace(/\D/g, ''), title: r.title } as Partial<Record<TagField, string>>
      }
      // "1 - Fragilidad (Malpaso - Para otro lado)": un corte adentro de un paréntesis no separa artista y título
      if (r?.artist && unbalanced(r.artist)) return null
      if (r && bpm) ambiguous.add(t.id)
      return r
    } catch { return null }
  }
  // Si no encaja ningún formato: "Las Pastillas Del Abuelo-La Doctora II" (empieza con el nombre de la carpeta, que es el
  // artista) o "Rusherking  LOBA" (dos espacios donde había un signo; eso no es seguro y queda para mirar a mano).
  const fallbackDoubt = new Map<number, string>()
  const fallback = (t: Row): Partial<Record<TagField, string>> | null => {
    const file = t.rel.slice(t.rel.lastIndexOf('/') + 1)
    const name = cleanBase(file.slice(0, file.length - path.extname(file).length))
    const dir = folderOf(t.rel).split('/').pop() ?? ''
    if (dir && name.length > dir.length && fold(name.slice(0, dir.length)) === fold(dir)) {
      const rest = name.slice(dir.length).match(/^\s*-\s*(.+)$|^\s{2,}(.+)$/)
      if (rest) return { artist: dir, title: rest[1] ?? rest[2] }
    }
    const gaps = name.match(/\S\s{2,}\S/g) ?? []
    if (gaps.length === 1 && !/\s-\s/.test(name)) {
      const [a, b] = name.split(/\s{2,}/)
      fallbackDoubt.set(t.id, T.dosEspacios)
      return { artist: a, title: b }
    }
    return null
  }
  // primera pasada: qué formato le toca a cada archivo
  const parsed = new Map<number, Partial<Record<TagField, string>>>()
  const dirTrackOk = new Map<string, boolean>()
  for (const [dir, targets] of byDir) {
    // los dos formatos de siempre valen aunque haya un solo archivo así; los otros, si encajan en varios de la carpeta
    const accepted = PATTERNS.filter((p) => STRONG.has(p) || targets.filter((t) => parse(t, p)).length >= Math.min(2, targets.length))
    const nums: number[] = []
    for (const t of targets) {
      const p = accepted.find((q) => parse(t, q))
      const x = p ? parse(t, p)! : fallback(t)
      if (!x) continue
      parsed.set(t.id, x)
      if (x.track) nums.push(parseInt(x.track, 10))
    }
    // números repetidos ("01 - Paja brava", "01 - Panic show"…): la carpeta no es un disco y esos números no son el n.º de tema
    dirTrackOk.set(dir, nums.length - new Set(nums).size <= Math.floor(nums.length * 0.2))
  }
  // los artistas que ya se conocen (tags, carpetas y lo leído de los nombres) sirven para ver si un nombre está al revés
  const spell = new ArtistSpelling()
  // (lo que puso PAILA y se va a recalcular no cuenta: si estaba al revés, "SOLTERO" parecería un artista conocido)
  for (const r of rows) { if (!pailas(r.id, 'artist')) spell.addTag(r.artist); for (const seg of folderOf(r.rel).split('/')) spell.addFolder(seg) }
  // el orden de los "NN - A - B" se decide por carpeta, antes de sumar lo leído de los nombres (ahí puede haber temas, no artistas)
  const orders = folderOrders(byDir, parsed, spell)
  for (const [dir, targets] of byDir) for (const t of targets) {
    const x = parsed.get(t.id)
    if (x?.artist && x.title && !(x.track && orders.has(dir))) spell.addTag(cleanArtist(x.artist))
  }

  for (const t of rows) {
    const x = parsed.get(t.id)
    if (!x) continue
    const tagArtist = missing(t.id, 'artist') ? null : val(t.id, 'artist')
    const fn = fromName(x, t, tagArtist, spell, dirTrackOk.get(folderOf(t.rel)) ?? true, ambiguous.has(t.id), x.track ? orders.get(folderOf(t.rel)) : undefined, missing(t.id, 'title') ? null : val(t.id, 'title'))
    if (!fn.doubt && fallbackDoubt.has(t.id)) fn.doubt = fallbackDoubt.get(t.id)!
    // "01-flowanastasia_and_nymfo-river_flows": "_" en lugar de los espacios; se lee, pero no es seguro (para mirar a mano)
    const raw = path.basename(t.rel, path.extname(t.rel))
    if ((!fn.doubt || fn.doubt === TN.ordenDuda) && !/\s/.test(raw) && raw.includes('_') && raw.includes('-')) { fn.doubt = T.guionBajo; fn.doubtFields = undefined }
    const fill = (f: TagField, v: string | undefined, note?: string) => {
      if (!v || !missing(t.id, f)) return
      const before = val(t.id, f)
      // lo que puso PAILA ya estaba bien y lo nuevo solo le suma un "_" (un signo que Windows no deja en el nombre): se deja como
      // está y lo que iba ahí ("?", ":") queda para mirar a mano. "CUÁNTOS TÉRMINOS" no pasa a "CUÁNTOS TÉRMINOS_".
      if (pailas(t.id, f) && before && tidySpaces(v.replace(/_/g, ' ')) === tidySpaces(before)) {
        const u = underscoreDoubt(v, f)
        if (u && u.to !== before) doubt(t, f, u.to, u.kind)
        return
      }
      const redo = pailas(t.id, f) && before !== v
        ? T.rehecho(authored.get(`${t.id}|${f}`)!.date) : undefined
      setField(t, f, v, 'filename', [note, redo].filter(Boolean).join(' · ') || undefined)
    }
    if (fn.doubt) {
      const fields: ('artist' | 'title')[] = fn.doubtFields ?? ['artist', 'title']
      for (const f of fields) { const v = fn[f]; if (v && missing(t.id, f)) doubt(t, f, v, fn.doubt) }
      if (!fn.doubtFields) continue
    }
    // con la regla "marcas" la marca se saca más abajo: no hace falta avisarla
    const note = [...fn.notes, ...(fn.markNote && !on.has('marcas') ? [fn.markNote] : [])].join(' · ') || undefined
    if (!fn.doubtFields?.includes('artist')) fill('artist', fn.artist, note)
    if (!fn.doubtFields?.includes('title')) fill('title', fn.title, note)
    fill('track', fn.track)
    fill('year', fn.year)
    fill('album', fn.album)
  }

  // El artista "Track01": si la carpeta del disco dice de quién es ("Luca Prodan/PERDEDORES HERMOSOS - LUCA PRODAN"), ese es
  // el artista; si no, queda para mirar a mano (lo que diga la carpeta de arriba puede ser un género: "Rock").
  for (const t of rows) {
    const a = val(t.id, 'artist')
    if (isSet.has(t.id) || !a || !TRACK_ARTIST.test(a.trim())) continue
    const parts = folderOf(t.rel).split('/'), albumDir = parts[parts.length - 1] ?? '', artistDir = parts.length > 1 ? parts[parts.length - 2] : ''
    const why = T.trackArtista(a.trim())
    if (artistDir && fold(albumDir).includes(fold(artistDir))) setField(t, 'artist', artistDir.trim(), 'filename', why + T.enCarpeta(artistDir.trim()))
    else if (artistDir) doubt(t, 'artist', artistDir.trim(), why + T.carpetaArriba(artistDir.trim()))
  }

  // Títulos cortados en 30 letras (tags viejos ID3v1: "Voy A Bailar A La Nave Del Olv") cuando el nombre del archivo trae
  // el mismo título entero: se completa sin internet. Solo si el artista del nombre es el del tag (o el nombre es solo el título).
  for (const t of rows) {
    const cur = val(t.id, 'title')?.trim()
    if (isSet.has(t.id) || !cur || cur.length < 29 || cur.length > 30) continue
    const x = parse(t, '%n% - %artista% - %titulo%') ?? parse(t, '%artista% - %titulo%')
    const file = t.rel.slice(t.rel.lastIndexOf('/') + 1)
    const tagArtist = val(t.id, 'artist')
    const full = x?.title && x.artist && esElMismoDato(cleanArtist(x.artist), tagArtist) ? x.title.trim()
      : cleanBase(file.slice(0, file.length - path.extname(file).length)).trim()
    // lo que el tag ya tenía se queda como está (un "?" o un ":" que el nombre del archivo no puede llevar): el nombre pone lo que falta
    if (titleMatch(cur, full) === 'cut') setField(t, 'title', completarDesdeNombre(cur, full) ?? full, 'filename', T.cortado30)
    // el título se armó con el nombre del archivo y el corte cayó en la extensión: "Nuestro amo juega al esclavo.m" (corrida del
    // 22/10). Lo de antes del punto es el título entero. Solo un pedazo de la extensión del archivo ("La_Original.mp3" es un título)
    else {
      const ext = path.extname(file).toLowerCase(), dot = cur.lastIndexOf('.')
      const tail = dot > 0 ? cur.slice(dot).toLowerCase() : ''
      if (tail.length >= 2 && tail.length < ext.length && ext.startsWith(tail) && cur.slice(0, dot).trim()) setField(t, 'title', cur.slice(0, dot).trim(), 'filename', T.cortadoExt)
    }
  }

  // El n.º de tema pegado adelante del título: "05- El mismo canal", "07 Donde esconder tantas manos", "04 - SOY CORDOBES"
  // (corrida del 22/10: ~40 temas). Tiene que ser el mismo n.º del tag de tema o del principio del nombre del archivo, y venir con
  // cero adelante o un signo ("07 ", "05-", "12. "); sin eso, solo un n.º de dos cifras ("10 Ella No Vea La Tele") en una carpeta
  // con al menos dos de cero adelante ("01 Viva El Funk"…). "7 Rings", "14 Years" (tema 2), "1 amor - Lali" (en una carpeta con
  // "017 - Queen") o "10 fueron" quedan como están.
  const numbered: { t: Row; title: string; strong: boolean; digits: string }[] = []
  // También después del artista repetido: "Salta La Banca - 12. El Relato", "YSY A - 06. Linaje" → "El Relato", "Linaje". Ahí el
  // nombre del archivo dice lo mismo que el título y no sirve de prueba: solo vale n.º + signo + espacio (como en fromName), así
  // "Closed I - 91-DIVOC" o "no te va gustar - 10 fueron" quedan como están.
  for (const t of rows) {
    let cur = val(t.id, 'title')
    const art = val(t.id, 'artist')?.trim()
    if (isSet.has(t.id) || !cur) continue
    // "Use Your Illusion I - 01 - Right Next Door to Hell": adelante repite el disco y el n.º de tema
    const bare = stripAlbumPrefix(cur, val(t.id, 'album'), val(t.id, 'track'), art, t.rel)
    if (bare) {
      setField(t, 'title', bare.title, 'filename', T.discoNumero)
      if (!val(t.id, 'track')) setField(t, 'track', String(bare.track), 'filename')
      continue
    }
    const after = art && cur.toLowerCase().startsWith(art.toLowerCase()) ? cur.slice(art.length).match(/^\s*[-–]\s*(\d{1,3})\s*[-.)]\s+(\S.*)$/) : null
    if (after && parseInt(after[1], 10) >= 1 && /\p{L}.*\p{L}/u.test(after[2])) { numbered.push({ t, title: after[2].trim(), strong: true, digits: after[1] }); continue }
    const m = cur.match(/^(\d{1,3})(\s*[.\-–]\s*|\s+)(\S.*)$/)
    if (!m || !/\p{L}.*\p{L}/u.test(m[3])) continue
    const n = parseInt(m[1], 10)
    const file = t.rel.slice(t.rel.lastIndexOf('/') + 1).match(/^(\d{1,3})(?!\d)/)
    if (n < 1 || !(n === parseInt(val(t.id, 'track') ?? '', 10) || (file && parseInt(file[1], 10) === n))) continue
    numbered.push({ t, title: m[3].trim(), strong: /^0\d/.test(m[1]) || /[.\-–]/.test(m[2]), digits: m[1] })
  }
  const padded = new Map<string, number>()
  for (const x of numbered) if (/^0\d$/.test(x.digits)) padded.set(folderOf(x.t.rel), (padded.get(folderOf(x.t.rel)) ?? 0) + 1)
  for (const x of numbered) if (x.strong || (x.digits.length === 2 && (padded.get(folderOf(x.t.rel)) ?? 0) >= 2)) setField(x.t, 'title', x.title, 'filename', T.empiezaNum)
  // tags rotos que se arreglan solos: "05.Que" / "ves", "152_Bee Gees", "Various Artists" con "Queen - Bohemian Rhapsody"
  fixBrokenTags(c, spell)
}
