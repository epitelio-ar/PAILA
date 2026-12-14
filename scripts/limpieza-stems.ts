// Laboratorio de limpieza después de separar (docs/pruebas/2026-12-13-limpieza-stems.md): mide cuánta energía tiene el bajo
// separado arriba de 250/400/800 Hz y la voz abajo de 80/120 Hz (temas reales y referencias), y prueba limpiezas que conservan
// la suma (lo que se saca de una parte va a otra): pasa-bajos al bajo, pasa-altos a la voz (filtros de fase cero, varias
// frecuencias y pendientes), "Wiener" por banda (re-repartir la mezcla en esa banda según la energía de cada parte) y una
// compuerta por banda (lo del bajo que en esa banda tiene poca energía al lado de las otras partes se pasa a ellas). Mide el
// SDR contra las partes de verdad (Peces Raros, "El Edén"; acapellas oficiales de kase.O) antes y después, de TODAS las
// partes, para ver que no se pierda nada. Lee los WAV que dejó el laboratorio de separadores (no separa de nuevo, salvo lo que
// se le pida aparte) y no toca la Música.
// Uso: node scripts/run-ts.mjs scripts/limpieza-stems.ts espectro|probar|escuchar [--base D:/PAILA-trabajo/separadores-prueba]
import path from 'node:path'
import fs from 'node:fs'
import { STEMS_RATE as SR, fft, fftPlan, istftStereo, sdr, stftStereo, type Stereo } from '../packages/core/analysis/stems'
import { arg, base, decodificar, escribirWav } from './separadores-comun'
import { filtroFaseCero } from '../packages/core/stems/limpieza'

const TEMAS = ['1-rap-kaseo-triste', '2-cumbia-gilda-no-me-arrepiento', '3-rock-la-renga-triste-cancion', '4-house-modjo-lady', '5-urbano-rosalia-chicken-teriyaki']
const CORTO: Record<string, string> = { '1-rap-kaseo-triste': 'Triste', '2-cumbia-gilda-no-me-arrepiento': 'Gilda', '3-rock-la-renga-triste-cancion': 'La Renga', '4-house-modjo-lady': 'Lady', '5-urbano-rosalia-chicken-teriyaki': 'Chicken' }
const MOD4: Record<string, string> = { '01-demucs-hoy': 'HT-Demucs', '03-scnet': 'SCNet', '04-scnet-large': 'SCNet-large' }
const leer = (f: string) => decodificar(f, 0, 9999)
const recortar = (s: Stereo, n: number): Stereo => [s[0].subarray(0, n), s[1].subarray(0, n)]

// ── Espectro: qué parte de la energía cae arriba (o abajo) de un corte ───────────────────────────────────────────────────
const NF = 8192
function potencia(s: Stereo): Float64Array {
  const pl = fftPlan(NF), w = Float64Array.from({ length: NF }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / NF))
  const zr = new Float64Array(NF), zi = new Float64Array(NF), Zr = new Float64Array(NF), Zi = new Float64Array(NF), P = new Float64Array(NF / 2 + 1)
  for (const ch of s) for (let a = 0; a + NF <= ch.length; a += NF / 2) {
    for (let i = 0; i < NF; i++) { zr[i] = ch[a + i] * w[i]; zi[i] = 0 }
    fft(pl, zr, zi, Zr, Zi)
    for (let f = 0; f <= NF / 2; f++) P[f] += Zr[f] ** 2 + Zi[f] ** 2
  }
  return P
}
const bin = (hz: number) => Math.round((hz * NF) / SR)
/** % de la energía arriba de `hz` (o abajo, si `abajo`). */
function fraccion(P: Float64Array, hz: number, abajo = false): number {
  let t = 0, x = 0
  for (let f = 1; f < P.length; f++) { t += P[f]; if (abajo ? f < bin(hz) : f >= bin(hz)) x += P[f] }
  return (100 * x) / Math.max(t, 1e-20)
}
/** Los picos: en cuadros de 46 ms, la energía arriba de `hz` del 1 % de cuadros con más, contra la energía promedio de un cuadro
 *  (dB). Lo que se oye como «tics» de platillo o golpes colados aunque casi no pese en el total. */
function picos(s: Stereo, hz: number): number {
  const n = 2048, pl = fftPlan(n), w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)), k0 = Math.round((hz * n) / SR)
  const zr = new Float64Array(n), zi = new Float64Array(n), Zr = new Float64Array(n), Zi = new Float64Array(n), alto: number[] = []
  let tot = 0
  for (let a = 0; a + n <= s[0].length; a += n / 2) {
    for (let i = 0; i < n; i++) { zr[i] = s[0][a + i] * w[i]; zi[i] = s[1][a + i] * w[i] } // L + iR: la energía total sale igual
    fft(pl, zr, zi, Zr, Zi)
    let e = 0, h = 0
    for (let f = 1; f < n; f++) { const p = Zr[f] ** 2 + Zi[f] ** 2; e += p; const ff = f <= n / 2 ? f : n - f; if (ff >= k0) h += p }
    tot += e; alto.push(h)
  }
  alto.sort((x, y) => x - y)
  return 10 * Math.log10((alto[Math.floor(alto.length * 0.99)] + 1e-20) / (tot / alto.length + 1e-20))
}
const db = (v: number) => v.toFixed(0).replace('-', '−')
const pct = (v: number) => (v < 0.1 ? v.toFixed(2) : v < 10 ? v.toFixed(1) : v.toFixed(0)).replace('.', ',')

async function espectro() {
  const filas: string[] = []
  const bajoFila = async (nombre: string, f: string) => { const s = await leer(f), P = potencia(s); filas.push(`| ${nombre} | ${[250, 400, 800].map((h) => pct(fraccion(P, h))).join(' | ')} | ${db(picos(s, 800))} | ${db(picos(s, 2000))} |`) }
  filas.push('### Bajo: % de su energía arriba de 250 / 400 / 800 Hz', '', '| Bajo de… | > 250 Hz | > 400 Hz | > 800 Hz | picos > 800 Hz (dB) | picos > 2 kHz (dB) |', '|---|---|---|---|---|---|')
  for (const t of ['a', 'b']) {
    await bajoFila(`**El Edén ${t}, bajo real**`, path.join(base, 'temas', `partes-peces-raros-el-eden-${t}`, 'bajo.wav'))
    for (const [m, n] of Object.entries(MOD4)) await bajoFila(`El Edén ${t}, ${n}`, path.join(base, 'salida', `partes-el-eden-${t}`, `${m}-bajo.wav`))
  }
  for (const t of TEMAS) for (const [m, n] of Object.entries(MOD4)) await bajoFila(`${CORTO[t]}, ${n}`, path.join(base, 'escuchar-4', t, `${m}-bajo.wav`))
  const vozFila = async (nombre: string, f: string) => { const P = potencia(await leer(f)); filas.push(`| ${nombre} | ${[80, 120].map((h) => pct(fraccion(P, h, true))).join(' | ')} |`) }
  filas.push('', '### Voz: % de su energía abajo de 80 / 120 Hz', '', '| Voz de… | < 80 Hz | < 120 Hz |', '|---|---|---|')
  for (const t of ['a', 'b']) {
    await vozFila(`**El Edén ${t}, voz real**`, path.join(base, 'temas', `partes-peces-raros-el-eden-${t}`, 'voz.wav'))
    await vozFila(`El Edén ${t}, SCNet`, path.join(base, 'salida', `partes-el-eden-${t}`, '03-scnet-voz.wav'))
  }
  for (const [d, n] of [['suma-kaseo', 'Triste'], ['suma-mitad-y-mitad', 'Mitad y Mitad'], ['suma-esto-no-para', 'Esto No Para']]) {
    await vozFila(`**${n}, acapella oficial**`, path.join(base, 'salida', d, 'ref-acapella.wav'))
    await vozFila(`${n}, Duality`, path.join(base, 'salida', d, d === 'suma-kaseo' ? '03-duality-cpu-voz.wav' : 'duality-voz.wav'))
  }
  for (const t of TEMAS) {
    await vozFila(`${CORTO[t]}, SCNet`, path.join(base, 'escuchar-4', t, '03-scnet-voz.wav'))
    await vozFila(`${CORTO[t]}, Duality`, path.join(base, 'escuchar', t, '03-duality-voz.wav'))
    await vozFila(`${CORTO[t]}, BS-RoFormer`, path.join(base, 'escuchar-voz-2', t, '05-bs-anvuew-voz.wav'))
  }
  console.log(filas.join('\n'))
}

// ── Las limpiezas que se prueban ─────────────────────────────────────────────────────────────────────────────────────────
type Partes4 = { voz: Stereo; bateria: Stereo; bajo: Stereo; resto: Stereo }
type Variante4 = { nombre: string; f: (p: Partes4) => Partes4 }
type Variante2 = { nombre: string; f: (voz: Stereo, inst: Stereo) => { voz: Stereo; inst: Stereo } }

const resta = (a: Stereo, b: Stereo): Stereo => [a[0].map((v, i) => v - b[0][i]), a[1].map((v, i) => v - b[1][i])]
const suma = (a: Stereo, b: Stereo): Stereo => [a[0].map((v, i) => v + b[0][i]), a[1].map((v, i) => v + b[1][i])]

/** Pasa-bajos (o pasa-altos) de fase cero a una parte; lo que se saca va a `destino`. */
function filtrar4(p: Partes4, parte: 'bajo' | 'voz', tipo: 'lp' | 'hp', hz: number, orden: number, destino: keyof Partes4): Partes4 {
  const queda = filtroFaseCero(p[parte], tipo, hz, orden), sale = resta(p[parte], queda)
  return { ...p, [parte]: queda, [destino]: suma(p[destino], sale) }
}

/** En la banda (arriba o abajo de `hz`), re-reparte: Wiener (todas las partes = mezcla × su proporción de energía^q) o la
 *  compuerta (solo la parte `quien`: donde su proporción es menor que `umbral` se la saca, suave, y va a las demás según su energía). */
function porBanda(partes: Stereo[], hz: number, arriba: boolean, modo: { wiener: number } | { quien: number; umbral: number }): Stereo[] {
  const nfft = 4096, hop = 1024, bins = nfft / 2 + 1, n0 = partes[0][0].length, n = Math.ceil(n0 / hop) * hop
  const pad = (s: Stereo): Stereo => s.map((c) => { const x = new Float32Array(n); x.set(c); return x }) as Stereo
  const S = partes.map((s) => { const p = pad(s); return stftStereo(p[0], p[1], nfft, hop, bins) })
  const T = S[0].T, plane = bins * T, k0 = Math.round((hz * nfft) / SR)
  const K = partes.length, P = new Float64Array(K)
  for (let f = 0; f < bins; f++) {
    if (arriba ? f < k0 : f >= k0) continue
    for (let t = 0; t < T; t++) {
      const o = f * T + t
      for (let k = 0; k < K; k++) { const d = S[k].data; P[k] = d[o] ** 2 + d[plane + o] ** 2 + d[2 * plane + o] ** 2 + d[3 * plane + o] ** 2 }
      if ('wiener' in modo) {
        let tot = 0
        const w = Array.from(P, (v) => v ** (modo.wiener / 2)); for (const v of w) tot += v
        if (tot < 1e-20) continue
        for (let c = 0; c < 4; c++) {
          let mix = 0
          for (let k = 0; k < K; k++) mix += S[k].data[c * plane + o]
          for (let k = 0; k < K; k++) S[k].data[c * plane + o] = (mix * w[k]) / tot
        }
      } else {
        const q = modo.quien
        let tot = 0, otros = 0
        for (let k = 0; k < K; k++) { tot += P[k]; if (k !== q) otros += P[k] }
        if (tot < 1e-20 || otros < 1e-20) continue
        const m = P[q] / tot, g = Math.min(1, Math.max(0, (m - modo.umbral / 2) / (modo.umbral / 2))) // 0 abajo de umbral/2, 1 arriba de umbral
        if (g >= 1) continue
        for (let c = 0; c < 4; c++) {
          const v = S[q].data[c * plane + o], sale = v * (1 - g)
          S[q].data[c * plane + o] = v * g
          for (let k = 0; k < K; k++) if (k !== q) S[k].data[c * plane + o] += (sale * P[k]) / otros
        }
      }
    }
  }
  // la iSTFT devuelve justo n muestras; lo que cambió se suma a la parte original (así lo que no se tocó queda idéntico)
  return partes.map((s, k) => {
    const y = istftStereo(S[k].data, bins, T, nfft, hop), x = pad(s)
    const id = stftStereo(x[0], x[1], nfft, hop, bins), z = istftStereo(id.data, bins, T, nfft, hop)
    return [0, 1].map((c) => Float32Array.from({ length: n0 }, (_, i) => s[c][i] + (y[c][i] - z[c][i]))) as Stereo
  })
}
const ORDEN4: (keyof Partes4)[] = ['voz', 'bateria', 'bajo', 'resto']
const banda4 = (p: Partes4, hz: number, arriba: boolean, modo: Parameters<typeof porBanda>[3]): Partes4 => {
  const r = porBanda(ORDEN4.map((k) => p[k]), hz, arriba, modo)
  return Object.fromEntries(ORDEN4.map((k, i) => [k, r[i]])) as Partes4
}

const VARIANTES_BAJO: Variante4[] = [
  ...[150, 250, 400, 800].flatMap((hz) => [1, 2, 4].flatMap((o) => (['resto', 'bateria'] as const).map((d) => ({ nombre: `bajo pasa-bajos ${hz} Hz, ${12 * o} dB/oct → ${d}`, f: (p: Partes4) => filtrar4(p, 'bajo', 'lp', hz, o, d) })))),
  ...[150, 250, 400, 800].map((hz) => ({ nombre: `Wiener arriba de ${hz} Hz (todas)`, f: (p: Partes4) => banda4(p, hz, true, { wiener: 2 }) })),
  ...[150, 250, 400, 800].flatMap((hz) => [0.2, 0.4].map((u) => ({ nombre: `compuerta del bajo arriba de ${hz} Hz (umbral ${u})`, f: (p: Partes4) => banda4(p, hz, true, { quien: 2, umbral: u }) }))),
]
const VARIANTES_VOZ4: Variante4[] = [
  ...[60, 80, 100, 120].flatMap((hz) => [1, 2].flatMap((o) => (['bajo', 'resto'] as const).map((d) => ({ nombre: `voz pasa-altos ${hz} Hz, ${12 * o} dB/oct → ${d}`, f: (p: Partes4) => filtrar4(p, 'voz', 'hp', hz, o, d) })))),
  ...[80, 120, 200].flatMap((hz) => [0.2, 0.4].map((u) => ({ nombre: `compuerta de la voz abajo de ${hz} Hz (umbral ${u})`, f: (p: Partes4) => banda4(p, hz, false, { quien: 0, umbral: u }) }))),
]
const VARIANTES_VOZ2: Variante2[] = [
  ...[60, 80, 100, 120].flatMap((hz) => [1, 2].map((o) => ({ nombre: `voz pasa-altos ${hz} Hz, ${12 * o} dB/oct → instrumental`, f: (v: Stereo, i: Stereo) => { const q = filtroFaseCero(v, 'hp', hz, o); return { voz: q, inst: suma(i, resta(v, q)) } } }))),
  ...[80, 120, 200].map((hz) => ({ nombre: `Wiener abajo de ${hz} Hz`, f: (v: Stereo, i: Stereo) => { const [a, b] = porBanda([v, i], hz, false, { wiener: 2 }); return { voz: a, inst: b } } })),
  ...[80, 120, 200].flatMap((hz) => [0.2, 0.4].map((u) => ({ nombre: `compuerta de la voz abajo de ${hz} Hz (umbral ${u})`, f: (v: Stereo, i: Stereo) => { const [a, b] = porBanda([v, i], hz, false, { quien: 0, umbral: u }); return { voz: a, inst: b } } }))),
]

// ── Las referencias ──────────────────────────────────────────────────────────────────────────────────────────────────────
interface Caso4 { nombre: string; ref: Partes4; est: Partes4 }
interface Caso2 { nombre: string; ref: { voz: Stereo; inst: Stereo }; est: { voz: Stereo; inst: Stereo } }
async function casos4(): Promise<Caso4[]> {
  const out: Caso4[] = []
  for (const t of ['a', 'b']) {
    const dir = path.join(base, 'temas', `partes-peces-raros-el-eden-${t}`)
    const ref = Object.fromEntries(await Promise.all(ORDEN4.map(async (k) => [k, await leer(path.join(dir, `${k}.wav`))]))) as Partes4
    for (const [m, n] of Object.entries(MOD4)) {
      const d = path.join(base, 'salida', `partes-el-eden-${t}`)
      const est = Object.fromEntries(await Promise.all(ORDEN4.map(async (k) => [k, await leer(path.join(d, `${m}-${k}.wav`))]))) as Partes4
      const len = Math.min(ref.voz[0].length, est.voz[0].length)
      out.push({ nombre: `El Edén ${t} · ${n}`, ref: Object.fromEntries(ORDEN4.map((k) => [k, recortar(ref[k], len)])) as Partes4, est: Object.fromEntries(ORDEN4.map((k) => [k, recortar(est[k], len)])) as Partes4 })
    }
  }
  return out
}
async function casos2(): Promise<Caso2[]> {
  const out: Caso2[] = []
  const refs: [string, string, Record<string, string>][] = [
    ['suma-kaseo', 'Triste', { 'hoy (Inst_HQ_3)': '01-actual-cpu', Duality: '03-duality-cpu', Kim: '04-kim-cpu', SCNet: 'scnet', 'BS-RoFormer': 'bs-anvuew' }],
    ['suma-mitad-y-mitad', 'Mitad y Mitad', { 'hoy (Inst_HQ_3)': 'actual', Duality: 'duality', Kim: 'kim', SCNet: 'scnet', 'BS-RoFormer': 'bs-anvuew' }],
    ['suma-esto-no-para', 'Esto No Para', { 'hoy (Inst_HQ_3)': 'actual', Duality: 'duality', Kim: 'kim', SCNet: 'scnet', 'BS-RoFormer': 'bs-anvuew' }],
  ]
  for (const [d, n, ms] of refs) {
    const dir = path.join(base, 'salida', d)
    const rv = await leer(path.join(dir, 'ref-acapella.wav')), ri = await leer(path.join(dir, 'ref-instrumental.wav'))
    for (const [mn, pre] of Object.entries(ms)) {
      const fv = path.join(dir, `${pre}-voz.wav`), fi = path.join(dir, `${pre}-instrumental.wav`)
      if (!fs.existsSync(fv)) continue
      const ev = await leer(fv), ei = await leer(fi), len = Math.min(rv[0].length, ev[0].length, ri[0].length)
      out.push({ nombre: `${n} · ${mn}`, ref: { voz: recortar(rv, len), inst: recortar(ri, len) }, est: { voz: recortar(ev, len), inst: recortar(ei, len) } })
    }
  }
  return out
}

const f2 = (v: number) => (v >= 0 ? '+' : '') + v.toFixed(2).replace('.', ',')
const sdr4 = (ref: Partes4, est: Partes4) => Object.fromEntries(ORDEN4.map((k) => [k, sdr(ref[k], est[k])])) as Record<keyof Partes4, number>

const apuntar = (x: object) => { const log = arg('log'); if (log) fs.appendFileSync(log, JSON.stringify(x) + '\n') }

async function probar() {
  const quien = arg('solo') // 'bajo' | 'voz4' | 'voz2'
  const salida: Record<string, unknown>[] = []
  if (!quien || quien === 'bajo' || quien === 'voz4') {
    const cs = await casos4()
    const antes = cs.map((c) => sdr4(c.ref, c.est))
    console.log('Antes (SDR):'); cs.forEach((c, i) => console.log(`  ${c.nombre}: ${ORDEN4.map((k) => `${k} ${antes[i][k].toFixed(2)}`).join(' · ')}`))
    const vs = [...(quien !== 'voz4' ? VARIANTES_BAJO : []), ...(quien !== 'bajo' ? VARIANTES_VOZ4 : [])]
    for (const v of vs) {
      const d = cs.map((c, i) => { const s = sdr4(c.ref, v.f(c.est)); return Object.fromEntries(ORDEN4.map((k) => [k, s[k] - antes[i][k]])) as Record<keyof Partes4, number> })
      const prom = Object.fromEntries(ORDEN4.map((k) => [k, d.reduce((a, x) => a + x[k], 0) / d.length]))
      const peor = Math.min(...d.flatMap((x) => ORDEN4.map((k) => x[k])))
      const fila = { grupo: '4 partes', variante: v.nombre, ...Object.fromEntries(ORDEN4.map((k) => [`d_${k}`, +prom[k].toFixed(3)])), peor: +peor.toFixed(3), porCaso: d.map((x, i) => ({ caso: cs[i].nombre, ...Object.fromEntries(ORDEN4.map((k) => [k, +x[k].toFixed(3)])) })) }
      salida.push(fila); apuntar(fila)
      console.log(`${v.nombre.padEnd(56)} voz ${f2(prom.voz)} bat ${f2(prom.bateria)} bajo ${f2(prom.bajo)} resto ${f2(prom.resto)} · peor ${f2(peor)}`)
    }
  }
  if (!quien || quien === 'voz4k') {
    // separado en 4 (SCNet, HT-Demucs) sobre acapella + instrumental oficiales de kase.O: voz e instrumental (= batería + bajo + resto)
    const cs: { nombre: string; ref: { voz: Stereo; inst: Stereo }; est: Partes4 }[] = []
    const T = path.join(base, 'temas'), R = path.join(T, 'referencia')
    for (const [n, dir, a, i, desde] of [['Triste', 'limpieza-kaseo-triste', path.join(T, '1-rap-kaseo-triste-ACAPELLA-oficial.mp3'), path.join(T, '1-rap-kaseo-triste-INSTRUMENTAL-oficial.mp3'), 40], ['Mitad y Mitad', 'limpieza-kaseo-mitad', path.join(R, 'mitad-y-mitad-acapella.mp3'), path.join(R, 'mitad-y-mitad-instrumental.mp3'), 90]] as const) {
      const [rv, ri] = await Promise.all([decodificar(a, desde, 45), decodificar(i, desde, 45)])
      for (const [m, mn] of [['scnet', 'SCNet'], ['demucs', 'HT-Demucs']]) {
        const d = path.join(base, 'salida', dir)
        if (!fs.existsSync(path.join(d, `${m}-voz.wav`))) continue
        const est = Object.fromEntries(await Promise.all(ORDEN4.map(async (k) => [k, await leer(path.join(d, `${m}-${k}.wav`))]))) as Partes4
        const len = Math.min(rv[0].length, ri[0].length, est.voz[0].length)
        cs.push({ nombre: `${n} · ${mn}`, ref: { voz: recortar(rv, len), inst: recortar(ri, len) }, est: Object.fromEntries(ORDEN4.map((k) => [k, recortar(est[k], len)])) as Partes4 })
      }
    }
    const medir = (c: (typeof cs)[number], p: Partes4) => ({ voz: sdr(c.ref.voz, p.voz), inst: sdr(c.ref.inst, suma(suma(p.bateria, p.bajo), p.resto)) })
    const antes = cs.map((c) => medir(c, c.est))
    console.log('Antes (SDR, 4 partes sobre kase.O):'); cs.forEach((c, i) => console.log(`  ${c.nombre}: voz ${antes[i].voz.toFixed(2)} · inst ${antes[i].inst.toFixed(2)}`))
    for (const v of VARIANTES_VOZ4) {
      const d = cs.map((c, i) => { const r = medir(c, v.f(c.est)); return { voz: r.voz - antes[i].voz, inst: r.inst - antes[i].inst } })
      const pv = d.reduce((a, x) => a + x.voz, 0) / d.length, pi = d.reduce((a, x) => a + x.inst, 0) / d.length
      const peor = Math.min(...d.flatMap((x) => [x.voz, x.inst]))
      apuntar({ grupo: '4 partes sobre kase.O', variante: v.nombre, d_voz: +pv.toFixed(3), d_inst: +pi.toFixed(3), peor: +peor.toFixed(3), porCaso: d.map((x, i) => ({ caso: cs[i].nombre, voz: +x.voz.toFixed(3), inst: +x.inst.toFixed(3) })) })
      console.log(`${v.nombre.padEnd(56)} voz ${f2(pv)} inst ${f2(pi)} · peor ${f2(peor)}`)
    }
  }
  if (!quien || quien === 'voz2') {
    const cs = await casos2()
    const antes = cs.map((c) => ({ voz: sdr(c.ref.voz, c.est.voz), inst: sdr(c.ref.inst, c.est.inst) }))
    console.log('Antes (SDR):'); cs.forEach((c, i) => console.log(`  ${c.nombre}: voz ${antes[i].voz.toFixed(2)} · inst ${antes[i].inst.toFixed(2)}`))
    for (const v of VARIANTES_VOZ2) {
      const d = cs.map((c, i) => { const r = v.f(c.est.voz, c.est.inst); return { voz: sdr(c.ref.voz, r.voz) - antes[i].voz, inst: sdr(c.ref.inst, r.inst) - antes[i].inst } })
      const pv = d.reduce((a, x) => a + x.voz, 0) / d.length, pi = d.reduce((a, x) => a + x.inst, 0) / d.length
      const peor = Math.min(...d.flatMap((x) => [x.voz, x.inst]))
      { const fila = { grupo: 'voz e instrumental', variante: v.nombre, d_voz: +pv.toFixed(3), d_inst: +pi.toFixed(3), peor: +peor.toFixed(3), porCaso: d.map((x, i) => ({ caso: cs[i].nombre, voz: +x.voz.toFixed(3), inst: +x.inst.toFixed(3) })) }; salida.push(fila); apuntar(fila) }
      console.log(`${v.nombre.padEnd(56)} voz ${f2(pv)} inst ${f2(pi)} · peor ${f2(peor)}`)
    }
  }
}

// ── Para escuchar: pares «sin limpiar» / «limpio» de los temas reales ─────────────────────────────────────────────────────
async function escuchar() {
  const dest = arg('dest', path.join(base, 'para-escuchar', '4 - Limpieza'))!
  const pares = JSON.parse(arg('pares', '[]')!) as { tema: string; modelo: string; parte: 'bajo' | 'voz'; variante: string; etiqueta?: string }[]
  for (const p of pares) {
    const dir = path.join(base, 'escuchar-4', p.tema), m = Object.entries(MOD4).find(([, n]) => n === p.modelo)![0]
    const est = Object.fromEntries(await Promise.all(ORDEN4.map(async (k) => [k, await leer(path.join(dir, `${m}-${k}.wav`))]))) as Partes4
    const v = [...VARIANTES_BAJO, ...VARIANTES_VOZ4].find((x) => x.nombre === p.variante) ?? (() => { throw new Error(`no existe: ${p.variante}`) })()
    const limpio = v.f(est), parte = p.parte, dondeVa = parte === 'bajo' ? (p.variante.match(/→ (\w+)/)?.[1] ?? 'resto') : (p.variante.match(/→ (\w+)/)?.[1] ?? 'bajo')
    const N = { bajo: 'bajo', voz: 'voz', resto: 'resto', bateria: 'batería' } as Record<string, string>
    const t = CORTO[p.tema]
    escribirWav(path.join(dest, `${t} - ${N[parte]} ${p.modelo} sin limpiar.wav`), est[parte])
    escribirWav(path.join(dest, `${t} - ${N[parte]} ${p.modelo} ${p.etiqueta ?? 'limpio'}.wav`), limpio[parte])
    escribirWav(path.join(dest, `${t} - ${N[parte]} ${p.modelo}, lo que se sacó (va al ${N[dondeVa]}).wav`), resta(est[parte], limpio[parte]))
    console.log(`listo: ${t} ${parte} ${p.modelo} (${p.variante})`)
  }
}

/** Los picos del bajo por banda (para ver dónde está lo colado), antes y después del pasa-bajos de 800 Hz. */
async function picosBajo() {
  const cortes = [150, 250, 400, 800, 2000]
  console.log(`| Bajo de… | ${cortes.map((c) => `picos > ${c} Hz`).join(' | ')} | con pasa-bajos 800 Hz 24 dB/oct: > 800 / > 2000 |`)
  const fila = (n: string, s: Stereo) => { const l = filtroFaseCero(s, 'lp', 800, 2); console.log(`| ${n} | ${cortes.map((c) => db(picos(s, c))).join(' | ')} | ${db(picos(l, 800))} / ${db(picos(l, 2000))} |`) }
  for (const t of ['a', 'b']) fila(`El Edén ${t}, bajo real`, await leer(path.join(base, 'temas', `partes-peces-raros-el-eden-${t}`, 'bajo.wav')))
  for (const t of TEMAS) for (const [m, n] of Object.entries(MOD4)) fila(`${CORTO[t]}, ${n}`, await leer(path.join(base, 'escuchar-4', t, `${m}-bajo.wav`)))
}

const que = process.argv[2]
;(que === 'espectro' ? espectro() : que === 'picos' ? picosBajo() : que === 'probar' ? probar() : que === 'escuchar' ? escuchar() : Promise.reject(new Error('espectro | probar | escuchar')))
  .catch((e) => { console.error(e); process.exit(1) })
