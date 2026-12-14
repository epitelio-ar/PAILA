// Lo que queda guardado en la base con palabras se lee en el idioma de ahora (recorrido del 11/12, R2): los motivos y avisos de
// Duplicados (la lista guardada, core/repetidos-guardados.ts) y la etiqueta de la nota en la Bandeja («Calidad CD real»).
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { enEsteIdioma, ponerIdioma } from '@paila/shared/idioma'
import { grupoEnIdioma, T } from '@paila/core/duplicates.textos'
import '@paila/core/analysis/grade.textos'

afterEach(() => ponerIdioma('es'))
const grupo = (level: string, why: string, warning: string | null = null) => ({ level, label: 'x', why, warning })

describe('los grupos de repetidos guardados, con la app en otro idioma', () => {
  it('buscados en castellano y leídos en inglés: título, motivos y aviso en inglés', () => {
    ponerIdioma('es')
    const guardados = [
      grupo('exact', [T.porArchivo, T.porAudio].join('; '), T.titulosDistintos),
      grupo('version', [T.otraVersion, T.compartenAudio(44, ''), T.compartenPedazo(12, T.corrido(3)), T.suenanDistinto].join('; ')),
      grupo('probable', T.porLargo, T.unoDuraMas(true, '7 s')),
      grupo('quality', T.porSonido, T.unoDuraMas(false, '2 s')),
    ]
    ponerIdioma('en')
    const [a, b, c, d] = guardados.map(grupoEnIdioma)
    expect(a).toEqual({ level: 'exact', label: 'Identical', why: 'there are identical copies, byte for byte; the same audio, bit for bit (only the tags, the name or the format change)', warning: T.titulosDistintos })
    expect(b.label).toBe("Versions (they're not duplicates)")
    expect(b.why).toBe('same track, another version; they share 44 s of audio; they share a 12 s piece (an intro, a sample or a chorus), shifted 3 s; same name and length, but they sound different')
    expect(c.warning).toBe('The longest one is 7 s longer than the shortest (a video intro, applause or silence): listen to them before you choose.')
    expect(d.warning).toBe('One is 2 s longer than the other (a video intro, applause or silence): listen to them before you choose.')
    for (const g of [a, b, c, d]) expect(`${g.label} ${g.why} ${g.warning}`).not.toMatch(/comparten|mismo|copias|dura /)
  })
  it('y al revés: buscados en inglés, leídos en castellano', () => {
    ponerIdioma('en')
    const g = grupo('version', [T.otraVersion, T.compartenAudio(44, T.corrido(5))].join('; '))
    ponerIdioma('es')
    expect(grupoEnIdioma(g)).toMatchObject({ label: 'Versiones (no son duplicados)', why: 'mismo tema, otra versión; comparten 44 s de audio, corrido 5 s' })
  })
  it('lo que no reconoce queda como estaba', () => {
    expect(grupoEnIdioma(grupo('rara', 'una frase vieja que ya no existe')).why).toBe('una frase vieja que ya no existe')
  })
  it('la lista guardada pasa por ahí al leerse', () => {
    expect(fs.readFileSync('packages/core/repetidos-guardados.ts', 'utf8')).toContain('grupos.push({ ...grupoEnIdioma(g), items, keep,')
  })
})

describe('la Bandeja', () => {
  it('la etiqueta de la nota del archivo que llegó se lee en el idioma de ahora', () => {
    ponerIdioma('en')
    expect(enEsteIdioma('Calidad CD real')).toBe('Real CD quality')
    expect(fs.readFileSync('packages/core/inboxflow.ts', 'utf8')).toContain('if (c?.newLabel) c.newLabel = enEsteIdioma(c.newLabel)')
  })
})
