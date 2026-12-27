// Títulos en otros alfabetos en «Disco, año y pista» (core/otras-letras.ts, usado por comoSeLlama): el texto comparable de siempre
// (dupnames.ts, normalize) borra todo lo que no es a-z o 0-9, y dos títulos en japonés o en cirílico daban «iguales». La comparación
// nueva va aparte: `normalize` queda exactamente como estaba, porque Duplicados depende de él (revisión del 26/12).
import { describe, expect, it } from 'vitest'
import { normalize } from '@paila/core/dupnames'
import { comoSeLlama } from '@paila/core/mb-pista'
import { mismaGrabacion } from '@paila/core/misma-grabacion'
import { otrasLetras } from '@paila/core/otras-letras'

describe('¿se llama igual?, en cualquier alfabeto', () => {
  it('dos títulos distintos en otro alfabeto son otro tema, y el mismo es igual', () => {
    expect(comoSeLlama('残酷な天使のテーゼ', '魂のルフラン')).toBe('otro')
    expect(comoSeLlama('Группа крови', 'Звезда по имени Солнце')).toBe('otro')
    expect(comoSeLlama('ГРУППА КРОВИ!', 'группа крови')).toBe('igual')
    expect(comoSeLlama('残酷な天使のテーゼ', '残酷な天使のテーゼ')).toBe('igual')
  })

  it('las marcas cuentan fuera del alfabeto latino: «バス» no es «パス» ni «दिल» es «दाल»', () => {
    expect(otrasLetras('バス')).not.toBe(otrasLetras('パス'))
    expect(comoSeLlama('バス', 'パス')).toBe('otro')
    expect(comoSeLlama('दिल', 'दाल')).toBe('otro')
    expect(comoSeLlama('दिल', 'दिल')).toBe('igual')
    // con el código de la otra: no pasa el filtro, no se usa
    const t = { title: 'バス', artist: 'Artista', duration: 200 }
    expect(mismaGrabacion(t, { title: 'パス', artist: 'Artista', length: 200 })).toBe('otro')
    expect(mismaGrabacion(t, { title: 'バス', artist: 'Artista', length: 200 })).toBe('igual')
  })

  it('vacío contra vacío nunca es «igual»: dos títulos de solo signos son iguales solo si se escriben igual', () => {
    expect(comoSeLlama('+', '÷')).toBe('otro')
    expect(comoSeLlama('???', '!!!')).toBe('otro')
    expect(comoSeLlama('+', '+')).toBe('igual')
  })

  it('con letras latinas, lo de siempre: una traducción entre paréntesis no cambia nada; dos escrituras distintas, a lo sumo parecido', () => {
    expect(comoSeLlama('Sakura', 'Sakura (桜)')).toBe('igual')
    expect(comoSeLlama('Canción del Año', 'cancion del ano')).toBe('igual')
    expect(comoSeLlama('Tema バス', 'Tema パス')).toBe('parecido')
    expect(comoSeLlama('Billie Jean', 'Vietnam')).toBe('otro')
  })
})

describe('normalize, el texto de Duplicados, queda como estaba', () => {
  it('lo que no es a-z o 0-9 se va, como siempre', () => {
    expect(normalize('Canción larga [*]')).toBe(normalize('Canción larga'))
    expect(normalize('Sakura (桜)')).toBe(normalize('Sakura'))
    expect(normalize('Nº 5')).toBe(normalize('N° 5'))
    expect(normalize('Live!!!')).toBe('live')
    expect(normalize('残酷な天使のテーゼ')).toBe('')
    expect(normalize('Røyksopp')).toBe('r yksopp')
  })
})
