// NAPIA: el orden de la tanda y la memoria de lo que nadie tenía (14/12). Sin red ni reloj: el archivo en una carpeta temporal y la hora a mano.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { OLVIDAR_DIAS, leerNadie, ordenarTanda, recordarNadie } from '@paila/core/sockseek/orden-tanda'

const DIA = 86_400_000, HOY = Date.UTC(2026, 11, 14)
const dirs: string[] = []
const archivo = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'napia-nadie-')); dirs.push(d); return path.join(d, 'nadie-lo-tiene.json') }
afterEach(() => { for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true }) })
const t = (artist: string, title: string, state = 'noEncontrado') => ({ artist, title, state })

describe('lo que nadie tenía se recuerda 14 días', () => {
  it('se recuerda, y a los 14 días se olvida', () => {
    const f = archivo()
    recordarNadie(f, [t('Malpaso', 'Simple'), t('Duki', 'Xanax', 'bajado')], HOY)
    expect(Object.keys(leerNadie(f, HOY + 13 * DIA))).toEqual(['malpaso|simple'])
    expect(leerNadie(f, HOY + OLVIDAR_DIAS * DIA)).toEqual({})
  })
  it('si después llega, se olvida; lo que no se pudo bajar o llegó sin servir también va al final (15/12)', () => {
    const f = archivo()
    // El autor, 15/12: al mandar mejorar calidad desde PAILA, «arrancaba con los que ya había fallado uno tras otro»
    const trucho = { ...t('Malpaso', 'Falso', 'bajado'), calidad: { estado: 'soloFalsa' } }
    recordarNadie(f, [t('Malpaso', 'Simple'), t('Malpaso', 'Avanzar', 'fallo'), trucho, t('Malpaso', 'Bien', 'bajado')], HOY)
    expect(Object.keys(leerNadie(f, HOY)).sort()).toEqual(['malpaso|avanzar', 'malpaso|falso', 'malpaso|simple'])
    recordarNadie(f, [t('Malpaso', 'Avanzar', 'bajado'), t('Malpaso', 'Falso', 'bajado')], HOY + DIA)
    recordarNadie(f, [t('Malpaso', 'Simple', 'bajado')], HOY + DIA)
    expect(leerNadie(f, HOY + DIA)).toEqual({})
  })
  it('un archivo roto o ausente es una memoria vacía', () => {
    const f = archivo()
    expect(leerNadie(f, HOY)).toEqual({})
    fs.writeFileSync(f, '{no es json')
    expect(leerNadie(f, HOY)).toEqual({})
  })
})

describe('el orden de la tanda', () => {
  const lista = [
    t('', 'Oriental Voice Soundscape', 'espera'), t('El Bordo', 'Pista 12', 'espera'), t('Malpaso', 'Simple', 'espera'), t('Cumbia y Cuarteto', 'WALTER OLMOS', 'espera'),
    t('Las Pastillas Del Abuelo', 'Muchas cosas', 'espera'), t('Duki', 'Xanax', 'espera'),
  ]
  it('primero los limpios (en su orden), después los dudosos', () => {
    expect(ordenarTanda(lista, {}).map((x) => x.title)).toEqual(['Simple', 'Muchas cosas', 'Xanax', 'Oriental Voice Soundscape', 'Pista 12', 'WALTER OLMOS'])
  })
  it('lo que nadie tenía hace poco va al final, lo limpio antes que lo dudoso', () => {
    const f = archivo()
    const m = recordarNadie(f, [t('Malpaso', 'Simple'), t('El Bordo', 'Pista 12')], HOY)
    expect(ordenarTanda(lista, m).map((x) => x.title)).toEqual(['Muchas cosas', 'Xanax', 'Oriental Voice Soundscape', 'WALTER OLMOS', 'Simple', 'Pista 12'])
  })
  it('sin nada recordado y todo limpio, el orden no cambia', () => {
    const l = [t('A', 'uno'), t('B', 'dos'), t('C', 'tres')]
    expect(ordenarTanda(l, {})).toEqual(l)
  })
})
