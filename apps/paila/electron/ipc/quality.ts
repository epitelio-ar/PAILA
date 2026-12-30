// IPC de "mejorar la calidad": reemplazo de un tema por otro mejor y lista de deseos por disco (la Bandeja y la lista por tema: ipc/inbox.ts).
import fs from 'node:fs'
import path from 'node:path'
import { dialog, shell } from 'electron'
import { pedido } from '../pedidos'
import { describeCandidate } from '@paila/core/replace'
import { reemplazarAMano } from '@paila/core/sonido-reemplazos'
import { compararDuracion } from '@paila/core/better'
import { WorkerPool } from '@paila/core/analysis/pool'
import type { WishStatus } from '@paila/core/wishlist'
import { audioUrl, spectrogram } from '../media'
import type { Ctx } from '../context'
import { textos } from '@paila/shared/idioma'
import { fechaDeStat } from '@paila/core/fecha-archivo'
import { canalesDe, canalesDeTema, otraMezcla } from '@paila/core/identidad/mezcla'
import { fraseMezcla } from '@paila/shared/canales'

// Lo que se ve al elegir el archivo nuevo para reemplazar uno (la ventana y los avisos de la comparación).
const T = textos({
  elegi: { es: 'Elegí el archivo nuevo', en: 'Choose the new file' },
  noDisponible: { es: 'El tema no está disponible', en: "The track isn't available" },
  // con dirección (14/12): «cortado» solo si el nuevo es más corto; «otra versión, más larga» si es más largo
  duracionMenos: {
    es: (a: number, b: number) => `El nuevo dura menos (${b} s contra ${a} s el actual): puede estar cortado o ser otra versión.`,
    en: (a: number, b: number) => `The new one is shorter (${b} s versus ${a} s now): it may be cut short or another version.`,
  },
  duracionMas: {
    es: (a: number, b: number) => `El nuevo dura más (${b} s contra ${a} s el actual): puede ser otra versión, más larga, o tener silencio de más.`,
    en: (a: number, b: number) => `The new one is longer (${b} s versus ${a} s now): it may be another, longer version, or have extra silence.`,
  },
  noMejora: { es: 'El archivo nuevo no tiene mejor nota que el actual: no parece una mejora.', en: "The new file doesn't have a better grade than the current one: it doesn't look like an improvement." },
  volumen: {
    es: (db: string) => `El volumen cambia ${db} dB: probablemente es otro master (otra edición del sonido).`,
    en: (db: string) => `The volume changes by ${db} dB: it's probably a different master (another mix of the sound).`,
  },
})

const RANK: Record<string, number> = { 'A+': 0, A: 1, B: 2, C: 3, D: 4, F: 5 }

export function registerQuality(c: Ctx) {
  const { lib, replacer, wishlist } = c

  // ---- reemplazo ----
  pedido('rep:pick', async () => {
    const r = await dialog.showOpenDialog(c.win()!, { title: T.elegi, properties: ['openFile'], filters: [{ name: 'Audio', extensions: ['flac', 'wav', 'aiff', 'aif', 'mp3', 'm4a', 'ogg', 'opus', 'alac'] }] })
    return r.canceled ? null : r.filePaths[0] ?? null
  })
  pedido('rep:compare', async (_e, id: number, candidate: string) => {
    const cur = lib.trackFile(id)
    if (!cur) throw new Error(T.noDisponible)
    const tmp = new WorkerPool(path.join(__dirname, 'analysis-worker.js'), 1)
    try {
      const cand = await describeCandidate(tmp, c.ffprobe, c.ffmpeg, candidate)
      const a = lib.getAnalysis(id)
      const row = lib.tracks(id)[0]
      const spectroDir = path.join(c.userData, 'spectro')
      const curDur = row[10] as number | null
      const side = async (file: { path: string; size: number; mtime: number; ext: string; codec: string | null }, key: number, dur: number | null) => {
        try { return await spectrogram(c.ffmpeg, spectroDir, key, file, true, dur) } catch { return null }
      }
      const cst = fs.statSync(candidate)
      const [specCur, specNew] = await Promise.all([side(cur, id, curDur), side({ path: candidate, size: cst.size, mtime: fechaDeStat(cst), ext: cand.ext, codec: cand.codec }, -1, cand.duration)])
      const warnings: string[] = []
      const mezcla = otraMezcla(canalesDeTema(lib.db, id), canalesDe(cand.channels, cand.stereoCorr))
      if (mezcla) warnings.push(`${fraseMezcla(mezcla)}.`)
      // la misma vara de duración que la Bandeja y NAPIA (core/better.ts): ±3 s o 2 %
      const largo = compararDuracion(cand.duration || null, curDur || null)
      if (largo.tipo !== 'igual') warnings.push((largo.tipo === 'corta' ? T.duracionMenos : T.duracionMas)(Math.round(curDur!), Math.round(cand.duration!)))
      if (a?.grade && (RANK[cand.grade] ?? 9) >= (RANK[a.grade] ?? 9)) warnings.push(T.noMejora)
      if (a?.lufs != null && cand.lufs != null && Math.abs(a.lufs - cand.lufs) >= 2) warnings.push(T.volumen(Math.abs(a.lufs - cand.lufs).toFixed(1)))
      return {
        current: { ext: cur.ext, codec: cur.codec, kbps: row[9] as number | null, sampleRate: row[6] as number | null, bits: row[7] as number | null, duration: curDur, size: cur.size, grade: a?.grade ?? null, label: a?.isLabel ?? null, lufs: a?.lufs ?? null, cutoff: a?.cutoff ?? null, why: a?.why ?? [], spectrogram: specCur },
        candidate: { path: candidate, ext: cand.ext, codec: cand.codec, kbps: cand.kbps, sampleRate: cand.sampleRate, bits: cand.bits, duration: cand.duration, size: cand.size, grade: cand.grade, label: cand.label, lufs: cand.lufs, cutoff: cand.cutoff, why: cand.why, spectrogram: specNew, artist: cand.artist, title: cand.title },
        warnings,
        audio: { current: audioUrl(lib, id), candidate: c.urlCandidato(candidate) },
        lugares: replacer.lugares(id, candidate),
      }
    } finally { await tmp.close() }
  })
  pedido('rep:apply', async (_e, id: number, candidate: string, o: { keepTags: boolean; keepCover: boolean; sameName: boolean }) => {
    return c.withPaused(async () => (await reemplazarAMano({ replacer, wanted: c.wanted }, id, candidate, o)).newRel)
  })
  pedido('rep:list', () => replacer.list())
  pedido('rep:undo', (_e, id: number) => c.withPaused(() => replacer.undo(id)))

  // ---- lista de deseos ----
  pedido('wl:list', (_e, g: 'C' | 'D' | 'F') => wishlist.list(g))
  pedido('wl:status', (_e, k: string, s: WishStatus, n?: string) => wishlist.setStatus(k, s, n))
  pedido('wl:open', (_e, site: string, a: string, b: string) => shell.openExternal(wishlist.searchUrl(site, a, b)))
}
