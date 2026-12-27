// Ordenar y la barra de arriba, con «Borrar definitivo» tildado: no dicen «Se puede deshacer» al lado de «no vuelven más» (visto con
// la 1.1.12 en pantalla), ni que no se deshace nada: lo borrado no vuelve y lo demás sí (D229). Sin tildar, dicen lo de siempre. Se arma el HTML sin ventana (apps/paila/ui/src/Ordenar.tsx, ChangesBar.tsx).
import fs from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { ponerIdioma } from '@paila/shared/idioma'
import { SeDeshace } from '../apps/paila/ui/src/Ordenar'
import { T } from '../apps/paila/ui/src/Ordenar.textos'
import { T as TB } from '../apps/paila/ui/src/ChangesBar.textos'
import { comoQuedo } from '../apps/paila/ui/src/aplicarOpciones'
import { Resultado, type ComoDeshacer } from '../apps/paila/ui/src/Confirmar'
import { T as TM } from '../apps/paila/electron/main.textos'
import type { ApplyResult, PendingChange } from '@paila/shared/types'

afterEach(() => ponerIdioma('es'))
const dice = (borra: boolean) => renderToStaticMarkup(<SeDeshace borra={borra} />)
const src = (f: string) => fs.readFileSync(`apps/paila/ui/src/${f}`, 'utf8')

describe('qué se puede deshacer al aplicar', () => {
  const ES = 'Lo que borres definitivo no vuelve. Lo demás (tags, nombres, carpetas) se puede deshacer desde el Historial'
  const EN = "What you delete for good doesn't come back. The rest (tags, names, folders) can be undone from History"
  it('sin tildar, como siempre; con «Borrar definitivo», que eso no vuelve y lo demás se deshace', () => {
    const html = (x: string) => x.replaceAll("'", '&#x27;')
    expect(dice(false)).toContain('Nada se toca hasta que apretás Aplicar. Se puede deshacer.')
    expect(dice(true)).toContain(`Nada se toca hasta que apretás Aplicar. ${ES}`)
    ponerIdioma('en')
    expect(dice(false)).toContain('It can be undone.')
    expect(dice(true)).toContain(`Nothing is touched until you press Apply. ${html(EN)}`)
  })
  // así lo hace el Historial (D229, tests/deshacer-borrado.test.ts); si eso cambia, cambian las cuatro
  it('la frase, su globito, el del botón y la confirmación dicen lo mismo, y miran si la casilla está tildada y hay algo para borrar', () => {
    const pregunta = () => src('Confirmar.tsx').split('\n').find((l) => l.startsWith('  borrado:'))
    expect(pregunta()).toContain(ES); expect(pregunta()).toContain(EN)
    // el globito y la confirmación, además, dicen dónde se ve cuántos no vuelven
    for (const t of [pregunta(), T.deshacerBorraTip, TB.aplicarBorraTip]) expect(t).toContain('cuántos archivos no vuelven')
    for (const [idioma, frase] of [['es', ES], ['en', EN]] as const) {
      ponerIdioma(idioma)
      for (const t of [T.nadaSeTocaBorra, T.deshacerBorraTip, TB.aplicarBorraTip]) expect(t).toContain(frase)
    }
    expect(src('Ordenar.tsx')).toContain('<SeDeshace borra={borrar && aPapelera > 0} />')
    expect(src('AplicarAntes.tsx')).toContain('si = borrar && k > 0')
    expect(src('AplicarAntes.tsx')).toContain('title={si ? B.aplicarBorraTip : B.aplicarTip}')
  })
  it('ningún texto de la app promete que no se deshace nada, ni que se deshace todo sin decir lo borrado', () => {
    for (const f of ['Confirmar.tsx', 'Ordenar.textos.ts', 'ChangesBar.textos.ts', 'Aplicar.textos.ts', 'History.textos.ts', 'HistoryVolver.tsx', 'historialCadena.tsx']) {
      expect(src(f), f).not.toMatch(/no se puede deshacer nada|nothing in this Apply can be undone/)
    }
    expect(T.ayuda).toContain('menos lo que borres definitivo')
    expect(T.borrarDefTip).toMatch(/esos archivos no vuelven\. Lo demás de este Aplicar se puede deshacer/)
  })
  it('después de aplicar: si se borró algo, «lo demás se puede deshacer», y solo si hubo algo más', () => {
    const r = (deleted?: number) => ({ batchId: 1, applied: 2, failed: [], ...(deleted == null ? {} : { borrado: { deleted, bytes: 1 } }) }) as ApplyResult
    const p = (...campos: string[]) => campos.map((field, i) => ({ field, fileId: i + 1 })) as PendingChange[]
    expect(comoQuedo(r(), p('papelera', 'genre'))).toBe('historial')
    expect(comoQuedo(r(0), p('papelera'))).toBe('historial')
    expect(comoQuedo(r(1), p('papelera', 'genre'))).toBe('resto')
    expect(comoQuedo(r(3), p('papelera', 'limpieza', 'comprimido'))).toBeUndefined()
    // lo único que no iba a la papelera falló: no se promete nada
    expect(comoQuedo({ ...r(1), failed: [{ fileId: 2, rel: 'x', error: 'x' }] }, p('papelera', 'genre'))).toBeUndefined()
    const hecho = (deshacer?: ComoDeshacer) => renderToStaticMarkup(<Resultado r={{ hechos: 'Se borró para siempre 1 archivo.', fallados: [{ error: 'x' }], deshacer }} onCerrar={() => {}} />)
    expect(hecho('resto')).toContain('Lo demás se puede deshacer desde el Historial.')
    expect(hecho()).not.toContain('deshacer')
  })
  it('lo que va a la papelera con Aplicar se restaura, salvo lo borrado definitivo, en los dos idiomas', () => {
    const frases: [string, RegExp, RegExp][] = [
      ['Duplicates.textos.ts', /deshacer desde la Papelera, menos lo que borres definitivo/, /undo it from Trash, except what you delete for good/],
      ['OrdenarGrupos.textos.ts', /se puede restaurar, salvo que lo borres definitivo/, /can be restored, unless you delete it for good/],
      ['Duplicates.textos.ts', /hasta que la vacíes, salvo que elijas borrar definitivo/, /until you empty it, unless you choose to delete for good/],
      ['Duplicates.textos.ts', /se pueden restaurar, salvo que las borres definitivo/, /can be restored, unless you delete them for good/],
      ['Space.tsx', /hasta que la vacíes, salvo que elijas borrar definitivo/, /until you empty it, unless you choose to delete for good/],
      ['ChangesBar.textos.ts', /desde el Historial, salvo que los borres definitivo/, /undone from History, unless you delete them for good/],
      ['Comprimidos.textos.ts', /desde el Historial, salvo que lo borres definitivo/, /restored from History, unless you delete it for good/],
      ['Recorrido.tsx', /salvo que elijas borrarlo definitivo/, /unless you choose to delete it for good/],
    ]
    for (const [f, es, en] of frases) { expect(src(f), f).toMatch(es); expect(src(f), f).toMatch(en) }
  })
  it('los dos avisos al cerrar PAILA con algo en curso (electron/cerrar.ts) dicen la misma salvedad', () => {
    for (const aviso of ['siCerras', 'siSigue'] as const) {
      ponerIdioma('es')
      expect(TM[aviso], aviso).toMatch(/lo que ya hizo queda anotado y se puede deshacer desde el Historial, menos lo que se haya borrado para siempre\.$/i)
      ponerIdioma('en')
      expect(TM[aviso], aviso).toMatch(/what it already did is recorded and can be undone from the History, except what was deleted for good\.$/i)
    }
  })
})
