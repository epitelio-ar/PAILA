// Auditoría del análisis con casos armados (encargo del autor del 14/12: «hay que revisar el análisis y demás, no puede fallar»).
// Arma con ffmpeg una tanda de archivos de los que se sabe qué son (FLAC de verdad de 16 y 24 bits, MP3 de cada calidad pasados a
// FLAC, inflados, VBR, AAC, Opus, vinilos, 32 kHz, mono, saturados, cortos, mezclas largas, metrónomos para el BPM) y compara lo que
// dice PAILA contra lo que son: la nota, la calidad real («suena como ~N kbps»), el corte de frecuencias, los sellos y las frases.
// Además busca contradicciones entre lo que muestran la ficha, la tabla, el reproductor y Mejorar calidad para el mismo tema.
//
//   node scripts/run-ts.mjs scripts/auditoria-analisis.ts            todo (~2 min con 4 núcleos)
//   node scripts/run-ts.mjs scripts/auditoria-analisis.ts --json x   además guarda el detalle en x
//
// No toca la biblioteca ni la base: trabaja en una carpeta temporal y la borra al terminar. Es la mitad «de laboratorio» de la
// auditoría; la otra mitad es la muestra de la biblioteca real (docs/pruebas/2026-12-15-auditoria-analisis.md).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { analyzeFile, type RawAnalysis } from '@paila/core/analysis/analyze'
import { grade, isLossless, type Verdict } from '@paila/core/analysis/grade'
import { razones } from '@paila/core/por-mejorar'
import { findFfprobe, probe } from '@paila/core/probe'
import { llegaHastaArriba, seCortaDeVerdad } from '@paila/shared/corte'
import { fraseCalidad } from '@paila/shared/frases-calidad'
import { esMala } from '@paila/shared/nota-mala'
import { NOTA_DESDE_FABRICA } from '@paila/shared/nota-mala'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const ffprobe = findFfprobe()!
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-auditoria-'))
const p = (n: string) => path.join(dir, n)
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])

/** Algo parecido a un tema: bombo a `bpm`, un acorde que respira y ruido rosa de fondo (todo el espectro, como la música). */
function tema(out: string, o: { sr?: number; d?: number; bpm?: number; fmt?: string[]; vol?: number } = {}) {
  const sr = o.sr ?? 44100, d = o.d ?? 30, bpm = o.bpm ?? 124, vol = o.vol ?? 1
  const acorde = '0.08*(sin(2*PI*220*t)+sin(2*PI*261.63*t)+sin(2*PI*329.63*t))*(0.6+0.4*sin(2*PI*0.25*t))'
  const bombo = `0.6*sin(2*PI*55*t)*exp(-12*mod(t\\,60/${bpm}))`
  ff('-f', 'lavfi', '-i', `anoisesrc=d=${d}:c=pink:r=${sr}:a=0.25:seed=1`, '-f', 'lavfi', '-i', `anoisesrc=d=${d}:c=pink:r=${sr}:a=0.25:seed=2`,
    '-f', 'lavfi', '-i', `aevalsrc='${bombo}+${acorde}|${bombo}+0.9*${acorde}':d=${d}:s=${sr}`,
    '-filter_complex', `[0][1]join=inputs=2:channel_layout=stereo[n];[n][2]amix=inputs=2:normalize=0,volume='${vol}*(0.7+0.3*sin(2*PI*0.1*t))':eval=frame`,
    // sin la marca «Lavf» de ffmpeg: un tema de verdad viene de un programa para sacar CD o de una tienda, no de ffmpeg
    '-fflags', '+bitexact', '-ac', '2', ...(o.fmt ?? ['-sample_fmt', 's16', '-c:a', 'flac']), p(out))
}
/** Otro archivo a partir de uno de los armados. `lavf`: deja la marca de ffmpeg, como una página o un programa de descarga. */
const desde = (src: string, out: string, ...args: string[]) => ff('-i', p(src), '-fflags', '+bitexact', ...args, p(out))
const desdeLavf = (src: string, out: string, ...args: string[]) => ff('-i', p(src), ...args, p(out))

interface Caso {
  archivo: string
  que: string
  armar: () => void
  /** Notas que están bien para este caso. */
  notas: string[]
  /** Marcas que tiene que tener (todas) y que no puede tener (ninguna). */
  con?: string[]
  sin?: string[]
  /** La calidad real esperada, en un rango. */
  eff?: [number, number]
  /** ¿Tiene que decir que llega hasta arriba (sin corte)? */
  arriba?: boolean
  bpm?: number
  /** Caso dudoso que se decide con la muestra de la biblioteca real: si no da lo esperado, se avisa pero no cuenta como error. */
  aMedir?: string
}

const CASOS: Caso[] = [
  { archivo: 'flac16.flac', que: 'FLAC de verdad, 16 bits', armar: () => tema('flac16.flac'), notas: ['A'], arriba: true, eff: [1411, 1411], bpm: 124 },
  { archivo: 'wav16.wav', que: 'WAV de verdad', armar: () => desde('flac16.flac', 'wav16.wav', '-c:a', 'pcm_s16le'), notas: ['A'], arriba: true },
  { archivo: 'aiff16.aiff', que: 'AIFF de verdad', armar: () => desde('flac16.flac', 'aiff16.aiff', '-c:a', 'pcm_s16be'), notas: ['A'], arriba: true },
  { archivo: 'flac24.flac', que: 'FLAC de verdad, 24 bits / 44,1', armar: () => tema('flac24.flac', { fmt: ['-sample_fmt', 's32', '-c:a', 'flac'] }), notas: ['A'], sin: ['fake_24bit'], arriba: true },
  { archivo: 'flac24-48.flac', que: 'FLAC de verdad, 24 bits / 48', armar: () => tema('flac24-48.flac', { sr: 48000, fmt: ['-sample_fmt', 's32', '-c:a', 'flac'] }), notas: ['A'], arriba: true },
  { archivo: 'flac24-96.flac', que: 'Hi-Res de verdad, 24 / 96', armar: () => tema('flac24-96.flac', { sr: 96000, fmt: ['-sample_fmt', 's32', '-c:a', 'flac'] }), notas: ['A+'], arriba: true },
  { archivo: 'hires-falso.flac', que: 'CD estirado a 96 kHz', armar: () => desde('flac16.flac', 'hires-falso.flac', '-af', 'aresample=96000', '-sample_fmt', 's32', '-c:a', 'flac'), notas: ['A'], con: ['fake_hires'] },
  { archivo: '24falso.flac', que: '16 bits rellenado a 24', armar: () => desde('flac16.flac', '24falso.flac', '-sample_fmt', 's32', '-c:a', 'flac'), notas: ['A'], con: ['fake_24bit'] },
  { archivo: 'mono.flac', que: 'FLAC mono', armar: () => desde('flac16.flac', 'mono.flac', '-ac', '1', '-c:a', 'flac'), notas: ['A'], con: ['mono'] },
  { archivo: 'estereo-falso.flac', que: 'Mono copiado a los dos lados', armar: () => desde('mono.flac', 'estereo-falso.flac', '-ac', '2', '-c:a', 'flac'), notas: ['A'], con: ['fake_stereo'] },
  { archivo: 'bajito.flac', que: 'FLAC muy bajito (-30 dB, música tranquila)', armar: () => tema('bajito.flac', { vol: 0.03 }), notas: ['A'], arriba: true },
  { archivo: 'corto.flac', que: 'FLAC de 4 segundos (un sample)', armar: () => tema('corto.flac', { d: 4 }), notas: ['A'] },
  { archivo: 'saturado.flac', que: 'FLAC saturado y muy fuerte', armar: () => desde('flac16.flac', 'saturado.flac', '-af', 'volume=24dB,alimiter=limit=1:level=false', '-c:a', 'flac'), notas: ['A'], con: ['very_loud'] },
  // pasados desde un MP3
  { archivo: 'm128.mp3', que: 'MP3 128', armar: () => desde('flac16.flac', 'm128.mp3', '-c:a', 'libmp3lame', '-b:a', '128k'), notas: ['D'], eff: [128, 128] },
  { archivo: 'm192.mp3', que: 'MP3 192', armar: () => desde('flac16.flac', 'm192.mp3', '-c:a', 'libmp3lame', '-b:a', '192k'), notas: ['C'] },
  { archivo: 'm256.mp3', que: 'MP3 256', armar: () => desde('flac16.flac', 'm256.mp3', '-c:a', 'libmp3lame', '-b:a', '256k'), notas: ['B'] },
  { archivo: 'm320.mp3', que: 'MP3 320', armar: () => desde('flac16.flac', 'm320.mp3', '-c:a', 'libmp3lame', '-b:a', '320k'), notas: ['B'], eff: [320, 320] },
  { archivo: 'v0.mp3', que: 'MP3 VBR V0 (el mejor VBR: suena como un 320)', armar: () => desde('flac16.flac', 'v0.mp3', '-c:a', 'libmp3lame', '-q:a', '0'), notas: ['B'] },
  { archivo: 'v2.mp3', que: 'MP3 VBR V2 (como un 192)', armar: () => desde('flac16.flac', 'v2.mp3', '-c:a', 'libmp3lame', '-q:a', '2'), notas: ['C', 'B'] },
  { archivo: 'm320-48.mp3', que: 'MP3 320 a 48 kHz', armar: () => desde('flac24-48.flac', 'm320-48.mp3', '-c:a', 'libmp3lame', '-b:a', '320k'), notas: ['B'] },
  { archivo: 'm128-32k.mp3', que: 'MP3 128 a 32 kHz', armar: () => desde('flac16.flac', 'm128-32k.mp3', '-ar', '32000', '-c:a', 'libmp3lame', '-b:a', '128k'), notas: ['D'] },
  { archivo: 'inflado128.mp3', que: 'MP3 128 inflado a 320', armar: () => desde('m128.mp3', 'inflado128.mp3', '-c:a', 'libmp3lame', '-b:a', '320k'), notas: ['F'], con: ['upscaled'], eff: [128, 128] },
  { archivo: 'inflado192.mp3', que: 'MP3 192 inflado a 320', armar: () => desde('m192.mp3', 'inflado192.mp3', '-c:a', 'libmp3lame', '-b:a', '320k'), notas: ['D'], con: ['upscaled'] },
  { archivo: 'f128.flac', que: 'FLAC hecho de un MP3 128', armar: () => desde('m128.mp3', 'f128.flac', '-c:a', 'flac'), notas: ['F'], con: ['fake_lossless'], eff: [128, 128] },
  { archivo: 'f192.flac', que: 'FLAC hecho de un MP3 192', armar: () => desde('m192.mp3', 'f192.flac', '-c:a', 'flac'), notas: ['F'], con: ['fake_lossless'] },
  { archivo: 'f256.flac', que: 'FLAC hecho de un MP3 256, sin rastros (B «puede venir de un MP3»)', armar: () => desde('m256.mp3', 'f256.flac', '-c:a', 'flac'), notas: ['B'], con: ['cut20_mp3like'] },
  { archivo: 'f256-lavf.flac', que: 'FLAC hecho de un MP3 256 con ffmpeg (descarga)', armar: () => desdeLavf('m256.mp3', 'f256-lavf.flac', '-c:a', 'flac'), notas: ['D'], con: ['maybe_transcoded'] },
  { archivo: 'f320.flac', que: 'FLAC hecho de un MP3 320, sin rastros (casi imposible de saber: B)', armar: () => desde('m320.mp3', 'f320.flac', '-c:a', 'flac'), notas: ['B'] },
  { archivo: 'f320-lavf.flac', que: 'FLAC hecho de un MP3 320 con ffmpeg (descarga)', armar: () => desdeLavf('m320.mp3', 'f320-lavf.flac', '-c:a', 'flac'), notas: ['D'], con: ['maybe_transcoded'] },
  { archivo: 'f128.wav', que: 'WAV hecho de un MP3 128', armar: () => desde('m128.mp3', 'f128.wav', '-c:a', 'pcm_s16le'), notas: ['F'], con: ['fake_lossless'] },
  { archivo: 'f128-24.flac', que: 'FLAC 24 bits hecho de un MP3 128', armar: () => desde('m128.mp3', 'f128-24.flac', '-sample_fmt', 's32', '-c:a', 'flac'), notas: ['F'], con: ['fake_lossless'] },
  { archivo: 'f128-96.flac', que: 'FLAC 24/96 hecho de un MP3 128', armar: () => desde('m128.mp3', 'f128-96.flac', '-af', 'aresample=96000', '-sample_fmt', 's32', '-c:a', 'flac'), notas: ['F'], con: ['fake_lossless', 'fake_hires'] },
  // otros comprimidos
  { archivo: 'aac256.m4a', que: 'AAC 256 (iTunes)', armar: () => desde('flac16.flac', 'aac256.m4a', '-c:a', 'aac', '-b:a', '256k'), notas: ['B'] },
  { archivo: 'aac128.m4a', que: 'AAC 128', armar: () => desde('flac16.flac', 'aac128.m4a', '-c:a', 'aac', '-b:a', '128k'), notas: ['D', 'C'] },
  { archivo: 'opus160.opus', que: 'Opus 160 (YouTube)', armar: () => desde('flac24-48.flac', 'opus160.opus', '-c:a', 'libopus', '-b:a', '160k'), notas: ['B'], aMedir: 'Opus no guarda los kbps pedidos: se juzga por el promedio (x1,6) y un 160 que promedia 144 queda en C' },
  { archivo: 'ogg-q6.ogg', que: 'OGG Vorbis q6 (~192)', armar: () => desde('flac16.flac', 'ogg-q6.ogg', '-c:a', 'libvorbis', '-q:a', '6'), notas: ['B', 'C'] },
  { archivo: 'fopus.flac', que: 'FLAC hecho de un Opus de YouTube', armar: () => desdeLavf('opus160.opus', 'fopus.flac', '-c:a', 'flac'), notas: ['D', 'F'], con: ['maybe_transcoded'] },
  // grabaciones que no llegan arriba sin ser MP3
  { archivo: 'vinilo.flac', que: 'FLAC de un vinilo: los agudos bajan de a poco', armar: () => desde('flac16.flac', 'vinilo.flac', '-af', 'lowpass=f=13000,lowpass=f=14000,lowpass=f=15000', '-c:a', 'flac'), notas: ['B'], con: ['as_recorded'], sin: ['fake_lossless'], aMedir: 'sin pared de 18 dB no hay corte: dice «llega hasta arriba, como un CD» aunque arriba de 17 kHz está 50 dB abajo' },
  { archivo: 'cinta.flac', que: 'FLAC de un casete: los agudos bajan de a poco desde ~9 kHz', armar: () => desde('flac16.flac', 'cinta.flac', '-af', 'lowpass=f=9000,lowpass=f=10000,lowpass=f=11000', '-c:a', 'flac'), notas: ['B'], con: ['as_recorded'], sin: ['fake_lossless'], aMedir: 'lo mismo que el vinilo' },
  { archivo: 'vinilo-320.mp3', que: 'MP3 320 de un vinilo (agudos bajan de a poco)', armar: () => desde('vinilo.flac', 'vinilo-320.mp3', '-c:a', 'libmp3lame', '-b:a', '320k'), notas: ['B'], sin: ['upscaled'], aMedir: 'LAME saca las bandas casi mudas y queda un corte de golpe en ~18 kHz: ¿un 320 de un disco viejo sale «inflado»?' },
  { archivo: 'master20.flac', que: 'FLAC con filtro de master en 20 kHz', armar: () => desde('flac16.flac', 'master20.flac', '-af', 'lowpass=f=20000,lowpass=f=20000,lowpass=f=20000,lowpass=f=20000', '-c:a', 'flac'), notas: ['B', 'A'] },
  { archivo: 'flac32k.flac', que: 'FLAC a 32 kHz', armar: () => desde('flac16.flac', 'flac32k.flac', '-ar', '32000', '-c:a', 'flac'), notas: ['D', 'C'], con: ['low_samplerate'] },
  { archivo: 'flac22k.flac', que: 'FLAC a 22 kHz', armar: () => desde('flac16.flac', 'flac22k.flac', '-ar', '22050', '-c:a', 'flac'), notas: ['D', 'C', 'F'], con: ['low_samplerate'] },
  // BPM
  { archivo: 'bpm90.flac', que: 'Tema a 90 BPM', armar: () => tema('bpm90.flac', { bpm: 90 }), notas: ['A'], bpm: 90 },
  { archivo: 'bpm174.flac', que: 'Tema a 174 BPM', armar: () => tema('bpm174.flac', { bpm: 174 }), notas: ['A'], bpm: 174 },
  { archivo: 'bpm140.mp3', que: 'MP3 a 140 BPM', armar: () => { tema('bpm140.flac', { bpm: 140 }); desde('bpm140.flac', 'bpm140.mp3', '-c:a', 'libmp3lame', '-b:a', '320k') }, notas: ['B'], bpm: 140 },
]

interface Fila { caso: Caso; v: Verdict; raw: RawAnalysis; kbps: number | null; sr: number | null; textos: Record<string, string>; problemas: string[] }

/** Lo que cada pantalla muestra del mismo tema (las mismas condiciones que la ficha, la tabla, el reproductor y Mejorar calidad). */
function pantallas(v: Verdict, raw: RawAnalysis, ext: string, kbps: number | null, sr: number | null) {
  const lossless = ['flac', 'wav', 'aiff', 'aif'].includes(ext)
  const ficha = seCortaDeVerdad(v.effKbps, kbps, raw.cutoff.cutoff, sr, v.grade)
    ? `se corta en ${((raw.cutoff.cutoff ?? 0) / 1000).toFixed(1)} kHz: suena como ~${Math.round(v.effKbps)}`
    : llegaHastaArriba(raw.cutoff.cutoff, sr) ? 'llega hasta arriba' : `llega hasta ${((raw.cutoff.cutoff ?? 0) / 1000).toFixed(1)} kHz`
  // sellos.tsx y TrackTable.tsx (columna kbps): solo en comprimidos
  const tabla = !lossless && kbps != null && v.effKbps < kbps * 0.85 ? `suena a ~${Math.round(v.effKbps)}` : ''
  const reasons = razones({ grade: v.grade, flags: v.flags.join(','), ext }, { desde: NOTA_DESDE_FABRICA, fakes: true, rekordbox: false, mp3like: true })
  const mejorar = reasons.length ? fraseCalidad({ ext, kbps, effKbps: v.effKbps, grade: v.grade, reasons }) : ''
  return { ficha, tabla, mejorar, reasons: reasons.join(',') }
}

/** Contradicciones entre lo que dice la nota y lo que dicen las pantallas. */
function contradicciones(v: Verdict, t: ReturnType<typeof pantallas>): string[] {
  const out: string[] = []
  const buena = ['A+', 'A', 'B'].includes(v.grade)
  if (buena && /suena como un MP3|disfrazad|inflad|trucho/i.test(t.mejorar)) out.push(`nota ${v.grade} pero Mejorar calidad dice «${t.mejorar}»`)
  if (buena && /se corta en/.test(t.ficha)) out.push(`nota ${v.grade} pero la ficha dice «${t.ficha}»`)
  if (buena && t.tabla) out.push(`nota ${v.grade} pero la tabla dice «${t.tabla}»`)
  if (v.flags.includes('fake_lossless') && !/suena como un MP3/i.test(t.mejorar)) out.push(`falso sin pérdida sin decirlo en Mejorar calidad («${t.mejorar}»)`)
  if (esMala(v.grade, NOTA_DESDE_FABRICA) && !t.reasons) out.push(`nota ${v.grade} y no entra en Mejorar calidad`)
  return out
}

async function main() {
  const json = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
  const t0 = Date.now()
  for (const c of CASOS) c.armar()
  const filas: Fila[] = []
  for (const c of CASOS) {
    const file = p(c.archivo)
    const m = await probe(ffprobe, file)
    const ext = path.extname(file).slice(1).toLowerCase()
    const lossless = isLossless(m.codec, ext)
    const raw = await analyzeFile({ ffmpeg, file, ext, lossless, sampleRate: m.sampleRate, bits: m.bits, channels: m.channels, duration: m.duration, withDj: true })
    const v = grade({ codec: m.codec, ext, lossless, kbps: m.kbps, sampleRate: m.sampleRate, bits: m.bits, channels: m.channels }, raw)
    const t = pantallas(v, raw, ext, m.kbps, m.sampleRate)
    const problemas: string[] = []
    if (!c.notas.includes(v.grade)) problemas.push(`nota ${v.grade}, esperaba ${c.notas.join(' o ')}`)
    for (const f of c.con ?? []) if (!v.flags.includes(f as never)) problemas.push(`le falta la marca ${f}`)
    for (const f of c.sin ?? []) if (v.flags.includes(f as never)) problemas.push(`no debería tener la marca ${f}`)
    if (c.eff && (v.effKbps < c.eff[0] || v.effKbps > c.eff[1])) problemas.push(`calidad real ${v.effKbps}, esperaba ${c.eff.join('–')}`)
    if (c.arriba != null && llegaHastaArriba(raw.cutoff.cutoff, m.sampleRate) !== c.arriba) problemas.push(c.arriba ? `dice que se corta en ${raw.cutoff.cutoff} Hz y llega hasta arriba` : 'dice que llega hasta arriba y se corta')
    if (c.bpm && (raw.dj?.bpm == null || Math.abs(raw.dj.bpm - c.bpm) > 1)) problemas.push(`BPM ${raw.dj?.bpm ?? 'ninguno'}, es ${c.bpm}`)
    problemas.push(...contradicciones(v, t))
    filas.push({ caso: c, v, raw, kbps: m.kbps, sr: m.sampleRate, textos: t, problemas })
    const dudoso = !!c.aMedir && problemas.length > 0
    if (dudoso) problemas.push(`a medir con la biblioteca real: ${c.aMedir}`)
    const marca = dudoso ? '?' : problemas.length ? '✗' : '✓'
    console.log(`${marca} ${c.que.padEnd(58)} ${v.grade.padEnd(2)} eff ${String(v.effKbps).padStart(4)}  dice ${String(m.kbps ?? '?').padStart(4)} kbps  corte ${String(raw.cutoff.cutoff ?? '—').padStart(5)}  ${v.flags.join(',')}  lufs ${raw.lufs?.toFixed(1)} clip ${raw.clipEvents}`)
    for (const x of problemas) console.log(`    · ${x}`)
  }
  const mal = filas.filter((f) => f.problemas.length && !f.caso.aMedir), dudosos = filas.filter((f) => f.problemas.length && f.caso.aMedir)
  console.log(`\n${filas.length - mal.length - dudosos.length} de ${filas.length} bien · ${dudosos.length} a medir con la biblioteca real · ${Math.round((Date.now() - t0) / 1000)} s`)
  if (json) fs.writeFileSync(json, JSON.stringify(filas.map((f) => ({ archivo: f.caso.archivo, que: f.caso.que, nota: f.v.grade, eff: f.v.effKbps, kbps: f.kbps, sr: f.sr, corte: f.raw.cutoff, flags: f.v.flags, is: f.v.is, why: f.v.why, bpm: f.raw.dj?.bpm ?? null, tono: f.raw.dj?.key ?? null, textos: f.textos, problemas: f.problemas })), null, 2))
  fs.rmSync(dir, { recursive: true, force: true })
  process.exitCode = mal.length ? 1 : 0
}

main().catch((e) => { console.error(e); fs.rmSync(dir, { recursive: true, force: true }); process.exitCode = 2 })
