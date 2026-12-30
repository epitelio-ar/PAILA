// La propuesta de Arreglar: una sola cosa, con una muestra de cómo está hoy y cómo quedaría. El botón abre la lista: acá no se aplica
// nada. Cuál es la decide shared/arreglar-propone.ts; los ejemplos son los primeros de esa misma lista, con preferencia por los que
// tienen tapa.
import { useEffect, useState, type ReactNode } from 'react'
import type { FilaParte, ParteArreglar } from '@paila/shared/arreglar-partes'
import { notasMalas } from '@paila/shared/nota-mala'
import type { RevisionOrdenar } from '@paila/shared/types'
import { Boton, Nota } from '@paila/diseno'
import { T } from './Arreglar.textos'
import { porCarpeta, variados } from './arreglarGrupos'
import { n } from './format'
import { useNotaDesde } from './hooks/useEstado'
import { campo } from './OrdenarGrupos'
import { Tapa } from './Tapas'
import { thumb } from './thumbs'

const base = (rel: string) => rel.split('/').pop() ?? rel
const tema = (rel: string) => base(rel).replace(/\.[^.]+$/, '')
const carpeta = (rel: string) => rel.split('/').at(-2) ?? T.enLaRaiz

/** De `xs`, `k` para mostrar: primero los que tienen tapa (se miran unos pocos; mientras tanto, los primeros). */
function useConTapa<X extends { tapa: number }>(xs: X[], k: number): X[] {
  const cuales = xs.slice(0, 8), clave = cuales.map((x) => x.tapa).join()
  const [con, setCon] = useState<ReadonlySet<number>>(new Set())
  useEffect(() => {
    let vivo = true
    void Promise.all(cuales.map((x) => thumb(x.tapa).then((s) => (s ? x.tapa : null)))).then((ids) => { if (vivo) setCon(new Set(ids.filter((i): i is number => i != null))) })
    return () => { vivo = false }
  }, [clave]) // eslint-disable-line react-hooks/exhaustive-deps
  return [...cuales.filter((x) => con.has(x.tapa)), ...cuales.filter((x) => !con.has(x.tapa))].slice(0, k)
}

function Muestra({ tituloHoy, hoy, titulo = T.quedan, quedan }: { tituloHoy: string; hoy: ReactNode; titulo?: string; quedan: ReactNode }) {
  return (
    <div className="arr-muestra">
      <div className="arr-hoy"><div className="rotulo">{tituloHoy}</div>{hoy}</div>
      <span className="arr-flecha" aria-hidden="true">→</span>
      <div className="arr-quedan"><div className="rotulo">{titulo}</div>{quedan}</div>
    </div>
  )
}
const Queda = ({ tapa, titulo, sub }: { tapa: number; titulo: string; sub: string }) => (
  <div className="arr-queda"><Tapa id={tapa} name={titulo} className="arr-tapa" disco /><div><b>{titulo}</b><span className="muted">{sub}</span></div></div>
)

/** Lo que se mueve: el archivo como está hoy y la carpeta donde queda. */
function MuestraMover({ filas, raiz, enRecibidos }: { filas: FilaParte[]; raiz: string; enRecibidos: boolean }) {
  const grupos = useConTapa(porCarpeta(filas, raiz), 3)
  return <Muestra tituloHoy={enRecibidos ? T.hoyRecibidos : T.hoy}
    hoy={<>{grupos.map((g) => <div key={g.clave} className="arr-linea" title={g.filas[0].rel}>{enRecibidos ? base(g.filas[0].rel) : g.filas[0].rel}</div>)}{filas.length > grupos.length && <div className="muted">…</div>}</>}
    quedan={grupos.map((g) => <Queda key={g.clave} tapa={g.tapa} titulo={g.artista || T.enLaRaiz} sub={g.disco ? `${g.disco} · ${n(g.filas.length)}` : `› ${tema(g.filas[0].despues ?? g.filas[0].rel)}${g.filas.length > 1 ? ` · ${T.yMas(g.filas.length - 1)}` : ''}`} />)} />
}
/** Lo que cambia adentro del archivo, tres temas distintos: el dato de hoy y, de cada tema, el que quedaría. */
function MuestraDatos({ filas }: { filas: FilaParte[] }) {
  const tres = useConTapa(variados(filas).map((f) => ({ f, tapa: f.fileId })), 3)
  return <Muestra tituloHoy={T.hoy} hoy={tres.map(({ f }) => <div key={f.clave} className="arr-linea"><span className="muted">{campo(f.campo)}:</span> {f.antes || T.vacio}</div>)}
    quedan={tres.map(({ f }) => <Queda key={f.clave} tapa={f.fileId} titulo={`${campo(f.campo)}: ${f.despues || T.vacio}`} sub={`${carpeta(f.rel)} › ${tema(f.rel)}`} />)} />
}
/** `hereda`: la que queda puede tomar el lugar y el nombre de la que se va; se muestra como queda de verdad. */
function MuestraRepetidos({ filas, hereda }: { filas: FilaParte[]; hereda: FilaParte[] }) {
  const va = new Map(hereda.filter((f) => f.campo === 'mover' && f.on && !f.error).map((f) => [f.rel, f.despues]))
  const tres = useConTapa(filas.map((f) => ({ f, tapa: f.fileId })), 2)
  return <Muestra tituloHoy={T.hoy} hoy={tres.flatMap(({ f }) => [f.antes, f.rel].filter((x): x is string => !!x).map((r) => <div key={`${f.clave}${r}`} className="arr-linea" title={r}>{base(r)}</div>))}
    quedan={tres.map(({ f }) => <Queda key={f.clave} tapa={f.fileId} titulo={base(va.get(f.antes ?? '') ?? f.antes ?? f.rel)} sub={va.has(f.antes ?? '') ? carpeta(va.get(f.antes!)!) : ''} />)} />
}
function MuestraMal() {
  const malas = notasMalas(useNotaDesde())
  return <Muestra tituloHoy={T.malHoy} hoy={<div className="arr-notas">{malas.map((g) => <Nota key={g} grade={g} big />)}</div>} titulo={T.malPodrian} quedan={<div className="arr-notas"><Nota grade="A" big /></div>} />
}

const TITULO: Record<ParteArreglar, () => (k: number) => string> = { llego: () => T.llegoT, repetidos: () => T.repetidosT, nombres: () => T.nombresT, carpetas: () => T.carpetasT, mal: () => T.malT }
const PREGUNTA: Record<ParteArreglar, () => string> = { llego: () => T.llegoP, repetidos: () => T.repetidosP, nombres: () => T.nombresP, carpetas: () => T.carpetasP, mal: () => T.malP }
const BOTON: Record<ParteArreglar, () => string> = { llego: () => T.llegoB, repetidos: () => T.repetidosB, nombres: () => T.nombresB, carpetas: () => T.carpetasB, mal: () => T.malB }

/** `cuantos`: lo que se puede hacer hoy, el número del botón de adentro. `aparte`: lo que además espera, o vacío. `filas`: lo que aplicaría. `sinForma`: todavía no eligió cómo van sus carpetas. */
export function Propuesta({ parte, cuantos, aparte, filas, hereda, rev, sinForma, onVer, onAhoraNo }: { parte: ParteArreglar; cuantos: number; aparte: string; filas: FilaParte[]; hereda: FilaParte[]; rev: RevisionOrdenar; sinForma: boolean; onVer: () => void; onAhoraNo: () => void }) {
  const porDisco = /%artista%/.test(rev.regla.rule) && /%(album|álbum)%/.test(rev.regla.rule)
  const pregunta = sinForma ? T.sinFormaP : parte === 'llego' && !porDisco ? T.llegoPOtra : PREGUNTA[parte]()
  return (
    <section className="arr-propuesta">
      <div className="arr-dice">
        <h2 className="titulo">{TITULO[parte]()(cuantos)}</h2>
        <p>{pregunta}{aparte && <span className="muted small arr-ademas">{T.otros(aparte)}</span>}</p>
        <div className="arr-botones"><Boton size="lg" onClick={onVer}>{sinForma ? T.sinFormaB : BOTON[parte]()}</Boton><button type="button" className="link arr-no" title={T.ahoraNoTip} onClick={onAhoraNo}>{T.ahoraNo}</button></div>
      </div>
      {parte === 'mal' ? <MuestraMal /> : !filas.length ? null
        : parte === 'nombres' ? <MuestraDatos filas={filas} /> : parte === 'repetidos' ? <MuestraRepetidos filas={filas} hereda={hereda} />
          : <MuestraMover key={parte} filas={filas} raiz={rev.regla.dest} enRecibidos={parte === 'llego'} />}
    </section>
  )
}
/** Lo mismo, cuando no hay nada para proponer (o todavía se está mirando). */
export const PropuestaVacia = ({ titulo, dice }: { titulo: string; dice: string }) => <section className="arr-propuesta vacia" role="status"><div className="arr-dice"><h2 className="titulo">{titulo}</h2>{dice && <p>{dice}</p>}</div></section>
