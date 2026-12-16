// Lo que el autor marcó «No son repetidos» en su biblioteca (tropiezos del 14-15/12, docs/pruebas/tropiezos-2026-12-15/):
// otra toma del mismo tema no es un repetido aunque la huella diga que suenan igual (core/dupnames.ts, otraToma).
import { describe, expect, it } from 'vitest'
import { otraToma } from '@paila/core/dupnames'
import { discoEnVivo } from '@paila/core/versionwords'

const t = (rel: string, artist: string | null, title: string | null, album: string | null = null) => ({ rel, artist, title, album })
const R = 'Biblioteca/Patricio Rey y sus Redonditos de Ricota'

describe('Duplicados: otra toma del mismo tema', () => {
  it('en vivo contra estudio: el disco del estadio con el año es en vivo', () => {
    expect(discoEnVivo('Estadio Chateau Carreras 2001, CD1')).toBe(true)
    expect(discoEnVivo('Oktubre')).toBe(false)
    expect(otraToma(t(`${R}/2001 - Estadio Chateau Carreras 2001, CD2/Jijiji.flac`, 'Patricio Rey', 'Jijiji', 'Estadio Chateau Carreras 2001'), t(`${R}/1986 - Oktubre/Jijiji.flac`, 'Patricio Rey', 'Jijiji', 'Oktubre'))).toBe(true)
    // sin el disco en los tags, alcanza la carpeta
    expect(otraToma(t(`${R}/2001 - Estadio Chateau Carreras 2001, CD1/Mi perro dinamita.flac`, null, null), t(`${R}/1991 - La mosca y la sopa/Mi perro dinamita.flac`, null, null))).toBe(true)
  })
  it('otra mezcla o edición: remix, mix, extended, instrumental, rebassed, 28Hz', () => {
    const pares: [string, string][] = [
      ['Crystal Waters/Gypsy Woman.mp3', "Crystal Waters/Gypsy Woman (She's Homeless) (La Da Dee La Da Da) (Basement Boy Strip To The Bone Mix).flac"],
      ["Limp Bizkit/Rollin' (Air Raid Vehicle).flac", "Limp Bizkit/Rollin' (Urban Assault Vehicle).flac"],
      ['Michael Jackson/Black or White.flac', 'Michael Jackson/Black Or White (Instrumental).flac'],
      ['Radiorama/Chance to desire.flac', 'Radiorama/Chance To Desire (Remix).mp3'],
      ['Rick Astley/Never Gonna Give You Up.mp3', 'Rick Astley/Never Gonna Give You Up (Cake Mix).flac'],
      ['Sade/The Sweetest Taboo.flac', 'Sade/The Sweetest Taboo (Extended Version).flac'],
      ['Shakedown/At Night (original).flac', 'Shakedown/At Night.mp3'],
      ['Taylor Swift/Look What You Made Me Do.mp3', 'Taylor Swift/Look What You Made Me Do 28Hzandup.mp3'],
      ['Taylor Swift/Bad Blood (REBASSED).mp3', 'Taylor Swift/Bad Blood.flac'],
    ]
    for (const [a, b] of pares) expect(otraToma(t(a, null, null), t(b, null, null)), `${a} / ${b}`).toBe(true)
  })
  it('artista y título distintos que la huella confunde', () => {
    expect(otraToma(t('Øostil/Singularity.mp3', 'Øostil', 'Singularity'), t('Astrix/Alien Turned Human.mp3', 'Astrix', 'Alien Turned Human'))).toBe(true)
    expect(otraToma(t('Robert Hood/Nothing Stops Detroit.mp3', 'Robert Hood', 'Nothing Stops Detroit'), t('Tale Of Us/Nova.mp3', 'Tale Of Us', 'Nova'))).toBe(true)
  })
  it('lo que sí es el mismo tema sigue siendo repetido', () => {
    const iguales: [ReturnType<typeof t>, ReturnType<typeof t>][] = [
      [t('La Renga/Oscuro diamante.mp3', 'La Renga', 'Oscuro Diamante'), t('La Renga/Oscuro Diamante.flac', 'La Renga', 'Oscuro Diamante')],
      [t('Queen/Bohemian Rhapsody (Remastered 2011).flac', 'Queen', 'Bohemian Rhapsody (Remastered 2011)'), t('Queen/Bohemian Rhapsody.mp3', 'Queen', 'Bohemian Rhapsody')],
      [t('Bhavi/Besame (feat. Seven Kayne).mp3', 'Bhavi', 'Besame (feat. Seven Kayne)'), t('Bhavi/Besame.flac', 'Bhavi', 'Besame')],
      [t('Funkytown (Single Version).mp3', 'Lipps Inc.', 'Funkytown (Single Version)'), t('Funkytown.flac', 'Lipps Inc.', 'Funkytown')],
      [t('Soda Stereo/1984 - Soda Stereo/Te hacen falta vitaminas.flac', 'Soda Stereo', 'Te hacen falta vitaminas', 'Soda Stereo'), t('Soda Stereo/Te hacen falta vitaminas (2007).mp3', 'Soda Stereo', 'Te hacen falta vitaminas')],
      // el mismo tema mal nombrado (mismo artista): sigue junto, con su aviso (Conjure Drama / Balearia)
      [t('Conjure Drama.mp3', 'Conjure', 'Drama'), t('Conjure Balearia.mp3', 'Conjure', 'Balearia')],
    ]
    for (const [a, b] of iguales) expect(otraToma(a, b), `${a.rel} / ${b.rel}`).toBe(false)
  })
})
