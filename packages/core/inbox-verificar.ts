// La verificación de la Bandeja vigilada (inboxflow.ts): ¿el archivo que llegó es mejor de verdad que el tuyo? La nota y la calidad
// real con la misma vara que NAPIA (better.ts), un FLAC falso o hecho de un archivo como el tuyo, la duración, daños y recortes.
// Aparte de inboxflow.ts por su tope de renglones. Tests: tests/bandeja-vigilada.test.ts y tests/llego-no-sirve.test.ts.
import type { CandidateInfo } from './replace'
import type { DupItem, InboxAviso, InboxCheck, InboxResult } from '@paila/shared/types'
import { beatsOnQuality, compararDuracion, flagList, gapsOverClean, saturaMas, type Copy } from './better'
import { idioma } from '@paila/shared/idioma'
import { MARCAS_FALSO } from '@paila/shared/trackinfo'
import { P, T } from './inboxflow.textos'

const FAKE: readonly string[] = [...MARCAS_FALSO, 'upscaled']
/** Tolerancias de la verificación (plan aprobado el 20/10). La duración y los recortes, en core/better.ts (los comparte NAPIA). */
const MASTER_DB = 2
/**
 * Un FLAC hecho de un MP3 saturado engaña al detector de agudos (la saturación agrega "ruido" arriba, no música). Pero
 * sabemos dónde corta el tuyo: uno hecho a partir de un archivo así conserva un escalón justo ahí y suma poco sonido
 * arriba. Corrida del 20/10: los falsos, escalón de 16 y 57 dB y suman 28 y 19 dB; los buenos pasan lisos (escalón de 0 a
 * 12 dB) y suman de 35 a 96 dB (35: "Cómo le Digo", donde el tuyo es un MP3 de 96 disfrazado y muy saturado).
 */
const WALL_DB = 8
const MIN_GAIN_DB = 40
const NYQUIST = 22050
/** Lo que se sabe del tema de la biblioteca para compararlo. */
export interface OldSide { grade: string | null; duration: number | null; clipEvents: number | null; lufs: number | null; cutoff?: number | null; spectrum?: number[] | null
  /** Las marcas del análisis del tema de la biblioteca ("gaps": tiene huecos). */
  flags?: string | null
  /** Su calidad real en kbps (1411 = CD). */
  effKbps?: number | null }

/** dB promedio de un espectro de 128 puntos (0–22 kHz) entre dos frecuencias. */
function band(sp: number[], from: number, to: number): number {
  const w = NYQUIST / sp.length
  const xs = sp.slice(Math.max(0, Math.floor(from / w)), Math.min(sp.length, Math.ceil(to / w)))
  return xs.length ? xs.reduce((a, x) => a + x, 0) / xs.length : NaN
}

/**
 * ¿El archivo nuevo es mejor de verdad? Mejor nota, o la misma con más calidad real y entero (core/better.ts, la misma vara que
 * NAPIA); un FLAC falso no pasa; la misma duración (compararDuracion: si la huella dice que es el mismo audio, `mismoAudio`, unos
 * segundos más o menos pasan con aviso), no dañado y sin más recortes que el original. Otro master (2 dB o más): pasa con aviso.
 * Si está hecho de un archivo como el tuyo, su nota es la del tuyo: el análisis solo puede darle una «A» que no tiene, y la
 * pantalla mostraba «F → A (Calidad CD real)» en algo que no sirve (el autor, 15/12: «¿la A se equivoca o qué?»).
 */
export function verify(old: OldSide, c: CandidateInfo, opts: { mismoAudio?: boolean } = {}): InboxCheck {
  const problems: string[] = [], problemsEs: string[] = [], avisos: [string, InboxAviso][] = []
  // cada motivo, en el idioma de la pantalla y en castellano (para no-sirvió/motivos.txt)
  const no = (p: { es: string; en: string }) => { problems.push(p[idioma()]); problemsEs.push(p.es) }
  const aviso = (w: string, k: InboxAviso) => avisos.push([w, k])
  // "mejor" con la misma vara que NAPIA cuando baja algo para reemplazar el tuyo (core/better.ts)
  const nueva: Copy = { grade: c.grade, effKbps: c.effKbps ?? null, flags: c.flags }, tuya: Copy = { grade: old.grade, effKbps: old.effKbps ?? null, flags: flagList(old.flags) }
  if (c.flags.includes('damaged')) no(P.danado())
  // con huecos, aunque sean pocos, no reemplaza a uno limpio (el autor, 24/10: entre una con huecos y una limpia, la limpia)
  else if (gapsOverClean(nueva, tuya)) no(P.conHuecos())
  if (c.flags.some((f) => FAKE.includes(f))) no(P.noEsLoQueDice(c.label))
  if (!old.grade) no(P.noAnalizado())
  else if (!beatsOnQuality(nueva, tuya)) {
    no(c.grade === old.grade ? P.mismaNota(c.grade, c.effKbps ?? null, old.effKbps ?? null) : P.noEsMejor(c.grade, c.label, old.grade))
  }
  // la duración, con dirección (corto: cortado; largo: otra versión) y sin descartar el mismo audio por unos segundos (14/12)
  const largo = compararDuracion(c.duration, old.duration, !!opts.mismoAudio), o = Math.round(old.duration ?? 0), n = Math.round(c.duration ?? 0)
  if (largo.tipo === 'casi') aviso(T.duraCasi(o, n), 'duracion')
  else if (largo.tipo !== 'igual') no(largo.tipo === 'corta' ? P.duraMenos(o, n) : P.duraMas(o, n))
  // ¿suma agudos donde el tuyo corta? (solo si el tuyo tiene una pared, el nuevo dice llegar más arriba y no se delató solo)
  const cut = old.cutoff ?? NYQUIST
  let hecho = false
  if (old.spectrum?.length && c.spectrum?.length && cut < NYQUIST - 1500 && (c.cutoff ?? 0) > cut + 500 && !c.flags.some((f) => FAKE.includes(f))) {
    const above = band(c.spectrum, cut + 300, cut + 1500)
    const wall = band(c.spectrum, cut - 1500, cut - 300) - above, gain = above - band(old.spectrum, cut + 300, cut + 1500)
    if (wall >= WALL_DB && gain < MIN_GAIN_DB) { hecho = true; no(P.hechoDelTuyo(cut)) }
  }
  if (saturaMas(c, old)) no(P.masFuerte(c.clipEvents ?? 0, old.clipEvents ?? 0))
  if (old.lufs != null && c.lufs != null && Math.abs(old.lufs - c.lufs) >= MASTER_DB) aviso(T.otroMaster(Math.abs(old.lufs - c.lufs)), 'master')
  const newGrade = hecho && old.grade ? old.grade : c.grade, newLabel = hecho ? T.hechoDelTuyoEtiqueta : c.label
  return { ok: problems.length === 0, newGrade, newLabel, oldGrade: old.grade, problems, problemsEs, notAnalyzed: !old.grade, warnings: avisos.map((a) => a[0]), warningKinds: avisos.map((a) => a[1]) }
}

/**
 * Lo revisado antes del 15/12 guardó la nota del análisis aunque el nuevo estuviera hecho de un archivo como el tuyo: se corrige al
 * leerlo (se reconoce por el motivo en castellano, que no cambia de idioma).
 */
export function hechoDelTuyo(c: InboxCheck) {
  if (!c.oldGrade || !c.problemsEs?.some((p) => p.startsWith(P.hechoDelTuyo(0).es.slice(0, 40)))) return
  c.newGrade = c.oldGrade; c.newLabel = T.hechoDelTuyoEtiqueta
}

/** Un archivo que llegó, como copia de Duplicados (`id`: su lugar en la lista), para elegir entre dos para el mismo tema. */
export const candidateItem = (id: number, r: InboxResult): DupItem => ({
  id, rel: r.name, ext: r.ext, size: r.size, kbps: r.kbps, duration: r.duration, grade: r.check?.newGrade ?? null, kind: 'musica',
  tagged: !!(r.artist && r.title), artist: r.artist, title: r.title, playlists: [], ...r.sound,
})
