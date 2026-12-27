// «Queda en…», en los Ajustes de NAPIA (apps/napia/ui/src/Opciones.tsx): en Mac decía «el disco /» (26/12). Va el nombre del disco y,
// si no se sabe, solo el espacio libre. En Windows sigue la letra con su nombre.
import os from 'node:os'
import { afterEach, describe, expect, it } from 'vitest'
import { infoDisco } from '@paila/core/sockseek/carpetas'
import type { Disco } from '@paila/shared/napia'
import { ponerIdioma } from '@paila/shared/idioma'
import { textoDisco } from '../apps/napia/ui/src/Opciones'

const disco = (raiz: string, mas: Partial<Disco> = {}): Disco => ({ raiz, etiqueta: null, libre: 20e9, total: 100e9, externo: null, red: false, ...mas })
afterEach(() => ponerIdioma('es'))

describe('dónde queda lo que baja NAPIA', () => {
  it('en Mac, el nombre del disco; sin nombre, nada más que el espacio', () => {
    expect(textoDisco(disco('/', { etiqueta: 'Macintosh HD' }))).toBe('Queda en el disco Macintosh HD: hay 20 GB libres.')
    expect(textoDisco(disco('/Volumes/SSD', { etiqueta: 'SSD', libre: null }))).toBe('Queda en el disco SSD.')
    expect(textoDisco(disco('/'))).toBe('Hay 20 GB libres.')
    expect(textoDisco(disco('/', { libre: null }))).toBe('')
    ponerIdioma('en')
    expect(textoDisco(disco('/', { etiqueta: 'Macintosh HD' }))).toBe("It's saved on drive Macintosh HD: 20 GB free.")
    expect(textoDisco(disco('/'))).toBe('20 GB free.')
  })
  it('en Windows, igual que siempre', () => {
    expect(textoDisco(disco('F:\\', { etiqueta: 'SSD EXTERNO', externo: true }))).toBe('Queda en el disco F: («SSD EXTERNO») (externo): hay 20 GB libres.')
    expect(textoDisco(disco('C:\\', { externo: false, libre: null }))).toBe('Queda en el disco C: (el de la compu).')
  })
  it('nunca nombra una barra sola con el disco de verdad', () => {
    expect(textoDisco(infoDisco(os.tmpdir()))).not.toMatch(/disco \/|disco :/)
  })
})
