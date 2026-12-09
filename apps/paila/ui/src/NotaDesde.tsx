// Desde qué nota un tema cuenta como mala (el autor, 09/12; de fábrica D y F) y qué es cada nota, de A+ a F, con ejemplos de
// archivos. El ajuste es uno solo para toda la app (core/nota-desde.ts): lo usan «Mejorar calidad», el Inicio, Sonido de un vistazo
// y la exportación. Las explicaciones están en @paila/shared/frases-calidad (las mismas que puede usar NAPIA).
import { NOTAS_DESDE, notasMalas, type NotaDesde } from '@paila/shared/nota-mala'
import { nombreNota, notaCorta, queEsLaNota, queMideLaNota } from '@paila/shared/frases-calidad'
import type { Grade } from '@paila/shared/types'
import { Info, Nota } from '@paila/diseno'
import { lista, textos } from '@paila/shared/idioma'

const T = textos({
  desde: { es: 'Cuenta como mala desde', en: 'Counts as poor from' },
  B: { es: 'B o peor', en: 'B or worse' },
  C: { es: 'C o peor', en: 'C or worse' },
  D: { es: 'D o peor (de fábrica)', en: 'D or worse (default)' },
  F: { es: 'Solo F', en: 'Only F' },
  tip: {
    es: (malas: string, notas: string) => `Desde qué nota un tema entra a esta lista. También es lo que el Inicio, Sonido de un vistazo y lo que exportás cuentan como "suena mal". De fábrica, D y F. Ahora entran ${malas}:\n\n${notas}\n\nQué archivo suele ser cada nota, de A+ a F: en «Qué es cada nota».`,
    en: (malas: string, notas: string) => `From which grade a track goes on this list. It's also what Home, Sound at a glance and what you export count as "sounds bad". By default, D and F. Now ${malas} go in:\n\n${notas}\n\nWhat kind of file each grade usually is, from A+ to F: in "What each grade means".`,
  },
  queEs: { es: 'Qué es cada nota', en: 'What each grade means' },
  entra: { es: 'entra a la lista', en: 'goes on the list' },
  queEsTip: { es: 'Qué tipo de archivo suele ser cada nota, de A+ a F, y cómo lo nota PAILA', en: 'What kind of file each grade usually is, from A+ to F, and how PAILA tells' },
})
const NOTAS: Grade[] = ['A+', 'A', 'B', 'C', 'D', 'F']

/** El ajuste: "Cuenta como mala desde [D o peor]" con su ⓘ (qué cuenta y una frase por cada nota que entra). */
export function NotaDesdeAjuste({ valor, onCambio }: { valor: NotaDesde; onCambio: (d: NotaDesde) => void }) {
  return (
    <span className="nota-desde">
      <label className="small">{T.desde}{' '}
        <select value={valor} onChange={(e) => onCambio(e.target.value as NotaDesde)}>
          {NOTAS_DESDE.map((d) => <option key={d} value={d}>{T[d]}</option>)}
        </select>
      </label>
      <Info tip={T.tip(lista(notasMalas(valor)), notasMalas(valor).map((g) => `${g}: ${notaCorta(g)}`).join('\n'))} />
    </span>
  )
}

/** Qué es cada nota, plegado: qué mide la nota y, por nota, qué archivo suele ser (FLAC real, MP3 de 320, de 128, falso…). */
export function EscalaNotas({ malas }: { malas?: NotaDesde }) {
  return (
    <details className="escala-notas">
      <summary title={T.queEsTip}>{T.queEs}</summary>
      <p className="muted small">{queMideLaNota()}</p>
      <dl>
        {NOTAS.map((g) => (
          <div key={g} className={malas && notasMalas(malas).includes(g) ? 'mala' : undefined}>
            <dt><Nota grade={g} /> <b>{nombreNota(g)}</b>{malas && notasMalas(malas).includes(g) && <span className="muted small"> · {T.entra}</span>}</dt>
            <dd className="small">{queEsLaNota(g)}</dd>
          </div>
        ))}
      </dl>
    </details>
  )
}
