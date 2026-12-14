// El corte de frecuencias contra el tope del formato (14/12): a menos de ~0,5 kHz del tope no se corta nada.
import { describe, expect, it } from 'vitest'
import { llegaHastaArriba, seCortaDeVerdad, topeDelCorte } from '@paila/shared/corte'

describe('llega hasta arriba o se corta', () => {
  it('el tope es la mitad del muestreo, o 22,05 kHz si es más alto (lo máximo que mide el análisis)', () => {
    expect(topeDelCorte(44100)).toBe(22050)
    expect(topeDelCorte(48000)).toBe(22050)
    expect(topeDelCorte(96000)).toBe(22050)
    expect(topeDelCorte(32000)).toBe(16000)
    expect(topeDelCorte(null)).toBe(22050)
  })
  for (const sr of [44100, 48000, 96000]) {
    it(`${sr} Hz: justo en el tope y a menos de 0,5 kHz, llega; 16, 19 y 20 kHz, se corta`, () => {
      expect(llegaHastaArriba(22050, sr)).toBe(true)
      expect(llegaHastaArriba(22100, sr)).toBe(true)
      expect(llegaHastaArriba(21600, sr)).toBe(true)
      expect(llegaHastaArriba(21000, sr)).toBe(false)
      for (const hz of [16000, 19000, 20000]) {
        expect(llegaHastaArriba(hz, sr)).toBe(false)
        expect(seCortaDeVerdad(128, 900, hz, sr)).toBe(true)
      }
      expect(seCortaDeVerdad(1411, 2117, 22050, sr)).toBe(false) // 24 bits entero: no se corta
    })
  }
  it('un corte en 22,1 kHz con ~1411 kbps no dice «se corta» y sin dato de corte no llega', () => {
    expect(seCortaDeVerdad(1411, 1700, 22100, 44100)).toBe(false)
    expect(llegaHastaArriba(null, 44100)).toBe(false)
  })
  it('un archivo de 32 kHz: su tope es 16 kHz', () => {
    expect(llegaHastaArriba(16000, 32000)).toBe(true)
    expect(llegaHastaArriba(12000, 32000)).toBe(false)
  })
})

describe('auditoría 14/12: «suena como ~N kbps» no contradice la nota', () => {
  it('un 24 bits con nota A y corte en 20,9 kHz (September: 1678 kbps, suena como 1411) no sale en rojo', () => {
    expect(seCortaDeVerdad(1411, 1678, 20876, 44100, 'A')).toBe(false)
    expect(seCortaDeVerdad(1411, 1678, 20876, 44100)).toBe(false) // aun sin nota: el análisis dice CD
  })
  it('un FLAC con nota B «suena completo» (corte en 20,2 kHz, ~256) no dice «suena como ~256»; con D o F sí', () => {
    expect(seCortaDeVerdad(256, 1714, 20241, 44100, 'B')).toBe(false)
    expect(seCortaDeVerdad(256, 1798, 20134, 48000, 'D')).toBe(true)
    expect(seCortaDeVerdad(128, 794, 17076, 44100, 'F')).toBe(true)
  })
})
