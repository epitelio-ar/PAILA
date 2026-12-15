// Lo que trae una versión de PAILA (una entrada de docs/NOVEDADES.md, ya leída con @paila/shared/novedades): el título, los
// renglones sueltos y la lista. La muestran (también NAPIA) Configuración → Actualizaciones (la instalada) y el aviso de versión nueva (la nueva).
import { negritas, type Novedad } from '@paila/shared/novedades'

const Texto = ({ t }: { t: string }) => <>{negritas(t).map((p, i) => (p.negrita ? <b key={i}>{p.texto}</b> : p.texto))}</>

export function CuerpoNovedad({ n }: { n: Novedad }) {
  const sueltos = n.renglones.filter((r) => !r.nivel), puntos = n.renglones.filter((r) => r.nivel)
  return (<>
    {n.titulo && <p className="novedades-titulo"><b>{n.titulo}</b> <span className="muted small">{n.fecha}</span></p>}
    {sueltos.map((r, i) => <p key={i}><Texto t={r.texto} /></p>)}
    {puntos.length > 0 && <ul>{puntos.map((r, i) => <li key={i} className={r.nivel === 2 ? 'sub' : undefined}><Texto t={r.texto} /></li>)}</ul>}
  </>)
}
