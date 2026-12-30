// «Ver cuáles» del renglón «Análisis» de «Cómo está tu colección»: los temas que faltan escuchar (PAILA los escucha sola) y, aparte, los que no se
// pudieron escuchar, cada uno con el motivo en su propio renglón (al lado del nombre se cortaba en una notebook: «· se qu…»).
// La cuenta la hace core/estado-escuchar.ts; qué dice el renglón, Estado.lista.ts. Test: tests/estado-escuchar-motivo.test.tsx.
import { num, textos } from '@paila/shared/idioma'
import type { FilaEstado, SinEscuchar } from '@paila/shared/types'
import { TemaFicha } from './ficha'

const T = textos({
  faltan: { es: 'Faltan escuchar: PAILA los escucha sola, no hay que hacer nada.', en: 'Still to listen to: PAILA does it by itself, nothing to do.' },
  noSePudo: { es: 'No se pudieron escuchar. Debajo de cada uno, por qué.', en: "Couldn't be listened to. Under each one, why." },
  hayMas: { es: (k: number) => `y ${num(k)} más`, en: (k: number) => `and ${num(k)} more` },
})

/** `motivo`: el detalle es el porqué y se tiene que leer entero: va debajo del nombre, en un renglón que dobla. */
function Lista({ titulo, filas, n, motivo }: { titulo: string; filas: FilaEstado[]; n: number; motivo?: boolean }) {
  if (!n) return null
  return (
    <>
      <p className="muted small estado-nota">{titulo}</p>
      <ul>
        {filas.map((f) => (
          <li key={f.ids.join()} className={motivo ? 'estado-con-motivo' : undefined}>
            <span className="estado-cual" title={motivo ? undefined : f.detalle}><TemaFicha id={f.ids[0]}>{f.texto}</TemaFicha>{!motivo && f.detalle && <span className="muted small"> · {f.detalle}</span>}</span>
            {motivo && f.detalle && <span className="muted small estado-motivo">{f.detalle}</span>}
          </li>
        ))}
      </ul>
      {n > filas.length && <p className="muted small">{T.hayMas(n - filas.length)}</p>}
    </>
  )
}

export default function CualesEscuchar({ s }: { s: SinEscuchar }) {
  return (
    <div className="estado-cuales" data-cuales="escuchar">
      <Lista titulo={T.faltan} filas={s.filasFaltan} n={s.faltan} />
      <Lista titulo={T.noSePudo} filas={s.filasNoSePudo} n={s.noSePudo} motivo />
    </div>
  )
}
