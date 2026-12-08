// Armar el nombre de un archivo con piezas (el autor, 05/12: "hacelo más didáctico, no con %%"), como las plantillas propias de
// Mp3tag o Picard pero sin escribir códigos: las piezas en orden, sumar, sacar y mover, qué va entre una y otra, y cómo queda al
// instante. Lo usan Ordenar (el editor de carpetas), Organizar carpetas y Editar varios (tags ↔ nombre de archivo).
import { Boton, Icon } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { ejemploNombre, PIEZAS, SEPS, type Muestra, type Nombre, type Pieza, type Sep } from './nombrePiezas'

const T = textos({
  piezas: { es: 'Las piezas del nombre, en orden', en: 'The pieces of the name, in order' },
  sumar: { es: 'Sumar:', en: 'Add:' },
  entre: { es: 'Entre pieza y pieza', en: 'Between pieces' },
  asi: { es: 'Así queda:', en: 'It looks like:' },
  leer: { es: 'Sirve para nombres como:', en: 'Works for names like:' },
  izq: { es: 'Más adelante', en: 'Earlier' },
  der: { es: 'Más atrás', en: 'Later' },
  sacar: { es: 'Sacar', en: 'Remove' },
  vacio: { es: 'Sumá al menos una pieza.', en: 'Add at least one piece.' },
  tituloFijo: { es: 'El título no se saca: sin él, todos los temas de un disco se llamarían igual.', en: "The title can't be removed: without it, all the tracks of an album would have the same name." },
  n: { es: 'Número', en: 'Number' },
  artista: { es: 'Artista', en: 'Artist' },
  titulo: { es: 'Título', en: 'Title' },
  album: { es: 'Disco', en: 'Album' },
  anio: { es: 'Año', en: 'Year' },
  genero: { es: 'Género', en: 'Genre' },
  guion: { es: 'Guion', en: 'Dash' },
  espacio: { es: 'Espacio', en: 'Space' },
  bajo: { es: 'Guion bajo', en: 'Underscore' },
})
const VISTA: Record<Sep, string> = { guion: '  -  ', espacio: '␣', bajo: '_' } // idioma-ok: cómo se ve el separador

/**
 * Al renombrar, el título es obligatorio (sin él chocan los temas de un disco). `ext`: la extensión del ejemplo. `muestra`:
 * los datos de un tema tuyo para el ejemplo. `leer`: las piezas se leen de un nombre que ya existe (Nombre de archivo → Tags):
 * el título no es obligatorio y el ejemplo dice "sirve para nombres como".
 */
export function PiezasNombre({ valor, onChange, leer = false, ext = '.mp3', muestra }: { valor: Nombre; onChange: (x: Nombre) => void; leer?: boolean; ext?: string; muestra?: Muestra }) {
  const conTitulo = !leer
  const { piezas, sep } = valor
  const poner = (p: Pieza[]) => onChange({ ...valor, piezas: p })
  const mover = (i: number, d: -1 | 1) => { const p = [...piezas]; [p[i], p[i + d]] = [p[i + d], p[i]]; poner(p) }
  const libres = PIEZAS.filter((p) => !piezas.includes(p))
  return (
    <div className="piezas">
      <span className="small muted">{T.piezas}</span>
      <div className="piezas-fila">
        {piezas.length ? piezas.map((p, i) => (
          <span key={p} className="pieza">
            <button className="link" disabled={i === 0} onClick={() => mover(i, -1)} aria-label={T.izq} title={T.izq}><Icon name="chevron" size={12} className="pieza-izq" /></button>
            <b>{T[p]}</b>
            <button className="link" disabled={i === piezas.length - 1} onClick={() => mover(i, 1)} aria-label={T.der} title={T.der}><Icon name="chevron" size={12} /></button>
            {conTitulo && p === 'titulo'
              ? <span className="pieza-fija" title={T.tituloFijo}>·</span>
              : <button className="link" onClick={() => poner(piezas.filter((x) => x !== p))} aria-label={T.sacar} title={T.sacar}><Icon name="close" size={12} /></button>}
          </span>
        )) : <span className="muted small">{T.vacio}</span>}
      </div>
      {libres.length > 0 && <div className="row small"><span className="muted">{T.sumar}</span>{libres.map((p) => <Boton key={p} size="sm" variant="ghost" onClick={() => poner([...piezas, p])}>+ {T[p]}</Boton>)}</div>}
      {piezas.length > 1 && (
        <div className="row small"><span className="muted">{T.entre}</span>
          {(Object.keys(SEPS) as Sep[]).map((s) => <Boton key={s} size="sm" variant="ghost" selected={sep === s} onClick={() => onChange({ ...valor, sep: s })}>{T[s]} <code>{VISTA[s]}</code></Boton>)}
        </div>
      )}
      {piezas.length > 0 && <p className="small">{leer ? T.leer : T.asi} <b className="pieza-ejemplo">{ejemploNombre(valor, muestra)}{ext}</b></p>}
    </div>
  )
}
