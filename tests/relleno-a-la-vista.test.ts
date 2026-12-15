// Los rellenos («[unknown]», «Unknown Artist», «-») se ven como vacíos también en la tabla de Tu música, la ficha y el
// reproductor (shared/trackinfo.ts, `display`): la prueba en su PC del 15/12 los mostraba tal cual aunque Ordenar ya los trataba
// como vacíos. Y el mismo relleno es el de core (names.ts lo reexporta de shared/relleno.ts).
import { describe, expect, it } from 'vitest'
import { display, PROBLEM_TESTS } from '@paila/shared/trackinfo'
import { isPlaceholder as deCore } from '@paila/core/names'
import { isPlaceholder } from '@paila/shared/relleno'
import type { Track } from '@paila/shared/types'

const tema = (rel: string, artist: string | null, title: string | null, albumArtist: string | null = null) =>
  ({ id: 1, rel, ext: 'mp3', artist, title, albumArtist, missing: false, flags: null, error: null } as unknown as Track)

describe('rellenos a la vista', () => {
  it('«[unknown]» como artista: sale el del nombre del archivo, avisando', () => {
    expect(display(tema('Varios/Night Lovell - Night-Rider.mp3', '[unknown]', 'Night-Rider'))).toEqual({ artist: 'Night Lovell', title: 'Night-Rider', fromName: true })
  })
  it('sin nada que leer en el nombre: vacío, no «[unknown]»', () => {
    const d = display(tema('Varios/Night-Rider.mp3', '[unknown]', 'Night-Rider'))
    expect(d.artist).toBe('')
    expect(d.title).toBe('Night-Rider')
  })
  it('el artista del disco sirve si el del tema es relleno; los dos rellenos, ninguno', () => {
    expect(display(tema('a/b.mp3', 'Unknown Artist', 'Tema', 'Soda Stereo')).artist).toBe('Soda Stereo')
    expect(display(tema('a/b.mp3', '-', 'Tema', '[unknown]')).artist).toBe('')
  })
  it('un título relleno usa el del nombre del archivo', () => {
    expect(display(tema('a/03 - Plan B - Si no te tengo.mp3', 'Plan B', '[untitled]')).title).toBe('Si no te tengo')
  })
  it('cuenta como «sin tags» (tarjeta de Inicio y filtro)', () => {
    expect(PROBLEM_TESTS.no_tags(tema('a/X - Y.mp3', '[unknown]', 'Y'))).toBe(true)
    expect(PROBLEM_TESTS.no_tags(tema('a/X - Y.mp3', 'X', 'Y'))).toBe(false)
  })
  it('nombres de verdad no se tocan', () => {
    for (const a of ['!!!', '?uestlove', 'Unknown Mortal Orchestra', 'Los Desconocidos de Siempre']) expect(display(tema('a/b.mp3', a, 'Tema')).artist).toBe(a)
  })
  it('core y shared usan el mismo', () => expect(deCore).toBe(isPlaceholder))
})
