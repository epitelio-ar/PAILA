// Adentro de una puerta de Arreglar: volver, qué es, un renglón, la lista por carpeta con su tapa y un botón que dice cuántos aplica.
// Lo que se ve tildado es exactamente lo que el botón manda, con la huella de cada renglón y nada de las otras partes (`parte: true`,
// core/aplicar.ts): lo tildado en ellas sigue ahí. Los repetidos tienen sus cartas (ArreglarRepetidos.tsx); lo demás que hay que contestar usa las de Ordenar. Lo que suena mal
// no cambia archivos y tiene la suya (ArreglarMal.tsx), con el mismo marco (ArreglarMarco.tsx).
import { useMemo, useRef, useState } from 'react'
import type { ParteConCambios } from '@paila/shared/arreglar-partes'
import { estaEnRecibidos, loQueAplica } from '@paila/shared/arreglar-partes'
import type { ApplyOptions, ApplyResult, CartaRevision, EleccionRevision, OrganizeOptions, Visto } from '@paila/shared/types'
import { Aviso, Boton, Cargando } from '@paila/diseno'
import { T } from './Arreglar.textos'
import { AvisoListas, DiscosEsperan, NoToman, PorTomar } from './ArreglarAvisos'
import { T as TA } from './ArreglarAvisos.textos'
import { deDiscoConRepetidos, discosDe } from './arreglarEspera'
import { esperanCopia, porCarpeta } from './arreglarGrupos'
import { sinSuCopia, tomasDe } from './arreglarHereda'
import { Contestar, Esperan, GruposPuerta, Letras } from './ArreglarLista'
import { MarcoPuerta } from './ArreglarMarco'
import Repetidos, { type CartaPar } from './ArreglarRepetidos'
import { T as TR } from './ArreglarRepetidos.textos'
import { vistosDe } from './aplicarOpciones'
import { AvisoRekordbox } from './AvisoRekordbox'
import { armarArreglar, carpetasArreglar, decidirArreglar, internetArreglar, tildarArreglar, useArreglar } from './hooks/useArreglar'
import { useTemas } from './hooks/useTemas'
import { PUERTA } from './marco'
import type { PageKey } from './nav'
import { trasAplicarOrdenar } from './ordenarAplicar'
import { EditorCarpetas, PreguntaCarpetas } from './OrdenarCarpetas'
import { ParaDecidir } from './OrdenarDecidir'
import { BarraInternet, PreguntaInternet } from './OrdenarInternet'
import { toast } from './toast'

// las copias que la persona descartó acá, al elegir con cuál de dos quedarse: siguen en su lugar hasta que se apliquen en Temas repetidos
const descartadas = new Map<number, ParteConCambios>()
export function anotarDescartada(parte: ParteConCambios, c: CartaRevision | undefined, e: EleccionRevision) {
  const sale = c?.tipo === 'choque' && typeof e === 'object' && 'quedaId' in e ? (e.quedaId === c.fileId ? c.conId : c.fileId) : null
  if (sale != null) descartadas.set(sale, parte)
}
const BOTON: Record<ParteConCambios, () => (k: number) => string> = { llego: () => T.bLlego, repetidos: () => T.bRepetidos, nombres: () => T.bNombres, carpetas: () => T.bCarpetas }
const VACIO: Record<ParteConCambios, () => string> = { llego: () => T.vacioLlego, repetidos: () => T.vacioRepetidos, nombres: () => T.vacioNombres, carpetas: () => T.vacioCarpetas }

export default function ArreglarPuerta({ parte, onApply, onStaged, onGo, onPlay }: {
  parte: ParteConCambios
  /** El Aplicar de siempre: un solo camino para escribir y mover. */
  onApply: (vistos: Visto[], opts?: ApplyOptions) => Promise<ApplyResult | string>
  onStaged: () => void; onGo: (p: PageKey) => void; onPlay: (id: number) => void
}) {
  const a = useArreglar(parte === 'nombres' ? 'internet' : 'siempre', onStaged), p = a.partes?.[parte], rev = a.lectura?.revision
  const [aplicando, setAplicando] = useState(false), yendo = useRef(false)
  const [fase, setFase] = useState<'lista' | 'carpetas' | 'editor'>('lista')
  const [eligiendo, setEligiendo] = useState(false) // la cuenta de adónde va cada tema lleva unos segundos
  const [msg, setMsg] = useState<{ texto: string; mal: boolean } | null>(null)
  const [decidiendo, setDecidiendo] = useState(false), [vuelta, setVuelta] = useState(0)
  // los tags de los que se muestran por su nombre: las copias repetidas y, en los que recién llegaron, su disco de verdad
  const temas = useTemas(useMemo(() => [...(p?.cartas ?? []).flatMap((c) => (c.tipo === 'par' ? c.items.map((i) => i.id) : [])), ...(p?.filas ?? []).filter((f) => f.campo !== 'mover' && estaEnRecibidos(f.rel)).map((f) => f.fileId)], [p]))
  const manda = useMemo(() => (p ? loQueAplica(p) : []), [p]) // lo que manda el botón: con los repetidos va lo que la que queda toma de la que se va
  const deInternet = useMemo(() => new Set((rev?.grupos.net ?? []).map((f) => f.clave)), [rev])
  const seMueve = parte === 'llego' || parte === 'carpetas'
  const listo = () => onStaged() // la barra de arriba se pone al día con lo que se tildó o contestó
  const tildar = (claves: string[], on: boolean) => { setMsg(null); void tildarArreglar(claves, on).then(listo) }
  const carpetas = (o: OrganizeOptions | null) => { setFase('lista'); setEligiendo(true); void carpetasArreglar(o).then(listo).finally(() => setEligiendo(false)) }

  const aplicar = async () => {
    if (yendo.current || !manda.length) return // doble clic: una sola vez
    yendo.current = true; setAplicando(true); setMsg(null)
    try {
      const r = await onApply(vistosDe(manda), { parte: true }), dice = trasAplicarOrdenar(r)
      if (dice.msg) setMsg({ texto: dice.msg, mal: true })
      else if (r && typeof r !== 'string') setMsg({ texto: T.hecho(r.cuenta?.aplicados ?? r.applied), mal: false })
      for (const c of dice.carteles) toast(c.texto, c.tipo)
      await armarArreglar()
      setVuelta((v) => v + 1)
      onStaged()
    } finally { yendo.current = false; setAplicando(false) }
  }

  const marco = { parte, onGo }
  if (!p || !rev || !temas) return <MarcoPuerta {...marco}>{a.error ? <Aviso tone="error">{T.error} {a.error}</Aviso> : <Cargando>{T.mirando}</Cargando>}</MarcoPuerta>
  if (eligiendo) return <MarcoPuerta {...marco}><Cargando>{T.calculando}</Cargando></MarcoPuerta>
  if (fase === 'editor') return <MarcoPuerta {...marco}><EditorCarpetas regla={rev.regla} onUsar={carpetas} onVolver={() => setFase('carpetas')} /></MarcoPuerta>
  if (seMueve && (fase === 'carpetas' || rev.carpetas === null)) {
    return <MarcoPuerta {...marco}><PreguntaCarpetas regla={rev.regla} hoy={rev.formaHoy} onElegir={carpetas} onEditor={() => setFase('editor')} onVolver={rev.carpetas !== null ? () => setFase('lista') : undefined} /></MarcoPuerta>
  }

  const k = p.aplica.length, grupos = porCarpeta(p.filas.filter((f) => !f.espera), rev.regla.dest, temas)
  const van = new Set(manda.filter((f) => f.campo === 'mover').map((f) => f.fileId)), rekordbox = a.lectura!.enRekordbox.filter((id) => van.has(id)).length
  // lo que está en Recibidos y no tiene adónde ir: no se esconde (los que esperan que decidas ya se dicen arriba: no se cuentan dos veces)
  const discos = discosDe(rev, parte), lugares = parte === 'repetidos' && k > 0 ? van.size : 0
  const dichos = [...p.filas, ...discos.flatMap((d) => d.ids.map((fileId) => ({ fileId, rel: `${d.carpeta}/` }))), ...p.cartas.flatMap((c) => (c.tipo === 'choque' ? [{ fileId: c.fileId, rel: c.rel }, { fileId: c.conId, rel: c.con }] : []))]
  const quedan = parte === 'llego' ? Math.max(0, a.lectura!.enRecibidos - new Set(dichos.filter((f) => estaEnRecibidos(f.rel)).map((f) => f.fileId)).size - (p.decidir - p.cartas.length)) : 0
  const esperan = p.filas.filter((f) => f.espera) // hoy no tienen adónde ir: se ven, y dice por qué
  const porCopia = esperanCopia(esperan, a.partes!.repetidos.filas), aCopia = esperan.filter((f) => porCopia.has(f.clave))
  const aDisco = deDiscoConRepetidos(esperan.filter((f) => !porCopia.has(f.clave)), a.lectura!.esperanRepetidos), aNombre = esperan.filter((f) => !porCopia.has(f.clave) && !aDisco.filas.includes(f))
  // lo elegido acá se aplica en otra puerta: se dice, salvo que el que queda ya lo diga porque espera a su copia
  const elegidas = a.partes!.repetidos.aplica.filter((f) => descartadas.get(f.fileId) === parte && !aCopia.some((x) => x.rel === f.antes)).length
  const decidir = (clave: string, e: EleccionRevision) => {
    setMsg(null)
    anotarDescartada(parte, p.cartas.find((x) => x.clave === clave), e)
    return decidirArreglar(clave, e).then(listo)
  }
  const cartas = parte === 'repetidos' ? <Repetidos cartas={p.cartas.filter((c): c is CartaPar => c.tipo === 'par')} cuantas={p.decidir} temas={temas} onDecidir={decidir} />
    : <ParaDecidir cartas={p.cartas} cuantas={{ par: 0, quien: 0, choque: 0, [parte === 'nombres' ? 'quien' : 'choque']: p.decidir }} onDecidir={decidir} onPlay={onPlay} />
  const nada = !p.filas.length && !p.letras.length && !p.decidir && !p.hereda.length && !discos.length
  return (
    <MarcoPuerta {...marco} dice={nada ? '' : undefined} boton={manda.length > 0 && <div className="arr-boton"><Boton size="lg" loading={aplicando} disabled={a.ocupado} onClick={() => void aplicar()}>{aplicando ? T.aplicando : k > 0 ? BOTON[parte]()(k) : TA.terminar(manda.length)}</Boton>{lugares > 0 && <span className="muted small">{TA.tomanSuLugar(lugares)}</span>}</div>}>
      {msg && <Aviso tone={msg.mal ? 'atencion' : 'ok'}>{msg.texto}</Aviso>}
      {a.error && <Aviso tone="error">{T.error} {a.error}</Aviso>}
      {seMueve && <p className="muted small arr-forma">{rev.carpetas === 'regla' ? T.carpetasCon : T.noTocar} <button type="button" className="link" onClick={() => setFase('carpetas')}>{rev.carpetas === 'regla' ? T.cambiarForma : T.elegirForma}</button></p>}
      {parte === 'nombres' && (rev.internet.elegido === null ? <PreguntaInternet onElegir={(si) => void internetArreglar(si).then(listo)} />
        : <BarraInternet elegido={rev.internet.elegido} buscando={rev.internet.buscando} onPrender={() => void internetArreglar(true).then(listo)} />)}
      <AvisoRekordbox n={rekordbox} que="lugar" />
      <AvisoListas filas={manda} vuelta={vuelta} />
      {parte !== 'repetidos' && p.decidir > 0 && <Contestar n={p.decidir} abierto={decidiendo} onAbrir={setDecidiendo}>{cartas}</Contestar>}
      {seMueve && <DiscosEsperan discos={discos} rev={rev} parte={parte} onGo={onGo} onAca={p.decidir > 0 ? () => setDecidiendo(true) : undefined} />}
      {elegidas > 0 && <p className="arr-esperan" role="status">{T.elegiste(elegidas)} <button type="button" className="link" data-ir={PUERTA.repetidos} onClick={() => onGo(PUERTA.repetidos)}>{T.irARepetidos}</button></p>}
      {aCopia.length > 0 && <Esperan filas={aCopia} dice={T.esperanCopia(aCopia.length)} tip={T.esperanCopiaTip} ir={T.irARepetidos} onTildar={tildar} onIr={() => onGo(PUERTA.repetidos)} />}
      {aDisco.filas.length > 0 && <Esperan filas={aDisco.filas} dice={T.esperanDisco(aDisco.filas.length, aDisco.discos, aDisco.copias)} tip={T.esperanDiscoTip} ir={T.irARepetidos} onTildar={tildar} onIr={() => onGo(PUERTA.repetidos)} />}
      {aNombre.length > 0 && <Esperan filas={aNombre} dice={T.esperan(aNombre.length)} tip={T.esperanTip} ir={T.irANombres} onTildar={tildar} onIr={() => onGo(PUERTA.nombres)} />}
      {parte === 'repetidos' && grupos.length > 0 && <h3 className="rotulo">{TR.listas}</h3>}
      {grupos.length > 0 && <GruposPuerta grupos={grupos} deDatos={parte === 'nombres'} deInternet={deInternet} toman={parte === 'repetidos' ? tomasDe(p.filas, p.hereda) : undefined} onTildar={tildar} />}
      {parte === 'repetidos' && <PorTomar filas={sinSuCopia(p.filas, p.hereda)} onTildar={tildar} />}
      {parte === 'repetidos' && <NoToman cuales={rev.noHeredan} />}
      {parte === 'repetidos' && p.decidir > 0 && cartas}
      {p.letras.length > 0 && <Letras filas={p.letras} onTildar={tildar} />}
      {nada && !(seMueve && rev.carpetas === 'no-tocar') && <p className="arr-nada">{a.ocupado ? T.mirando : VACIO[parte]()}</p>}
      {quedan > 0 && <p className="muted small arr-quedan-ahi">{T.quedanEnRecibidos(quedan)}</p>}
    </MarcoPuerta>
  )
}
