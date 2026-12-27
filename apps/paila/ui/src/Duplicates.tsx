// Pantalla Duplicados: idénticos, mismo audio en otra calidad (por la huella acústica), «Para mirar» (lo que PAILA no da por el mismo
// o no saca sola porque es parte de un disco: sin tildar, core/identidad) y versiones.
// Cada grupo es una tabla de una fila por copia y se escucha A/B. Lo que sobra se suma a lo que vas a aplicar y va a la papelera de PAILA
// al apretar Aplicar (se restaura); las versiones nunca. Lo encontrado queda en la base: salís y volvés, y sigue ahí (MASTERPLAN-5, etapa 2).
import { Icon } from './icons'
import QueVaAPasar from './QueVaAPasar'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Dicho, DupGroup, DupItem, DupLevel, GrupoAlDia, PendingChange, RepetidosAlDia, RootInfo } from '@paila/shared/types'
import { DondeBuscar } from './DondeBuscar'
import { bytes, duration, n } from './format'
import { GRADE_HELP } from './problems'
import { JobPanel, useJob } from './jobs'
import { ABPlayer } from './ABPlayer'
import { useDirecciones } from './audioCambio'
import { toast } from './toast'
import { Nota, Aviso, Boton, Info, Cabecera, Pildora, Pestanas } from '@paila/diseno'
import { useAlCambiarCambios } from './hooks/useChanges'
import { cuando } from './ChangesBar'
import { TemaFicha } from './ficha'
import { TODAS, alElegir, alTildar, claveGrupo, eleccionDe, enLaLista, planDeDuplicados } from './duplicadosElegir'

import { T } from './Duplicates.textos'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const base = (rel: string) => rel.split('/').pop() ?? rel
const dir = (rel: string) => rel.split('/').slice(0, -1).join('/') || T.carpetaPrincipal
const LETTERS = 'ABCDEFGH' // idioma-ok
const PAGE = 40

const TABS: { key: DupLevel | 'todo'; label: string; help: string }[] = [
  { key: 'todo', label: T.tabTodos, help: T.helpTodos },
  { key: 'exact', label: T.tabExact, help: T.helpExact },
  { key: 'quality', label: T.tabQuality, help: T.helpQuality },
  { key: 'probable', label: T.tabProbable, help: T.helpProbable },
  { key: 'version', label: T.tabVersion, help: T.helpVersion },
]

/** Pantalla Duplicados: busca (o muestra lo último encontrado), propone cuál conservar y suma el resto a lo que vas a aplicar. */
export function Duplicates({ total = 0, pending, onStaged, roots = [] }: { total?: number; pending: PendingChange[]; onStaged: () => void; roots?: RootInfo[] }) {
  const job = useJob('dups'), [raiz, setRaiz] = useState<number | null>(null)
  const [groups, setGroups] = useState<GrupoAlDia[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [ultima, setUltima] = useState<Omit<RepetidosAlDia, 'grupos'> | null>(null)
  const [inRb, setInRb] = useState(0), [tab, setTab] = useState<DupLevel | 'todo'>('todo')
  const [shown, setShown] = useState(PAGE)
  const [listening, setListening] = useState<number | null>(null)
  const [faltan, setFaltan] = useState(0)
  // los grupos marcados "No son repetidos": salen de la pantalla al toque, sin esperar a la base (antes clavaba la ventana un segundo)
  const [ocultos, setOcultos] = useState<Set<string>>(new Set())
  const lista = useRef<HTMLDivElement>(null), vista = useRef<string | null>(null) // de cuándo es lo que se ve

  useEffect(() => { window.paila.analysisInsights().then((x) => setFaltan(x.prints ?? 0)).catch(() => {}) }, [])

  // lo último encontrado sale de la base, al día (lo que ya se fue a la papelera no está): no hace falta buscar de nuevo
  const deCuando = (u: RepetidosAlDia | null) => (u ? `${u.at}|${u.esperan?.grupos ?? 0}` : null)
  const ver = (u: RepetidosAlDia | null) => { vista.current = deCuando(u); setGroups(u?.grupos ?? null); setUltima(u) }
  const cargar = async () => ver(await window.paila.repetidosUltimo())
  useEffect(() => { void cargar() }, [])
  // PAILA buscó de nuevo sola (terminó de analizar), o se fue o volvió un disco: la columna ya decía 4 y acá seguían los 2 de antes (27/12)
  useEffect(() => window.paila.onEstado(() => { void window.paila.repetidosUltimo().then((u) => { if (u && deCuando(u) !== vista.current) ver(u) }).catch(() => {}) }), [])
  useAlCambiarCambios(() => { void cargar() }) // después de aplicar, lo que se fue a la papelera sale solo
  const search = async () => {
    setBusy(true); setMsg(null); setListening(null)
    try { await window.paila.findDuplicates(raiz ?? undefined); setShown(PAGE); setInRb(0); await cargar() } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }

  // lo que va a la papelera según lo elegido, y cuánto cambia respecto de lo que la barra de arriba ya va a aplicar: lo que Ordenar
  // propuso sola no es «ya está en lo que vas a aplicar», falta sumarlo (duplicadosElegir.ts; revisión de E200)
  // lo elegido vive en la base, por archivo (core/repetidos-dicho.ts): salir de la pantalla, o que llegue otra copia, no lo pierde
  const { keep, skip, sobran } = useMemo(() => eleccionDe(groups ?? []), [groups])
  const decir = async (cosas: [number, Dicho | null][]) => {
    // lo que decía otra cosa sale de la lista de Aplicar (también lo que iba por una que ahora se va): la barra de arriba lo relee
    try { ver(await window.paila.repetidosDecir(cosas)); if (enLista.size) onStaged() } catch (e) { setMsg(clean(e)) }
  }
  const despues = async (g: DupGroup, si: boolean) => {
    const ids = g.items.map((it) => it.id)
    try { ver(await window.paila.repetidosDespues(ids, si)); if (enLista.size) onStaged() } catch (e) { setMsg(clean(e)) }
  }
  const { enLista, elegidas } = useMemo(() => enLaLista(pending), [pending])
  const plan = useMemo(() => planDeDuplicados(groups ?? [], { ocultos }, pending), [groups, pending, ocultos])

  useEffect(() => { if (plan.ids.length) window.paila.inRekordbox(plan.ids).then((x) => setInRb(x.length)); else setInRb(0) }, [plan.ids])

  // sumar no toca ningún archivo: reemplaza en la lista lo de estos grupos por lo elegido ahora
  const sumar = async () => {
    setBusy(true)
    try {
      await window.paila.sumarRepetidos(plan.items, (groups ?? []).flatMap((g) => g.items.map((i) => i.id)))
      onStaged(); if (plan.items.length) toast(T.sumados(plan.faltan.n), 'ok')
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const dejar = async (g: DupGroup) => {
    const ids = g.items.map((i) => i.id), clave = claveGrupo(g)
    setOcultos((o) => new Set(o).add(clave))
    try {
      await window.paila.dejarComoEsta('repetidos', ids)
      // lo que estaba para aplicar sale solo de la lista, y esas copias pueden estar en otro grupo
      if (enLista.size) onStaged()
      await cargar()
    } catch (e) { setOcultos((o) => { const t = new Set(o); t.delete(clave); return t }); setMsg(clean(e)) }
  }

  const vivos = (groups ?? []).filter((g) => !ocultos.has(claveGrupo(g)))
  const count = (k: DupLevel | 'todo') => vivos.filter((g) => k === 'todo' || g.level === k).length
  const visible = (groups ?? []).map((g, i) => ({ g, i })).filter(({ g }) => (tab === 'todo' || g.level === tab) && !ocultos.has(claveGrupo(g)))
  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<>{T.d1}<b>{T.d2}</b>
        <Info tip={T.huella} />{T.d3}<b>{T.d4}</b>{T.d5}<b>{T.d6}</b>{T.d7}</>} />
      {faltan > 0 && <Aviso>{T.faltanHuellas(faltan)}</Aviso>}
      {!groups && !busy && <QueVaAPasar total={total} />}
      <div className="row">
        <Boton variant={groups ? 'ghost' : undefined} disabled={busy} onClick={search}>{busy ? T.buscando : groups ? T.buscarDeNuevo : T.buscar}</Boton>
        <DondeBuscar roots={roots} value={raiz} onChange={setRaiz} disabled={busy} />
        {ultima && groups && <span className="muted small">{T.ultima(cuando(ultima.at))}</span>}
        {groups && <span className="muted">{vivos.length === 0 ? T.ninguno : T.resumen(count('exact') + count('quality'), count('probable'), count('version'), plan.ids.length, bytes(plan.size), plan.contadas)}</span>}
      </div>
      {msg && <Aviso>{msg}</Aviso>}
      {ultima?.esperan && <Aviso>{T.esperanDisco(ultima.esperan.grupos, ultima.esperan.falta.join('. '))}</Aviso>}
      {ultima && ultima.cambiaron > 0 && <p className="muted small">{T.cambiaron(ultima.cambiaron)}</p>}
      {job && <JobPanel job={job} unit={T.archivos} onResumen={groups && vivos.length ? () => lista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) : undefined} onDismiss={() => window.paila.dismissJob('dups')}>{job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('dups')}>{T.cancelar}</Boton>}{job.running && <span className="muted small">{T.primeroTamanos}</span>}</JobPanel>}

      {groups && vivos.length > 0 && (
        <>
          {/* «Suenan igual» solo con listas de antes: ahora eso va en «Para mirar» (D247) */}
          <Pestanas items={TABS.filter((t) => t.key !== 'quality' || count('quality') > 0).map((t) => ({ key: t.key, label: t.label, title: t.help, count: n(count(t.key)) }))} value={tab} onChange={(k) => { setTab(k); setShown(PAGE); setListening(null) }} />
          <div className="actionbar">
            {/* con todo ya en la lista, el botón no ofrece lo que ya pasó */}
            {plan.cambia === 0 ? (plan.ids.length > 0 && <span className="small">{T.yaSumados(plan.ids.length)}</span>)
              : <Boton disabled={busy} onClick={sumar}>{plan.ids.length ? T.sumar(plan.faltan.n, bytes(plan.faltan.size)) : T.sacarDeLista}</Boton>}
            <span className="muted small">{T.deshacerNota}</span>
            {inRb > 0 && <span className="warn-inline"><Icon name="alert" size={13} className="ic-inline" />{T.enRekordbox(inRb)}</span>}
          </div>
          {tab !== 'todo' && <p className="muted small">{TABS.find((t) => t.key === tab)!.help}</p>}
          <div className="box-list" ref={lista}>
            {visible.slice(0, shown).map(({ g, i }) => (
              <GroupCard key={i} g={g} skipped={skip.has(i)} elegido={g.items.some((it) => elegidas.has(it.id))} keep={keep.get(i) ?? null} onDejar={() => dejar(g)}
                sobran={sobran.get(claveGrupo(g))!} onSobra={(id, on) => void decir(alTildar(g, keep.get(i) ?? null, sobran.get(claveGrupo(g))!, id, on))}
                onKeep={(id) => void decir(alElegir(g, id))} onSkip={(on) => void despues(g, on)}
                listening={listening === i} onListen={(on) => setListening(on ? i : null)} />
            ))}
            {visible.length > shown && <Boton variant="ghost" onClick={() => setShown((x) => x + PAGE)}>{T.masGrupos(Math.min(PAGE, visible.length - shown), visible.length - shown)}</Boton>}
          </div>
        </>
      )}
    </div>
  )
}

/**
 * Un grupo: una fila por copia (archivo y carpeta · nota · formato · duración · tamaño · playlists) y a la derecha
 * "Escuchar" (A/B, en el mismo segundo) y "Me quedo con esta". La que propone PAILA va marcada como recomendada.
 */
function GroupCard({ g, skipped, elegido: yaElegido, keep, sobran, onKeep, onSobra, onSkip, onDejar, listening, onListen }: {
  /** `elegido`: alguna copia del grupo está en lo que la barra de arriba va a aplicar (si no, lo que hay en la lista lo propuso Ordenar sola). */
  g: GrupoAlDia; skipped: boolean; elegido: boolean; keep: number | null; sobran: Set<number>; onKeep: (id: number | null) => void; onSobra: (id: number, on: boolean) => void
  onSkip: (on: boolean) => void; onDejar: () => void; listening: boolean; onListen: (on: boolean) => void
}) {
  const isVersion = g.level === 'version', todas = keep === TODAS
  const items = g.items
  const letter = (k: number) => LETTERS[k] ?? String(k + 1)
  const urls = useDirecciones(items.slice(0, LETTERS.length).map((it) => it.id), listening)
  const [elegido, setElegido] = useState<{ lado: number; at: number } | null>(null)
  const escuchar = (k: number) => { onListen(true); setElegido({ lado: k, at: Date.now() }) }
  return (
    <div className={`box dup-grupo ${skipped ? 'skipped' : ''}`}>
      <div className="box-head">
        <b>{g.label}</b>
        <span className="muted small"> {g.why}{g.similarity != null ? T.parecen(Math.round(g.similarity * 100)) : ''}</span>
        {g.why && <Info tip={T.porQueTip} />}
        {g.similarity != null && <Info tip={T.parecenTip} />}
        <span className="push-right" />
        {listening && <Boton variant="ghost" size="sm" onClick={() => onListen(false)}>{T.cerrarEscucha}</Boton>}
        {(g.propuesto != null || g.todas) && !skipped && (yaElegido ? <Pildora tone="ok">{T.paraAplicar}</Pildora> : <span title={T.proponeOrdenarTip}><Pildora tone="neutro">{T.proponeOrdenar}</Pildora></span>)}
        {!isVersion && <label className="small"><input type="checkbox" checked={skipped} disabled={skipped && !g.despues} onChange={(e) => onSkip(e.target.checked)} />{T.noTocarGrupo}</label>}{!isVersion && skipped && !g.despues && <Info tip={T.despuesFijoTip} />}
        {/* lo que no borra va primero y como botón; «Borrar las dos» después y más chico: en un grupo de versiones (que el título dice que
            no son duplicados) el primer botón era borrarlas (pasada de diseño 13/12, P8) */}
        <Boton variant="ghost" size="sm" onClick={onDejar} title={isVersion ? T.dejarVersionesTip : g.decidir ? T.dejarAsiTip : T.dejarTip}>{g.decidir && !isVersion ? T.dejarAsi : isVersion ? T.dejarVersiones(items.length) : T.dejar}</Boton>
        {todas ? <span className="small dup-a-papelera">{T.seBorranTodas} <button className="link small" onClick={() => onKeep(null)} title={T.volverTip}>{T.ninguna2}</button></span>
          : <button className="link small dup-borrar-todas" onClick={() => onKeep(TODAS)} title={T.borrarTodasTip}>{T.borrarTodas(items.length)}</button>}
      </div>
      {g.warning && <div className="warn-inline dup-warning"><Icon name="alert" size={13} className="ic-inline" /> {g.warning} <MissingButtons items={g.items} /></div>}
      {listening && urls && (
        <ABPlayer elegido={elegido} sources={items.slice(0, LETTERS.length).map((it, k) => ({ label: letter(k), url: urls[k], title: it.rel }))}
          hint={isVersion ? T.hintVersiones : T.hintCopias} />
      )}
      <table className="dup-filas">
        <colgroup><col style={{ width: 34 }} /><col /><col style={{ width: 86 }} /><col style={{ width: 132 }} /><col style={{ width: 84 }} /><col style={{ width: 84 }} /><col className="dup-col-pl" style={{ width: 150 }} /><col style={{ width: 268 }} /></colgroup>
        <thead>
          <tr>
            <th />
            <th>{T.colArchivo}</th>
            <th>{T.colNota} <Info tip={T.notaTip} /></th>
            <th>{T.colFormato} <Info tip={T.formatoTip} /></th>
            <th>{T.colDuracion}</th>
            <th>{T.colTamano}</th>
            <th>{T.colPlaylists}{!isVersion && <Info tip={T.playlistsTip} />}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((it, k) => {
            const queda = !todas && it.id === keep
            const esNueva = !!g.nuevas?.includes(it.id), cambiada = !!g.cambiadas?.includes(it.id), recomendada = !isVersion && it.id === g.keep
            // versiones (el autor, 05/12): elegís cuál se queda; con dos, la otra va a la papelera; con más, marcás cuáles son la misma
            // con más de dos, o si llegó otra después de elegir, cada una lleva su tilde: la nueva, sin tildar hasta que digas
            const conTilde = keep != null && !queda && (items.length > 2 ? isVersion || !!g.elegida : !!g.elegida && !sobran.has(it.id))
            const seVa = !queda && sobran.has(it.id)
            const tags = it.artist || it.title ? `${it.artist ?? '¿?'} – ${it.title ?? '¿?'}` : T.sinTags
            return (
              <tr key={it.id} className={queda ? 'keep' : seVa ? 'sobra' : ''}>
                <td><span className="dup-letra">{letter(k)}</span></td>
                <td className="dup-archivo" title={`${it.rel}\n${tags}\n${duration(it.duration)}`}>
                  <TemaFicha id={it.id} className="ellipsis" title={`${it.rel}
${tags}
${duration(it.duration)}`}><b>{base(it.rel)}</b></TemaFicha>
                  {(esNueva || cambiada || (!isVersion && conTilde)) && <span className="dup-aparte small">
                    {esNueva && <span title={T.nuevaTip}><Pildora tone="neutro">{T.nueva}</Pildora></span>}
                    {cambiada && <span title={T.cambiadaTip}><Pildora tone="atencion">{T.cambiada}</Pildora></span>}
                    {!isVersion && conTilde && <label title={T.esLaMismaTip}><input type="checkbox" checked={seVa} onChange={(e) => onSobra(it.id, e.target.checked)} /> {T.aLaPapelera}</label>}
                  </span>}
                  <span className="ellipsis muted small">{tags} · {dir(it.rel)}{it.kind === 'revisar' ? T.paraRevisar : ''}</span>
                </td>
                <td><Nota grade={it.grade} title={it.grade ? GRADE_HELP[it.grade as keyof typeof GRADE_HELP] : T.sinAnalizar} /></td>
                <td className="num">{it.ext.toUpperCase()}{it.kbps ? ` · ${it.kbps}` : ''}</td>
                <td className="num">{duration(it.duration)}</td>
                <td className="num">{bytes(it.size)}</td>
                <td className="ellipsis" title={it.playlists.join('\n')}>{it.playlists.length ? `${it.playlists.slice(0, 2).join(', ')}${it.playlists.length > 2 ? T.yMas(it.playlists.length - 2) : ''}` : <span className="muted">{T.ninguna}</span>}</td>
                <td className="dup-acciones">
                  <Boton variant="ghost" size="sm" onClick={() => escuchar(k)} title={T.escucharTip}><Icon name="play" size={12} className="ic-inline" /><span className="dup-escuchar-texto"> {T.escuchar}</span></Boton>
                  {todas && seVa ? <span className="small dup-a-papelera">{T.aLaPapelera}</span>
                    : isVersion && keep == null ? <Boton size="sm" variant="ghost" onClick={() => onKeep(it.id)} title={T.meQuedoVersionTip}>{T.meQuedo}</Boton>
                    : isVersion && queda ? <span className="dup-queda"><Icon name="check" size={12} className="ic-inline" />{T.seQueda} <button className="link small" onClick={() => onKeep(null)} title={T.ningunaTip}>{T.ninguna2}</button></span>
                    : isVersion && conTilde ? <label className="small" title={T.esLaMismaTip}><input type="checkbox" checked={seVa} onChange={(e) => onSobra(it.id, e.target.checked)} /> {T.esLaMisma}</label>
                    : isVersion ? <span className="small dup-a-papelera" title={T.esLaMismaTip}>{T.aLaPapelera}</span>
                    : queda ? <Boton size="sm" variant="ghost" className="dup-queda" aria-pressed={!!g.elegida} onClick={() => onKeep(it.id)} title={g.elegida || !recomendada ? T.eligioTip : T.recomTip}><Icon name="check" size={12} className="ic-inline" />{T.seQueda}<span className="dup-recom">{g.elegida ? T.elegidaPunto : recomendada ? T.recomendadaPunto : ''}</span></Boton>
                    : <Boton size="sm" variant="ghost" onClick={() => onKeep(it.id)} title={recomendada ? T.recomendadaTipSolo : T.meQuedoTip}>{T.meQuedo}{recomendada ? <span className="dup-recom">{T.recomendadaPar}</span> : ''}</Boton>}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * El mismo audio con títulos de temas distintos: uno está mal nombrado y el otro tema quizás no lo tenés. Un botón por
 * título anota ese tema para conseguir (con el archivo que tiene ese título, para recordar por qué).
 */
function MissingButtons({ items }: { items: DupItem[] }) {
  const [added, setAdded] = useState<Set<string>>(new Set())
  const titled = items.filter((i, k) => i.title && i.artist && items.findIndex((j) => j.title === i.title) === k)
  if (titled.length < 2) return null
  const add = async (i: DupItem) => {
    try {
      await window.paila.addMissingWanted(i.artist!, i.title!, i.id)
      setAdded((s) => new Set(s).add(i.title!))
      toast(T.quedoEnLista(i.artist!, i.title!))
    } catch (e) { toast(clean(e), 'error') }
  }
  return (
    <span className="small">
      <br />{T.cualFalta}
      <Info tip={T.cualFaltaTip} />{' '}
      {titled.map((i) => (
        <button key={i.id} className="btn ghost small" disabled={added.has(i.title!)} onClick={() => add(i)}>{added.has(i.title!) ? <><Icon name="check" size={12} className="ic-inline" />{T.enLaLista(i.title!)}</> : T.meFalta(i.title!)}</button>
      ))}
    </span>
  )
}
