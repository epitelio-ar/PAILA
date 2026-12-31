// «Queda así»: los primeros temas de la playlist que NAPIA le va a pedir a PAILA, en su orden y con los que faltan marcados (Termino.tsx).
import { TapaDeDisco } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { TemaQuedo } from '@paila/shared/napia-quedo'
import { n } from './textos'

const T = textos({
  titulo: { es: 'Queda así', en: 'How it looks' },
  falta: { es: 'falta', en: 'missing' },
  escuchar: { es: 'para que lo escuches', en: 'for you to listen to' },
  mas: { es: (x: string) => `y ${x} más`, en: (x: string) => `and ${x} more` },
})
const MUESTRA = 4

export default function QuedaAsi({ temas, tapaDe }: { temas: TemaQuedo[]; tapaDe: (t: TemaQuedo) => string | null }) {
  return (
    <div className="queda-asi">
      <header><h2 className="titulo">{T.titulo}</h2>{temas.length > MUESTRA && <span className="muted small">{T.mas(n(temas.length - MUESTRA))}</span>}</header>
      <ol>
        {temas.slice(0, MUESTRA).map((t, i) => {
          const esta = t.estado === 'llego' || t.estado === 'tenias'
          return (
            <li key={i}><span className="muted">{i + 1}</span>
              {esta ? <><TapaDeDisco src={tapaDe(t)} nombre={t.artist || t.title} lado={30} /><span className="ellipsis"><b>{t.title}</b> <span className="muted">{t.artist}</span></span></>
                : <span className="queda-falta ellipsis">{t.title} · {t.estado === 'escuchar' ? T.escuchar : T.falta}</span>}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
