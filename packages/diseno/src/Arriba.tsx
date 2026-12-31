// La barra de arriba, igual en PAILA y en NAPIA: el logo con el nombre (lleva al inicio) y las solapas, con su número al lado. Cada app
// arma la suya con estas dos piezas (apps/paila/ui/src/Arriba.tsx, apps/napia/ui/src/Arriba.tsx) y le suma lo propio a la derecha.
// Los estilos, en marco.css.
import { Icon, type IconName } from './Icono'

export function Marca({ logo, nombre, titulo, onClick }: { logo: string; nombre: string; titulo: string; onClick: () => void }) {
  return <button type="button" className="brand" title={titulo} onClick={onClick}><img src={logo} alt="" /><span className="brand-name">{nombre}</span></button>
}

export interface SolapaArriba<K extends string = string> {
  id: K
  label: string
  /** Qué hay ahí, al pasar el mouse. */
  tip?: string
  icon?: IconName
  /** El número de la pastilla, ya escrito («3 de 12»). Vacío: sin pastilla. */
  cuenta?: string | null
  /** Un punto verde, con lo que quiere decir («Compartiendo»). */
  punto?: string | null
}

export function Solapas<K extends string>({ etiqueta, solapas, aca, onIr }: { etiqueta: string; solapas: SolapaArriba<K>[]; /** La de ahora (null: ninguna). */ aca: K | null; onIr: (id: K) => void }) {
  return (
    <nav className="solapas" aria-label={etiqueta}>
      {solapas.map((s) => (
        <button key={s.id} type="button" data-solapa={s.id} className={`solapa${aca === s.id ? ' on' : ''}`} aria-current={aca === s.id ? 'page' : undefined} title={s.tip} onClick={() => onIr(s.id)}>
          {s.icon && <Icon name={s.icon} size={17} />}{s.label}
          {s.cuenta && <span key={s.cuenta} className={/\D/.test(s.cuenta) ? 'solapa-n' : 'solapa-n num'}>{s.cuenta}</span>}
          {s.punto && <span className="solapa-punto" role="img" title={s.punto} aria-label={s.punto} />}
        </button>
      ))}
    </nav>
  )
}
