// NAPIA, «Qué se llevan de tu carpeta», dentro de Compartir (D215, el autor 20/12/2026: ver todo lo que comparte, el historial y
// qué temas bajan más los demás). Tres pestañas: el historial completo bajada por bajada y agrupado por día (lo más nuevo arriba),
// los más bajados (desde cuándo hay registro, para que el número no engañe) y la lista entera de lo que se comparte, carpeta por
// carpeta, con las mismas reglas que sockseek y diciendo si ahora no se comparte o si Soulseek ve otra cosa. Un buscador para las
// tres, que no traba: el texto se prepara una vez y la búsqueda va diferida. Las listas dibujan solo lo que se ve
// (ListaLarga.tsx); los renglones salen de compartidosFilas.ts y los datos de apps/napia/electron/compartidos.ts. Nunca dice quién (E38).
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Cargando, Info, Pestanas, tamano, useCabina } from '@paila/diseno'
import type { HistorialCompartido, ListaCompartida } from '@paila/shared/napia-compartidos'
import { fecha, fechaHora, num } from '@paila/shared/idioma'
import { ListaLarga } from './ListaLarga'
import { T } from './Compartidos.textos'
import { cercania, filasHistorial, filasLista, filasRanking, formatoDe, hastaMedianoche, indiceLista, indiceTemas, titulosDe } from './compartidosFilas'
import { n } from './textos'

type Vista = 'historial' | 'mas' | 'lista'

const largo = (f: number) => fecha(f, { day: 'numeric', month: 'long', year: 'numeric' })
const hora = (f: number) => fechaHora(f, { hour: '2-digit', minute: '2-digit' })
const mayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function nombreDia(dia: number, ahora: number) {
  const c = cercania(dia, ahora)
  if (c) return c === 'hoy' ? T.hoy : T.ayer
  const mismoAnio = new Date(dia).getFullYear() === new Date(ahora).getFullYear()
  return mayuscula(fecha(dia, { weekday: 'long', day: 'numeric', month: 'long', ...(mismoAnio ? {} : { year: 'numeric' }) }))
}
const Nota = ({ children }: { children: ReactNode }) => <p className="small muted cmp-nota">{children}</p>

/** El título de un tema y sus carpetas (apagadas), en un renglón. */
const Tema = ({ titulo, donde }: { titulo: string; donde: string }) => (
  <span className="ellipsis cmp-tema" title={donde ? `${titulo} · ${donde}` : titulo}>{titulo}{donde && <span className="muted"> · {donde}</span>}</span>
)

/** Lo que se avisa arriba del historial y del ranking: renglones rotos y fechas más adelante que el reloj. */
const Avisos = ({ h }: { h: HistorialCompartido }) => <>
  {h.rotos > 0 && <Nota>{T.rotos(h.rotos)}</Nota>}
  {h.futuras > 0 && <Nota>{T.futuras(h.futuras)}</Nota>}
</>

export function VistaHistorial({ h, busca, alto, ahora = Date.now(), indice }: { h: HistorialCompartido; busca: string; alto: number; ahora?: number; indice?: string[] }) {
  const filas = useMemo(() => filasHistorial(h, busca, indice), [h, busca, indice])
  return <>
    <Nota>{T.resumen(h.total.temas, h.temas.length, largo(h.desde!), tamano(h.total.bytes))}</Nota>
    <Avisos h={h} />
    {!filas.length ? <Nota>{T.nada}</Nota> : <ListaLarga key={busca} cuantas={filas.length} alto={alto} etiqueta={T.historial} fila={(k) => {
      const f = filas[k]
      if ('dia' in f) return <div className="cmp-fila cmp-cabeza"><b>{nombreDia(f.dia, ahora)}</b><span className="muted">{T.enElDia(f.temas, tamano(f.bytes))}</span></div>
      const t = h.temas[h.cual[f.i]]
      return <div className="cmp-fila"><span className="muted num cmp-hora">{hora(h.fecha[f.i])}</span><Tema {...t} />
        {f.n > 1 && <b className="num" title={T.seguidasTip(f.n)}>{T.seguidas(f.n)}</b>}<span className="muted num">{tamano(f.bytes)}</span></div>
    }} />}
  </>
}

export function VistaMas({ h, busca, alto, indice }: { h: HistorialCompartido; busca: string; alto: number; indice?: string[] }) {
  const filas = useMemo(() => filasRanking(h, busca, indice), [h, busca, indice])
  return <>
    <Nota>{T.desde(largo(h.desde!))}</Nota>
    <Avisos h={h} />
    {!filas.length ? <Nota>{T.nada}</Nota> : <ListaLarga key={busca} cuantas={filas.length} alto={alto} etiqueta={T.mas} fila={(k) => {
      const j = filas[k]
      return <div className="cmp-fila"><span className="muted num cmp-puesto">{n(j + 1)}</span><Tema {...h.temas[h.ranking.cual[j]]} />
        <b className="num">{T.veces(h.ranking.veces[j])}</b><span className="muted num">{T.ultima(fecha(h.ranking.ultima[j]))}</span></div>
    }} />}
  </>
}

export function VistaLista({ l, busca, alto }: { l: ListaCompartida | null; busca: string; alto: number }) {
  const buscando = !!busca.trim()
  const indice = useMemo(() => (l && buscando ? indiceLista(l) : null), [l, buscando])
  const titulos = useMemo(() => (l ? titulosDe(l) : null), [l])
  const filas = useMemo(() => (l ? filasLista(l, busca, indice) : []), [l, busca, indice])
  if (!l || !titulos) return <Cargando>{T.leyendo}</Cargando>
  if (!l.carpeta) return <Nota>{T.sinCarpeta}</Nota>
  if (!l.existe) return <Nota>{T.noEsta}</Nota>
  const cuando = (x: { cuando: number | null }) => (x.cuando ? hora(x.cuando) : '—')
  const pendiente = l.pendiente && <Nota>{T.pendiente(l.pendiente === 'al-terminar')}</Nota>
  // si no se comparte nada, eso, sin una lista que parezca compartida; pero lo que dice sockseek manda: si él dice que sí, eso (y al revés, abajo)
  if (l.nada) return <>{pendiente}<Nota>{l.prendido && l.soulseek?.temas ? T.nadaPeroSoulseek(l.soulseek.temas, cuando(l.soulseek))
    : l.nada === 'no-sabe' ? T.noSabe : l.nada === 'sin-base' ? T.sinBase : T.noSePuede}</Nota></>
  if (!l.total) return <>{pendiente}<Nota>{l.prendido && l.soulseek?.temas ? T.nadaPeroSoulseek(l.soulseek.temas, cuando(l.soulseek)) : T.vacia}</Nota></>
  const raiz = l.carpeta.split(/[\\/]/).filter(Boolean).pop() ?? l.carpeta
  const distinto = l.prendido && !l.pendiente && l.soulseek && l.soulseek.temas !== l.total ? l.soulseek : null
  return <>
    <Nota>{T.cuantos(l.total, l.carpetas.length)} <Info tip={T.cuantosTip} /> {T.leida(hora(l.leida))}</Nota>
    {!l.prendido && <Nota>{T.apagado}</Nota>}
    {pendiente}
    {distinto && <Nota>{distinto.temas ? T.distinto(distinto.temas, cuando(distinto)) : T.soulseekNada(cuando(distinto))}</Nota>}
    {l.viejo && <Nota>{T.viejo}</Nota>}
    {l.ocultosSinMirar && <Nota>{T.sinMirarOcultos}</Nota>}
    {l.sinLeer > 0 && <Nota>{T.sinLeer(l.sinLeer)}</Nota>}
    {l.tope != null && <Nota>{T.tope(num(l.tope))}</Nota>}
    {!filas.length ? <Nota>{T.nada}</Nota> : <ListaLarga key={busca} cuantas={filas.length} alto={alto} etiqueta={T.lista} fila={(k) => {
      const f = filas[k], c = l.carpetas[f.c]
      if ('n' in f) return <div className="cmp-fila cmp-cabeza"><b className="ellipsis cmp-tema" title={c.donde || raiz}>{c.donde || raiz}</b><span className="muted">{T.enLaCarpeta(c.archivos.length)}</span></div>
      const a = c.archivos[f.a]
      return <div className="cmp-fila cmp-archivo"><span className="ellipsis cmp-tema" title={a}>{titulos(f.c)[f.a]}</span><span className="muted small">{formatoDe(a)}</span></div>
    }} />}
  </>
}

/** `carpeta`: la que se comparte ahora (null: ninguna; el historial se ve igual si hay). `clave`: cambia al apretar Actualizar. */
export function Compartidos({ carpeta, clave = 0 }: { carpeta: string | null; clave?: number }) {
  const [vista, setVista] = useState<Vista>('historial')
  const [h, setH] = useState<HistorialCompartido | null>(null)
  const [l, setL] = useState<ListaCompartida | null>(null)
  const [escrito, setEscrito] = useState('')
  const busca = useDeferredValue(escrito)
  const [ahora, setAhora] = useState(() => Date.now())
  const [cabina] = useCabina()
  useEffect(() => { void window.napia.historialCompartido().then(setH).catch(() => {}) }, [clave])
  // la lista recién cuando se mira (la primera vez puede tardar en leer la carpeta); Actualizar la vuelve a leer
  const leidaCon = useRef(0)
  useEffect(() => {
    if (vista !== 'lista') return
    const deNuevo = clave !== leidaCon.current
    leidaCon.current = clave
    void window.napia.listaCompartida(deNuevo).then(setL).catch(() => {})
  }, [vista, carpeta, clave])
  // a la medianoche «Hoy» pasa a ser «Ayer»
  useEffect(() => { const t = setTimeout(() => setAhora(Date.now()), hastaMedianoche(ahora) + 1000); return () => clearTimeout(t) }, [ahora])
  const indice = useMemo(() => (h ? indiceTemas(h.temas) : undefined), [h])
  if (!h || (!carpeta && !h.total.temas)) return null
  const alto = cabina ? 38 : 28
  const sinDatos = vista === 'lista' ? !l?.total || !!l.nada : !h.total.temas
  return (
    <div className="compartidos">
      <div className="campo-label napia-sub">{T.titulo}<Info tip={T.tituloTip} /></div>
      <div className="row hist-filtros">
        <Pestanas label={T.vistas} value={vista} onChange={setVista} items={[
          { key: 'historial', label: T.historial, count: h.total.temas ? n(h.total.temas) : undefined },
          { key: 'mas', label: T.mas },
          { key: 'lista', label: T.lista, count: l?.total && !l.nada ? n(l.total) : undefined },
        ]} />
        {!sinDatos && <input type="search" className="hist-buscar push-right" placeholder={T.buscar} aria-label={T.buscar} value={escrito} onChange={(x) => setEscrito(x.target.value)} />}
      </div>
      {vista === 'lista' ? <VistaLista l={l} busca={busca} alto={alto} />
        : !h.total.temas ? <Nota>{h.futuras ? T.futuras(h.futuras) : h.hay && h.rotos ? T.todosRotos(h.rotos) : T.vacio}</Nota>
          : vista === 'historial' ? <VistaHistorial h={h} busca={busca} alto={alto} ahora={ahora} indice={indice} /> : <VistaMas h={h} busca={busca} alto={alto} indice={indice} />}
    </div>
  )
}
