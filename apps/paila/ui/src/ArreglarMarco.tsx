// El marco de las puertas de Arreglar, igual en las cinco: «‹ Arreglar» lo pone App.tsx; acá, el título, un renglón, el botón arriba a la
// derecha y, al pie, «No me interesa» (deja de contar y se puede volver) y las pantallas con todo el detalle, que siguen existiendo.
import type { ReactNode } from 'react'
import type { ParteArreglar } from '@paila/shared/arreglar-partes'
import { decirNoMeInteresa } from '@paila/shared/arreglar-propone'
import { T } from './Arreglar.textos'
import { decir, dicho, useDicho } from './arreglarDicho'
import { DETALLE } from './marco'
import { itemDe, type PageKey } from './nav'

const TITULO: Record<ParteArreglar, () => string> = { llego: () => T.eLlego, repetidos: () => T.eRepetidos, nombres: () => T.eNombres, carpetas: () => T.eCarpetas, mal: () => T.eMal }
const DICE: Record<ParteArreglar, () => string> = { llego: () => T.sLlego, repetidos: () => T.sRepetidos, nombres: () => T.sNombres, carpetas: () => T.sLlego, mal: () => T.sMal }

export function MarcoPuerta({ parte, boton, dice, onGo, children }: { parte: ParteArreglar; boton?: ReactNode; /** Otro renglón debajo del título; vacío, ninguno. */ dice?: string; onGo: (p: PageKey) => void; children: ReactNode }) {
  const no = useDicho().noMeInteresa.includes(parte), decirSi = (si: boolean) => decir(decirNoMeInteresa(dicho(), parte, si))
  return (
    <div className="page arr-adentro" data-parte={parte}>
      <div className="arr-cab"><div><h2 className="titulo">{TITULO[parte]()}</h2>{dice !== '' && <p className="muted">{dice ?? DICE[parte]()}</p>}</div>{boton}</div>
      {no && <p className="arr-esperan">{T.noCuenta} <button type="button" className="link" onClick={() => decirSi(false)}>{T.volverAContar}</button></p>}
      {children}
      <div className="arr-fin small">
        <span><span className="muted">{T.detalle}</span> {DETALLE[parte].map((p) => { const it = itemDe(p); return <button key={p} type="button" className="link" data-ir={p} title={it.help} onClick={() => onGo(p)}>{it.label}</button> })}</span>
        {!no && <button type="button" className="link" title={T.noInteresaTip} onClick={() => decirSi(true)}>{T.noInteresa}</button>}
      </div>
    </div>
  )
}
