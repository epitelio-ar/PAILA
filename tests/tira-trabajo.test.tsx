// Lo que se vio en el uso del 27/12: el cartel de un trabajo en la tira de arriba mostraba una copia recortada que no contestaba al
// tocarla, y en Tapas un botón contaba tapas (4) y el de aplicar, temas (9).
import { afterEach, describe, expect, it } from 'vitest'
import fs from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import type { CoverProposal, JobState } from '@paila/shared/types'
import { JobPanel } from '../apps/paila/ui/src/jobs'
import { temasQueCambian } from '../apps/paila/ui/src/AlbumsCovers'

afterEach(() => ponerIdioma('es'))
const JOB = { kind: 'names', label: 'Buscando nombres oficiales', running: true, cancelling: false, failed: false, done: 428, total: 5240, found: 3, errors: 0, problems: [], startedAt: Date.now() - 60_000, finishedAt: null, current: 'CA7RIEL - No Aterrizó', summary: null } as unknown as JobState

describe('el cartel de un trabajo en la tira de arriba', () => {
  it('es el mismo panel que en su pantalla: se toca, dice qué está haciendo y se puede cancelar', () => {
    const t = fs.readFileSync('apps/paila/ui/src/Tira.tsx', 'utf8')
    expect(t).toMatch(/<JobPanel job=\{j\} unit="">/)
    expect(t).toMatch(/<CancelarTrabajo job=\{j\} tipo=\{j\.kind\} \/>/)
    const h = renderToStaticMarkup(<JobPanel job={JOB} unit="" />)
    expect(h).toContain('Ver qué está haciendo')
    expect(h).toContain('abre-detalle')
  })
  it('sin unidad no queda un espacio de más', () => {
    expect(renderToStaticMarkup(<JobPanel job={JOB} unit="" />)).toContain('</b> de 5.240 (8%)')
    ponerIdioma('en')
    expect(renderToStaticMarkup(<JobPanel job={JOB} unit="" />)).toContain('</b> of 5,240 (8%)')
  })
})

describe('Tapas: el botón dice cuántos temas cambian, lo mismo que después cuenta Aplicar', () => {
  const p = (x: Partial<CoverProposal>) => ({ tracks: 10, embed: 10, without: 0, propia: null, ...x }) as CoverProposal
  it('todos, solo a los que no tienen, o solo la carpeta', () => {
    expect(temasQueCambian(p({}), 'todos')).toBe(10)
    expect(temasQueCambian(p({ without: 3, propia: { width: 600, height: 600, trackId: 1 } }), 'propia')).toBe(3)
    expect(temasQueCambian(p({ without: 3, propia: { width: 600, height: 600, trackId: 1 } }), 'faltantes')).toBe(3)
    expect(temasQueCambian(p({ without: 3, propia: { width: 600, height: 600, trackId: 1 } }), 'todos')).toBe(10)
    expect(temasQueCambian(p({ embed: 0 }), 'todos')).toBe(0)
  })
})
