// El marco de la primera pantalla (D239): a la izquierda la promesa, a la derecha lo que hay que hacer. Lo usan todos sus pasos (Wizard.tsx).
import type { ReactNode } from 'react'
import { Rico } from '@paila/diseno'
import figurita from './assets/figurita.png'
import { T } from './Wizard.textos'

export default function Marco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div className="primera">
      <aside className="primera-promesa">
        <img src={figurita} alt="PAILA" />
        <p className="titulo"><Rico texto={T.eslogan} partes={{ b: <span className="acento">{T.eslogan2}</span> }} /></p>
        <p className="primera-frase">{T.promesa}</p>
      </aside>
      <main className="primera-tarea"><div className="primera-hoja">
        <h1 className="titulo">{titulo}</h1>
        {children}
      </div></main>
    </div>
  )
}
