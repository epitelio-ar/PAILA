// Qué versión es una grabación de MusicBrainz (core/version-grabacion.ts): el único lugar donde se decide, para comparar lo que
// dice el código de grabación con lo que dicen el sonido y el nombre. Revisión del 26/12: un «edit» de simple, de radio, de álbum o
// de video es otra edición, no otra versión; y una aclaración que nombra un disco no dice nada.
import { describe, expect, it } from 'vitest'
import { mismaVersion, textoDeToma, versionDe } from '@paila/core/version-grabacion'
import { desacuerdoTexto } from '@paila/shared/version-grabacion'

const de = (title: string, disambiguation?: string, tipos?: string[][]) => versionDe({ title, disambiguation, releases: tipos?.map((t, i) => ({ id: `r${i}`, title: 'd', 'release-group': { 'secondary-types': t } })) })

describe('qué versión es una grabación', () => {
  it('de estudio si nada dice otra cosa: ni un «edit», ni «album version», ni un remaster, ni un disco nombrado en la aclaración', () => {
    for (const a of [undefined, 'single edit', 'radio edit', 'album edit', '2009 edit', 'video edit', 'album version', 'single version', '2011 remaster', 'album version from "Live Through This"', 'from Live at Leeds', 'extended mix'])
      expect(de('Tema', a), String(a)).toEqual({ clase: 'estudio' })
    expect(de('Live and Let Die')).toEqual({ clase: 'estudio' }) // «live» en el nombre del tema no es un vivo
  })

  it('en vivo: por la aclaración, por el título entre paréntesis o después de un guion, o porque todos sus discos son en vivo', () => {
    expect(de('Tema', 'live, 1995-03-04: Obras').clase).toBe('vivo')
    expect(de('Tema (Live)').clase).toBe('vivo')
    expect(de('Tema - En vivo').clase).toBe('vivo')
    expect(de('Tema', undefined, [['Live'], ['Live', 'Compilation']]).clase).toBe('vivo')
    expect(de('Tema', undefined, [['Live'], []]).clase).toBe('estudio') // también está en un disco de estudio
  })

  it('remix, dub y otras tomas son otra versión; mono y estéreo, el canal', () => {
    expect(de('Tema (Fulano Remix)').clase).toBe('mezcla')
    expect(de('Tema', 'dub').clase).toBe('mezcla')
    expect(de('Tema', 'demo').clase).toBe('otra')
    expect(de('Tema', 're-recorded').clase).toBe('otra')
    expect(de('Tema', 'original mono studio mix')).toEqual({ clase: 'estudio', canal: 'mono' })
    expect(de('Tema (Stereo)')).toEqual({ clase: 'estudio', canal: 'stereo' })
  })

  it('¿la misma versión?: la misma clase, y el mismo canal si las dos lo dicen', () => {
    expect(mismaVersion({ clase: 'estudio' }, { clase: 'estudio', canal: 'mono' })).toBe(true)
    expect(mismaVersion({ clase: 'estudio', canal: 'stereo' }, { clase: 'estudio', canal: 'mono' })).toBe(false)
    expect(mismaVersion({ clase: 'vivo' }, { clase: 'estudio' })).toBe(false)
    expect(desacuerdoTexto({ codigo: { v: { clase: 'vivo' } }, otro: { v: { clase: 'estudio', canal: 'mono' } }, fuente: 'sonido' })).toBe('El código dice en vivo y el sonido dice de estudio, mono')
    expect(desacuerdoTexto({ codigo: { crudo: 'Tema (BBC session)' }, otro: { crudo: 'Tema' }, fuente: 'nombre' })).toBe('El código dice «Tema (BBC session)» y por el nombre se encontró «Tema»')
  })

  it('la misma toma se reconoce por el texto: título y aclaración, sin invitados ni una lista corta de ediciones', () => {
    const t = (title: string, disambiguation?: string) => textoDeToma({ title, disambiguation })
    // lo que no cambia la toma
    for (const [ti, ac] of [['Tema', '2011 remaster'], ['Tema (Remastered 2011)', undefined], ['Tema', 'album version'], ['Tema (Single Edit)', undefined], ['Tema', 'radio edit'], ['Tema', 'explicit'], ['Tema', 'stereo'], ['Tema (feat. Fulano)', undefined], ['Tema feat. Fulano & Mengano', 'clean']] as const)
      expect(t(ti, ac), `${ti} · ${ac}`).toBe(t('Tema'))
    expect(t('(No puedo) Tema')).toBe(t('(No Puedo) Tema'))
    expect(t('Suite, Pt. 2')).toBe(t('Suite, Part 2'))
    expect(t('Tú & Yo')).toBe(t('Tu and Yo'))
    // lo que sí, o no se sabe: queda en el texto y no da igual
    for (const ac of ['alternative version', "Taylor's version", 'BBC session', 'take 2', 'mono', 'live', 'demo', 'bonus track', 'album version from "Otro Disco"'])
      expect(t('Tema', ac), ac).not.toBe(t('Tema'))
    expect(t('Suite, Part 1')).not.toBe(t('Suite, Part 2'))
    expect(t('バス')).not.toBe(t('パス'))
  })
})
