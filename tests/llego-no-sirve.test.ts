// «Lo que llegó» (Bandeja) sin sinsentidos (el autor, 14/12): decía «es el mismo audio que Chica Brasileña.mp3, pero no sirve:
// dura distinto, 146 s el tuyo y 148 s el nuevo (puede ser otra versión o estar cortado)» de un FLAC F → A que era justo lo que
// quería reemplazar. Una sola vara de duración (core/better.ts, compararDuracion) para la Bandeja, NAPIA, Duplicados, «Mejorar
// esta playlist» y la comparación a mano; textos con dirección; y un «no sirve» con la nota que sube lo dice. El 15/12: un FLAC
// hecho de tu MP3 mostraba «F → A (Calidad CD real)»: su nota es la del tuyo (core/inbox-verificar.ts).
import { describe, expect, it } from 'vitest'
import { compararDuracion, duraDistinto, mejorNota } from '@paila/core/better'
import { verify } from '@paila/core/inboxflow'
import { hechoDelTuyo } from '@paila/core/inbox-verificar'
import { T } from '@paila/core/inboxflow.textos'
import { esMejor } from '@paila/core/sockseek/calidad'
import { compararHuellas } from '@paila/core/sockseek/huella'
import { FRAMES_PER_SECOND } from '@paila/core/soundmatch'
import type { CandidateInfo } from '@paila/core/replace'

const cand = (o: Partial<CandidateInfo>): CandidateInfo => ({
  path: 'x.flac', ext: 'flac', codec: 'flac', kbps: 1065, sampleRate: 44100, bits: 16, duration: 200, size: 1, grade: 'A', label: 'Calidad CD real', says: '', why: [],
  lufs: -9, cutoff: 22000, artist: null, title: null, album: null, flags: [], clipEvents: 0, spectrum: [], effKbps: 1411, ...o,
})
const old = (o: Partial<{ grade: string | null; duration: number }> = {}) => ({ grade: 'F', duration: 200, clipEvents: 0, lufs: -9, flags: 'low_bitrate', effKbps: 128, ...o })

describe('la duración: una sola vara (core/better.ts)', () => {
  it('lo mismo es ±3 s o 2 % (como Duplicados y el emparejamiento por huella), sin importar la huella', () => {
    expect(compararDuracion(148, 145.9).tipo).toBe('igual') // Chica Brasileña
    expect(compararDuracion(203, 200).tipo).toBe('igual')
    expect(compararDuracion(420.1, 423.7).tipo).toBe('igual') // No Quarter: 2 % de 7 min son 8 s
    expect(compararDuracion(null, 200).tipo).toBe('igual') // sin el dato no se sabe: no se descarta
  })
  it('si la huella dice que es el mismo audio, hasta ±10 s o 4 % es «casi» (pasa con aviso); sin la huella, no', () => {
    expect(compararDuracion(206, 200, true)).toEqual({ tipo: 'casi', dif: 6 })
    expect(compararDuracion(194, 200, true)).toEqual({ tipo: 'casi', dif: -6 })
    expect(compararDuracion(206, 200).tipo).toBe('larga')
    expect(duraDistinto(206, 200, true)).toBe(false)
    expect(duraDistinto(206, 200)).toBe(true)
  })
  it('con dirección: bastante más largo es «larga», bastante más corto es «corta», con o sin la huella', () => {
    expect(compararDuracion(215, 200, true).tipo).toBe('larga')
    expect(compararDuracion(185, 200, true).tipo).toBe('corta')
  })
})

describe('Bandeja: el mismo audio y mejor va a «Sirven», nunca a «No sirven»', () => {
  it('Chica Brasileña: FLAC de 148 s contra tu MP3 de 146 s, nota F → A: sirve, sin aviso', () => {
    const r = verify(old({ duration: 145.9 }), cand({ duration: 148 }), { mismoAudio: true })
    expect(r).toMatchObject({ ok: true, problems: [], warnings: [] })
    expect(verify(old({ duration: 145.9 }), cand({ duration: 148 })).ok).toBe(true) // también sin la huella: es la misma duración
  })
  it('El ruiseñor, el amor y la muerte (corrida del 14/12): 2,4 s más corto, F → A: sirve', () => {
    expect(verify(old({ duration: 310.5 }), cand({ duration: 308.1 }), { mismoAudio: true }).ok).toBe(true)
  })
  it('el mismo audio con unos segundos de más o de menos: sirve con un aviso que dice cuánto y para qué lado', () => {
    const mas = verify(old(), cand({ duration: 206 }), { mismoAudio: true })
    expect(mas).toMatchObject({ ok: true, warningKinds: ['duracion'] })
    expect(mas.warnings[0]).toMatch(/^Dura 6 s más que el tuyo \(206 s contra 200\).*silencio, aplausos o un fundido más largo/)
    const menos = verify(old(), cand({ duration: 194 }), { mismoAudio: true })
    expect(menos.ok).toBe(true)
    expect(menos.warnings[0]).toMatch(/^Dura 6 s menos.*escuchá el final/)
    // y el aviso de otro master sigue siendo de otro master
    expect(verify(old(), cand({ duration: 206, lufs: -6 }), { mismoAudio: true }).warningKinds).toEqual(['duracion', 'master'])
  })
  it('para cualquier diferencia dentro de ±10 s o 4 %, el mismo audio con mejor nota nunca queda en «No sirven»', () => {
    for (const base of [90, 146, 200, 300, 420]) {
      for (let d = -10; d <= 10; d += 0.5) {
        const n = base + d
        if (Math.abs(d) > Math.max(10, 0.04 * Math.max(base, n))) continue
        expect(verify(old({ duration: base }), cand({ duration: n }), { mismoAudio: true }).ok, `${base} s contra ${n} s`).toBe(true)
      }
    }
  })
  it('bastante más largo no dice «cortado»; bastante más corto no dice «otra versión»', () => {
    const larga = verify(old(), cand({ duration: 215 }), { mismoAudio: true }).problemsEs!.join(' ')
    expect(larga).toMatch(/Dura bastante más que el tuyo: 215 s contra 200 s\. Puede ser otra versión, más larga\./)
    expect(larga).not.toMatch(/cortad/)
    const corta = verify(old(), cand({ duration: 185 }), { mismoAudio: true }).problemsEs!.join(' ')
    expect(corta).toMatch(/Dura bastante menos que el tuyo: 185 s contra 200 s\. Puede estar cortado\./)
    expect(corta).not.toMatch(/versión/)
  })
})

describe('Bandeja: un «no sirve» con la nota que sube lo explica', () => {
  it('mejorNota: solo si las dos tienen nota y la nueva es más alta', () => {
    expect(mejorNota('A', 'F')).toBe(true)
    expect(mejorNota('B', 'A')).toBe(false)
    expect(mejorNota('A', 'A')).toBe(false)
    expect(mejorNota('A', null)).toBe(false)
  })
  it('F → A con cortes: «tiene mejor nota, pero no conviene reemplazarlo», no «no sirve» a secas', () => {
    const r = verify({ ...old(), flags: 'low_bitrate' }, cand({ flags: ['gaps'] }), { mismoAudio: true })
    expect(r.ok).toBe(false)
    const why = T.noSirve('Chica Brasileña.mp3', r.problems.join(' '), mejorNota(r.newGrade, r.oldGrade))
    expect(why).toMatch(/^Es el mismo audio que «Chica Brasileña\.mp3» y tiene mejor nota, pero no conviene reemplazarlo: El archivo nuevo tiene cortes/)
    expect(T.noSirve('x.mp3', 'No es mejor: …', false)).toMatch(/^Es el mismo audio que «x\.mp3», pero no sirve: /)
  })
  it('hecho de un archivo como el tuyo: la nota del nuevo es la del tuyo, no la «A» del análisis (el autor, 15/12: «¿la A se equivoca o qué?»)', () => {
    // espectros de 128 puntos (0–22 kHz): el tuyo corta en 18,2 kHz y el nuevo suma casi nada arriba (como «Cruz diablo», 20/10)
    const mp3 = Array.from({ length: 128 }, (_, i) => (i < 106 ? -60 : -150))
    const r = verify({ ...old(), cutoff: 18249, spectrum: mp3 }, cand({ spectrum: mp3.map((x, i) => (i < 106 ? x : -122)) }), { mismoAudio: true })
    expect(r).toMatchObject({ ok: false, newGrade: 'F', oldGrade: 'F', newLabel: 'hecho de un archivo como el tuyo' })
    expect(T.noSirve('x.mp3', r.problems.join(' '), mejorNota(r.newGrade, r.oldGrade))).toMatch(/pero no sirve: Parece hecho a partir de un archivo como el tuyo/)
    // lo revisado antes guardó la «A»: se corrige al leerlo
    const viejo = { ...r, newGrade: 'A', newLabel: 'Calidad CD real' }
    hechoDelTuyo(viejo)
    expect(viejo).toMatchObject({ newGrade: 'F', newLabel: 'hecho de un archivo como el tuyo' })
  })
})

describe('NAPIA: la misma vara que la Bandeja', () => {
  const rev = (duracion: number, nota: 'A' | 'B' = 'A') => ({ nota, effKbps: 1411, marcas: [], recortes: 0, lufs: -9, duracion })
  const tuya = (duracion: number) => ({ nota: 'F', kbps: 128, es: 'MP3 128', marcas: ['low_bitrate'], recortes: 0, lufs: -9, duracion }) as never
  it('el mismo audio por la huella con unos segundos de diferencia: es mejor (antes iba a descartados)', () => {
    expect(esMejor(rev(308.1), tuya(310.5), true)).toBe(true)
    expect(esMejor(rev(206), tuya(200), true)).toBe(true)
    expect(esMejor(rev(206), tuya(200))).toBe(false) // sin la huella no se puede decir que sea el mismo audio
    expect(esMejor(rev(215), tuya(200), true)).toBe(false)
  })
  it('lo que NAPIA trae como mejor, la Bandeja no lo rechaza (y al revés)', () => {
    for (const [n, t, m] of [[148, 145.9, true], [206, 200, true], [206, 200, false], [215, 200, true], [194, 200, true], [185, 200, false]] as const) {
      const bandeja = verify(old({ duration: t }), cand({ duration: n }), { mismoAudio: m }).ok
      expect(esMejor(rev(n), tuya(t), m), `${n} s contra ${t} s`).toBe(bandeja)
    }
  })
})

describe('la huella: el mismo audio aunque dure unos segundos más (soundmatch.ts, sameAudioLonger)', () => {
  let seed = 11
  const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const song = (frames: number) => { const fp = new Uint32Array(frames); let v = (rnd() * 2 ** 32) >>> 0; for (let i = 0; i < frames; i++) { for (let b = 0; b < 32; b++) if (rnd() < 0.12) v ^= 1 << b; fp[i] = v >>> 0 } return fp }
  const ruido = (fp: Uint32Array) => fp.map((v) => (rnd() < 0.3 ? v ^ (1 << Math.floor(rnd() * 32)) : v) >>> 0)
  const tuya = song(Math.round(120 * FRAMES_PER_SECOND))
  it('6 s más (silencio o aplausos al final): el mismo audio, no otra versión', () => {
    expect(compararHuellas(ruido(tuya), 206, tuya, 200)).toBe('mismo')
  })
  it('15 s más: ya no es el mismo (puede ser otra versión)', () => {
    expect(compararHuellas(ruido(tuya), 215, tuya, 200)).toBe('version')
  })
})
