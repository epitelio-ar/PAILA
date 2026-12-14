// «¿Dónde quedó cada tema?» (en Sonido): para cada lista de NAPIA, también las que quedaron sin terminar, dónde quedó cada tema que
// llegó, agrupado por lo que pasó (core/rastro-bajadas.ts). Los botones son los de siempre: recuperar tu versión de la papelera y deshacer
// un reemplazo; nada nuevo que borre. Arriba, los temas de «Faltan» que figuraban «llegó» y ya no estaban: volvieron a faltar.
import { useCallback, useEffect, useRef, useState } from 'react'
import { pedidoNuevo } from './pedidoNuevo'
import { GRUPOS_RASTRO, type DetalleRastro, type FaltaQueVuelve, type GrupoRastro, type ListaRastro, type RastroTema, type ResultadoRastro } from '@paila/shared/types'
import { fechaHora, num } from '@paila/shared/idioma'
import { Aviso, Boton, Info, Pildora, Cargando } from '@paila/diseno'
import { ConfirmarBoton } from './Confirmar'
import { TemaFicha } from './ficha'
import { toast } from './toast'
import { GRUPO, T } from './RastroBajadas.textos'

const TODAS = 'todas'
const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const nombre = (t: RastroTema) => (t.artist && t.title ? `${t.artist} — ${t.title}` : t.path.split(/[\\/]/).pop() ?? t.path)
const dia = (iso: string) => fechaHora(iso, { day: 'numeric', month: 'numeric' })
const cuando = (iso: string) => fechaHora(iso, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Las versiones tuyas que se recuperan de la papelera sin tocar lo que llegó (las de Duplicados). */
const recuperables = (ts: RastroTema[]) =>
  ts.flatMap((t) => t.tuyas.filter((v) => v.recuperable && v.batchId != null && v.via === 'duplicados').map((v) => ({ batchId: v.batchId!, fileId: v.fileId })))

/** `pedido`: lo que pidió NAPIA («Ver dónde quedó lo bajado»): esa lista, abierta y a la vista. */
export default function RastroBajadas({ pedido }: { pedido?: { id: string; at: number } | null }) {
  const [listas, setListas] = useState<ListaRastro[] | null>(null)
  const [volvieron, setVolvieron] = useState<FaltaQueVuelve[]>([])
  const [id, setId] = useState<string>('')
  const [d, setD] = useState<DetalleRastro | null>(null)
  const [abierta, setAbierta] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    void window.paila.rastroListas().then((ls) => {
      const orden = [...ls].sort((a, b) => b.inicio.localeCompare(a.inicio))
      setListas(orden)
      setId((x) => x || (orden[0]?.id ?? ''))
    }).catch((e) => toast(clean(e), 'error'))
  }, [])
  useEffect(() => {
    if (!pedido || !pedidoNuevo('rastro', pedido.at)) return
    setId(pedido.id); setAbierta(true)
    requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }))
  }, [pedido])

  const cargar = useCallback(async () => {
    if (!id) return
    setD(null)
    try {
      setD(await window.paila.rastroDetalle(id))
      setVolvieron(await window.paila.rastroVolvieron())
    } catch (e) { toast(clean(e), 'error') }
  }, [id])
  useEffect(() => { if (abierta) void cargar() }, [abierta, cargar])

  const hacer = async (f: () => Promise<ResultadoRastro>) => {
    setOcupado(true)
    try {
      const r = await f()
      toast(T.hecho(r.hechos) + (r.fallas.length ? T.fallas(r.fallas.length) : ''), r.fallas.length ? 'error' : 'ok')
      await cargar()
    } catch (e) { toast(clean(e), 'error') } finally { setOcupado(false) }
  }
  const recuperar = (items: { batchId: number; fileId: number }[]) => hacer(() => window.paila.rastroRecuperar(items))
  const deshacer = (ids: number[]) => hacer(() => window.paila.rastroDeshacer(ids))

  const lista = listas?.find((l) => l.id === id)
  return (
    <details ref={ref} className="son-parte son-rastro" open={abierta} onToggle={(e) => setAbierta((e.target as HTMLDetailsElement).open)}>
      <summary><h3>{T.titulo}<Info tip={T.tip} /></h3></summary>
      {volvieron.length > 0 && <Aviso tone="info">{T.volvieron(volvieron.length)} <Info tip={T.volvieronTip} /></Aviso>}
      {listas && !listas.length && <p className="muted">{T.sinListas}</p>}
      {!!listas?.length && (
        <div className="row son-rastro-elegir">
          <label className="small muted" htmlFor="rastro-lista">{T.elegir}</label>
          <select id="rastro-lista" value={id} onChange={(e) => setId(e.target.value)}>
            {listas.map((l) => (
              <option key={l.id} value={l.id}>
                {l.sinTerminar ? T.opcionSin(l.lista, cuando(l.inicio), l.llegaron, l.sinTerminar) : T.opcion(l.lista, cuando(l.inicio), l.llegaron)}
              </option>
            ))}
            <option value={TODAS}>{T.todas}</option>
          </select>
        </div>
      )}
      {lista && lista.como !== 'terminada' && lista.sinTerminar > 0 && (
        <p className="small">
          <Pildora tone="atencion" title={T.sinTerminarTip}>{T.sinTerminar(lista.sinTerminar)}</Pildora>{' '}
          <span className="muted">{lista.como === 'cortada' ? T.cortada : T.frenada}{lista.problema ? ` · ${lista.problema}` : ''}</span>
          <Info tip={T.sinTerminarTip} />
        </p>
      )}
      {abierta && id && !d && <Cargando>{T.cargando}</Cargando>}
      {d && <Resumen d={d} ocupado={ocupado} onRecuperar={recuperar} onDeshacer={deshacer} />}
    </details>
  )
}

function Resumen({ d, ocupado, onRecuperar, onDeshacer }: {
  d: DetalleRastro; ocupado: boolean; onRecuperar: (x: { batchId: number; fileId: number }[]) => void; onDeshacer: (ids: number[]) => void
}) {
  const { resumen } = d
  const porGrupo = new Map<GrupoRastro, RastroTema[]>()
  for (const t of d.temas) porGrupo.set(t.grupo, [...(porGrupo.get(t.grupo) ?? []), t])
  return (
    <>
      <p className="small">{T.llegaron(resumen.total)}</p>
      {resumen.tuyas.total > 0 && <p className="small">{T.tuyasResumen(resumen.tuyas.total, resumen.tuyas.recuperables, resumen.tuyas.vaciadas)}</p>}
      {GRUPOS_RASTRO.filter((g) => resumen.grupos[g] > 0).map((g) => {
        const ts = porGrupo.get(g) ?? []
        const rec = recuperables(ts)
        return (
          <details key={g} className={`son-rastro-grupo son-rg-${g}`}>
            <summary><b>{num(resumen.grupos[g])}</b> · {GRUPO[g].titulo}<Info tip={GRUPO[g].tip} /></summary>
            {rec.length > 1 && (
              <ConfirmarBoton size="sm" variant="ghost" pregunta={T.recuperarTodasPreg(rec.length)} deshacer="atras" si={T.siRecuperar} disabled={ocupado} onSi={() => onRecuperar(rec)}>
                {T.recuperarTodas(rec.length)}
              </ConfirmarBoton>
            )}
            <ul className="son-rastro-temas">
              {ts.map((t) => <Tema key={t.path} t={t} ocupado={ocupado} onRecuperar={onRecuperar} onDeshacer={onDeshacer} />)}
            </ul>
          </details>
        )
      })}
    </>
  )
}

function Tema({ t, ocupado, onRecuperar, onDeshacer }: {
  t: RastroTema; ocupado: boolean; onRecuperar: (x: { batchId: number; fileId: number }[]) => void; onDeshacer: (ids: number[]) => void
}) {
  const p = t.enPapelera
  return (
    <li>
      <b className="ellipsis"><TemaFicha id={t.hoy?.fileId} title={t.path}>{nombre(t)}</TemaFicha></b>
      {t.hoy && <span className="small muted ellipsis" title={t.hoy.rel}>{T.hoyEn(t.hoy.rel)}</span>}
      {!t.hoy && t.afuera && <span className="small muted ellipsis" title={t.afuera}>{t.grupo === 'noEsta' ? T.estaba(t.afuera) : T.donde(t.afuera)}</span>}
      {t.mejorado && <span className="small muted ellipsis">{t.mejorado.rel === t.hoy?.rel ? T.mejoradoAca : T.mejorado(t.mejorado.rel)}</span>}
      {t.tuyas.map((v) => (
        <span key={`${v.via}-${v.fileId}`} className="small son-rastro-tuya">
          <span className="ellipsis" title={v.rel}>{T.tuya(v.rel)}</span>
          <span className="muted">· {T.fue(dia(v.at))} · {v.vaciada ? T.vaciada : v.recuperable ? T.sePuede : T.deshecho}</span>
          {v.recuperable && v.via === 'duplicados' && v.batchId != null && (
            <Boton size="sm" variant="ghost" disabled={ocupado} title={T.recuperarTip} onClick={() => onRecuperar([{ batchId: v.batchId!, fileId: v.fileId }])}>{T.recuperar}</Boton>
          )}
          {v.recuperable && v.via === 'reemplazo' && v.replacementId != null && (
            <Boton size="sm" variant="ghost" disabled={ocupado} title={T.deshacerTip} onClick={() => onDeshacer([v.replacementId!])}>{T.deshacer}</Boton>
          )}
        </span>
      ))}
      {p && (
        <span className="small son-rastro-tuya">
          {p.seQuedo && <TemaFicha id={p.seQuedo.fileId} className="ellipsis" title={p.seQuedo.rel}>{T.seQuedo(p.seQuedo.rel)}</TemaFicha>}
          <span className="muted">· {p.vaciada ? T.vaciada : T.sePuede}</span>
          {!p.vaciada && (
            <Boton size="sm" variant="ghost" disabled={ocupado} title={T.recuperarBajadoTip} onClick={() => onRecuperar([{ batchId: p.batchId, fileId: p.fileId }])}>{T.recuperarBajado}</Boton>
          )}
        </span>
      )}
    </li>
  )
}
