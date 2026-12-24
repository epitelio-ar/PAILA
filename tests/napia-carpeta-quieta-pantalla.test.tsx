// NAPIA, lo que se lee en Bajando cuando la carpeta entera de un disco empezó a llegar y dejó de avanzar (E203 paso 3, 23/12): mientras
// espera, que hace un rato que no llega nada y qué va a pasar; después de cortarla, que se frenó y qué quedó (no «nadie la mandó»). En
// castellano y en inglés. Cómo se corta: tests/napia-carpeta-quieta.test.ts.
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { FaseCarpeta, IntentoCarpeta } from '@paila/shared/napia'
import { enCarpeta } from '../apps/napia/electron/corriendo'
import { ahoraFase, fraseFase } from '../apps/napia/ui/src/fase'
import Temas from '../apps/napia/ui/src/Temas'

afterEach(() => ponerIdioma('es'))
const frenada: FaseCarpeta = { tipo: 'bajando', archivos: 1, porcentaje: 38, va: 5, de: 12, quieta: true }
const temas = [{ artist: 'A', title: 'Uno' }, { artist: 'A', title: 'Dos' }]
const pantalla = (carpeta: IntentoCarpeta) => renderToStaticMarkup(<Temas status={enCarpeta({ id: 't', nombre: 'L', folder: 'X:/l', log: [], temas, llegaron: carpeta.temas })} running esDisco carpeta={carpeta} accionDe={() => null} onReintentar={() => {}} />)

describe('la carpeta que se frena, en la pantalla', () => {
  it('mientras espera: no dice que llega de a uno, dice que no llega nada y qué sigue', () => {
    expect(fraseFase(frenada)).toBe(' (archivo 5 de 12 · hace un rato que no llega nada: si sigue así, NAPIA la deja y busca lo que falta tema por tema)')
    expect(fraseFase({ ...frenada, de: null })).toBe(' (archivo 5 · hace un rato que no llega nada: si sigue así, NAPIA la deja y busca lo que falta tema por tema)')
    expect(ahoraFase(frenada)).toBe('Esperando que la carpeta siga llegando…')
    // ya bajó todo y falta que sockseek termine: eso no está frenado
    expect(fraseFase({ ...frenada, porcentaje: 100, va: 12 })).toBe(' (ya bajaron los 12 archivos: falta revisarlos)')
    expect(ahoraFase({ ...frenada, quieta: undefined })).toBe('Bajando la carpeta entera…')
    ponerIdioma('en')
    expect(fraseFase(frenada)).toBe(" (file 5 of 12 · nothing has arrived for a while: if it stays like this, NAPIA drops it and looks for what's missing track by track)")
    expect(ahoraFase(frenada)).toBe('Waiting for the folder to keep arriving…')
  })
  it('si se rompió algo en el medio, tampoco dice que nadie la mandó; y si uno no apareció al guardarlo, lo dice', () => {
    const nada = { llegaron: 0, truchos: 0, de: 2, error: true }, algo = { llegaron: 1, truchos: 0, de: 2, error: true, temas: ['a|uno'] }
    expect(pantalla(nada)).toContain('La carpeta entera se cortó por un error: va tema por tema.')
    expect(pantalla(nada)).not.toContain('Nadie mandó')
    expect(pantalla(algo)).toContain('La carpeta entera trajo 1 de 2; lo demás va tema por tema. Se cortó por un error: quedó lo que ya se había guardado.')
    expect(pantalla({ ...algo, error: undefined, perdidos: 1 })).toContain('Un tema que había llegado no apareció al ir a guardarlo: se busca suelto.')
    ponerIdioma('en')
    expect(pantalla(nada)).toContain('The whole folder stopped because of an error: it goes track by track.')
    expect(pantalla(algo)).toContain('It stopped because of an error: what was already saved was kept.')
    expect(pantalla({ ...algo, perdidos: 2 })).toContain('2 tracks that had arrived weren&#x27;t there when saving them')
  })
  it('si llegó y no quedó ninguno (no apareció, era trucho o no se reconoció), no dice que nadie la mandó (E205)', () => {
    const nada = { llegaron: 0, truchos: 0, de: 2 }
    for (const x of [{ perdidos: 1 }, { truchos: 2 }, { sinReconocer: 1 }]) {
      expect(pantalla({ ...nada, ...x })).toContain('De la carpeta entera no quedó ningún tema: va tema por tema.')
      expect(pantalla({ ...nada, ...x })).not.toContain('Nadie mandó')
    }
    expect(pantalla({ ...nada, perdidos: 1 })).toContain('Un tema que había llegado no apareció al ir a guardarlo: se busca suelto.')
    ponerIdioma('en')
    expect(pantalla({ ...nada, perdidos: 1 })).toContain('No track from the whole folder could be kept: it goes track by track.')
  })
  it('después de cortarla: qué trajo y que se frenó; sin ninguno, no dice que nadie la mandó', () => {
    const algo = { llegaron: 1, truchos: 0, de: 2, frenadas: 1, temas: ['a|uno'] }, nada = { llegaron: 0, truchos: 0, de: 2, frenadas: 1 }
    expect(pantalla(algo)).toContain('La carpeta entera trajo 1 de 2; lo demás va tema por tema. Dejó de avanzar y NAPIA no la siguió esperando: quedó lo que ya había llegado entero.')
    expect(pantalla({ ...algo, frenadas: 2 })).toContain('2 carpetas dejaron de avanzar y NAPIA no las siguió esperando')
    expect(pantalla(nada)).toContain('La carpeta entera empezó a llegar pero dejó de avanzar: va tema por tema.')
    expect(pantalla(nada)).not.toContain('Nadie mandó')
    expect(pantalla({ ...nada, frenadas: undefined })).toContain('Nadie mandó la carpeta entera: va tema por tema.')
    ponerIdioma('en')
    expect(pantalla(algo)).toContain('It stopped moving and NAPIA stopped waiting for it: what had fully arrived was kept.')
    expect(pantalla(nada)).toContain('The whole folder started arriving but stopped moving: it goes track by track.')
  })
})
