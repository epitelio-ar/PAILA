// Pantalla Duplicados: idénticos, mismo audio en otra calidad (por la huella acústica), probables por nombre y versiones.
// Cada grupo es una tabla de una fila por copia y se escucha A/B. Lo que sobra se suma a lo que vas a aplicar y va a la papelera de PAILA
// al apretar Aplicar (se restaura); las versiones nunca. Lo encontrado queda en la base: salís y volvés, y sigue ahí (MASTERPLAN-5, etapa 2).
import { Icon } from './icons'
import QueVaAPasar from './QueVaAPasar'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { DupGroup, DupItem, DupLevel, PendingChange, RootInfo } from '@paila/shared/types'
import { DondeBuscar } from './DondeBuscar'
import { bytes, duration, n } from './format'
import { GRADE_HELP } from './problems'
import { JobPanel, useJob } from './jobs'
import { ABPlayer } from './ABPlayer'
import { toast } from './toast'
import { Nota, Aviso, Boton, Info, Cabecera, Pildora } from '@paila/diseno'
import { useAlCambiarCambios } from './hooks/useChanges'
import { cuando } from './ChangesBar'
import { TemaFicha } from './ficha'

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

/** Un grupo se reconoce por sus archivos (el orden de la lista cambia al sacar uno). */
const claveGrupo = (g: DupGroup) => g.items.map((i) => i.id).sort((a, b) => a - b).join(',')

/** Pantalla Duplicados: busca (o muestra lo último encontrado), propone cuál conservar y suma el resto a lo que vas a aplicar. */
export function Duplicates({ total = 0, pending, onStaged, roots = [] }: { total?: number; pending: PendingChange[]; onStaged: () => void; roots?: RootInfo[] }) {
  const job = useJob('dups'), [raiz, setRaiz] = useState<number | null>(null)
  const [groups, setGroups] = useState<DupGroup[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [keep, setKeep] = useState<Map<number, number>>(new Map()) // índice de grupo → id que se queda
  const [skip, setSkip] = useState<Set<number>>(new Set()) // grupos que no se tocan
  // en las versiones, con 3 o más: cuáles son la misma que la que se queda (el autor, 05/12: «de los 6 hay 2 que sí se repiten»)
  // por la clave del grupo, no por su lugar en la lista: al recargar (después de aplicar, o de «No son repetidos») los lugares se
  // corren, y lo tildado en un grupo quedaba puesto en el siguiente (auditoría del 09/12)
  const [sobran, setSobran] = useState<Map<string, Set<number>>>(new Map())
  const [msg, setMsg] = useState<string | null>(null)
  const [ultima, setUltima] = useState<{ at: string; cambiaron: number } | null>(null)
  const [inRb, setInRb] = useState(0), [tab, setTab] = useState<DupLevel | 'todo'>('todo')
  const [shown, setShown] = useState(PAGE)
  const [listening, setListening] = useState<number | null>(null)
  const [faltan, setFaltan] = useState(0)
  // los grupos marcados "No son repetidos": salen de la pantalla al toque, sin esperar a la base (antes clavaba la ventana un segundo)
  const [ocultos, setOcultos] = useState<Set<string>>(new Set())
  const elegido = useRef({ grupos: groups, keep, skip })
  elegido.current = { grupos: groups, keep, skip }

  useEffect(() => { window.paila.analysisInsights().then((x) => setFaltan(x.prints ?? 0)).catch(() => {}) }, [])

  // lo último encontrado sale de la base, al día (lo que ya se fue a la papelera no está): no hace falta buscar de nuevo
  const cargar = async () => {
    const u = await window.paila.repetidosUltimo()
    if (!u) { setGroups(null); setUltima(null); return }
    setUltima({ at: u.at, cambiaron: u.cambiaron })
    // la copia que se queda: la que ya está en la lista, o la que propone PAILA. Lo que se parece solo por el nombre arranca sin
    // tildar: lo decidís escuchándolos (riesgo 1, MASTERPLAN-5)
    // lo que ya elegiste en un grupo que sigue estando se respeta: antes, "Dejar como está" en un grupo recargaba la lista y
    // borraba lo elegido en todos los demás (nota del autor, 05/12)
    const antes = new Map((elegido.current.grupos ?? []).map((g, i) => [claveGrupo(g), i]))
    const { keep: k0, skip: s0 } = elegido.current
    setGroups(u.grupos)
    setKeep(new Map(u.grupos.flatMap((x, i) => {
      const j = antes.get(claveGrupo(x))
      // en las versiones no se propone ninguna: solo lo que elegiste vos (o ya estaba en la lista)
      const k = j != null && k0.has(j) ? k0.get(j)! : x.level === 'version' ? x.propuesto : x.propuesto ?? x.keep
      return k != null ? [[i, k] as [number, number]] : []
    })))
    setSkip(new Set(u.grupos.flatMap((x, i) => {
      const j = antes.get(claveGrupo(x))
      return (j != null ? s0.has(j) : x.decidir && x.propuesto == null) ? [i] : []
    })))
  }
  useEffect(() => { void cargar() }, [])
  useAlCambiarCambios(() => { void cargar() }) // después de aplicar, lo que se fue a la papelera sale solo
  const search = async () => {
    setBusy(true); setMsg(null); setListening(null)
    try { await window.paila.findDuplicates(raiz ?? undefined); setShown(PAGE); setInRb(0); await cargar() } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }

  // lo que va a la papelera según lo elegido, y cuánto cambia respecto de lo que ya está en la lista
  const enLista = useMemo(() => new Set(pending.filter((p) => p.field === 'papelera').map((p) => p.fileId)), [pending])
  const plan = useMemo(() => {
    const items: [number, number][] = []; let size = 0, cambia = 0
    ;(groups ?? []).forEach((g, i) => {
      if (ocultos.has(claveGrupo(g))) return
      const k = keep.get(i) ?? (g.level === 'version' ? null : g.keep)
      const van = skip.has(i) ? [] : vanDelGrupo(g, k, sobran.get(claveGrupo(g)), enLista)
      for (const it of van) { items.push([it.id, k!]); size += it.size; if (!enLista.has(it.id) || g.propuesto !== k) cambia++ }
      cambia += g.items.filter((it) => enLista.has(it.id) && !van.includes(it)).length
    })
    return { ids: items.map((x) => x[0]), items, size, cambia }
  }, [groups, keep, skip, enLista, sobran, ocultos])

  useEffect(() => { if (plan.ids.length) window.paila.inRekordbox(plan.ids).then((x) => setInRb(x.length)); else setInRb(0) }, [plan.ids])

  // sumar no toca ningún archivo: reemplaza en la lista lo de estos grupos por lo elegido ahora
  const sumar = async () => {
    setBusy(true)
    try {
      await window.paila.sumarRepetidos(plan.items, (groups ?? []).flatMap((g) => g.items.map((i) => i.id)))
      onStaged(); if (plan.items.length) toast(T.sumados(plan.items.length), 'ok')
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const dejar = async (g: DupGroup) => {
    const ids = g.items.map((i) => i.id), clave = claveGrupo(g)
    setOcultos((o) => new Set(o).add(clave))
    try {
      await window.paila.dejarComoEsta('repetidos', ids)
      // solo si alguna copia estaba para aplicar hay que sacarla de la lista (y recién ahí recargar)
      if (ids.some((id) => enLista.has(id))) { await window.paila.sacarPropuestas('papelera', ids); onStaged() }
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
        {groups && <span className="muted">{vivos.length === 0 ? T.ninguno : T.resumen(vivos.length - count('version'), count('version'), plan.ids.length, bytes(plan.size))}</span>}
      </div>
      {msg && <Aviso>{msg}</Aviso>}
      {ultima && ultima.cambiaron > 0 && <p className="muted small">{T.cambiaron(ultima.cambiaron)}</p>}
      {job && <JobPanel job={job} unit={T.archivos} onDismiss={() => window.paila.dismissJob('dups')}>{job.running && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob('dups')}>{T.cancelar}</Boton>}{job.running && <span className="muted small">{T.primeroTamanos}</span>}</JobPanel>}

      {groups && vivos.length > 0 && (
        <>
          <div className="tabs">
            {TABS.map((t) => (
              <button key={t.key} className={`tab ${tab === t.key ? 'on' : ''}`} title={t.help} onClick={() => { setTab(t.key); setShown(PAGE); setListening(null) }}>
                {t.label} ({n(count(t.key))})
              </button>
            ))}
          </div>
          <div className="actionbar">
            {/* con todo ya en la lista, el botón no ofrece lo que ya pasó */}
            {plan.cambia === 0 ? (plan.ids.length > 0 && <span className="small">{T.yaSumados(plan.ids.length)}</span>)
              : <Boton disabled={busy} onClick={sumar}>{plan.ids.length ? T.sumar(plan.ids.length, bytes(plan.size)) : T.sacarDeLista}</Boton>}
            <span className="muted small">{T.deshacerNota}</span>
            {inRb > 0 && <span className="warn-inline"><Icon name="alert" size={13} className="ic-inline" />{T.enRekordbox(inRb)}</span>}
          </div>
          {tab !== 'todo' && <p className="muted small">{TABS.find((t) => t.key === tab)!.help}</p>}
          <div className="box-list">
            {visible.slice(0, shown).map(({ g, i }) => (
              <GroupCard key={i} g={g} skipped={skip.has(i)} keep={keep.get(i) ?? (g.level === 'version' ? null : g.keep)} onDejar={() => dejar(g)}
                sobran={sobran.get(claveGrupo(g)) ?? new Set(g.items.filter((it) => enLista.has(it.id)).map((it) => it.id))}
                onSobra={(id, on) => setSobran((m) => { const t = new Set(m.get(claveGrupo(g)) ?? g.items.filter((it) => enLista.has(it.id)).map((it) => it.id)); on ? t.add(id) : t.delete(id); return new Map(m).set(claveGrupo(g), t) })}
                onKeep={(id) => {
                  setKeep((m) => { const t = new Map(m); id == null ? t.delete(i) : t.set(i, id); return t }); setSkip((s) => { const t = new Set(s); t.delete(i); return t })
                  if (g.level === 'version') setSobran((m) => { const t = new Map(m); id == null ? t.delete(claveGrupo(g)) : t.set(claveGrupo(g), sobranAlElegir(g, id)); return t })
                }}
                onSkip={(on) => setSkip((s) => { const t = new Set(s); on ? t.add(i) : t.delete(i); return t })}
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
 * Versiones (el autor, 09/12: «si estoy eligiendo con Se queda…»): elegir cuál se queda manda las demás a la papelera.
 * Con tres o más arrancan todas tildadas y destildás las que son otra versión (05/12: «de los 6 hay 2 que sí se repiten»).
 */
export const sobranAlElegir = (g: DupGroup, queda: number) => new Set(g.items.filter((it) => it.id !== queda).map((it) => it.id))

/** Las copias de un grupo que van a la papelera con la que se queda elegida (`sobran`: las tildadas, si se tocó el grupo). */
export function vanDelGrupo(g: DupGroup, queda: number | null, sobran: Set<number> | undefined, enLista: Set<number>) {
  if (queda == null) return []
  const esLaMisma = (id: number) => g.items.length === 2 || (sobran ? sobran.has(id) : enLista.has(id))
  return g.items.filter((it) => it.id !== queda && (g.level !== 'version' || esLaMisma(it.id)))
}

/**
 * Un grupo: una fila por copia (archivo y carpeta · nota · formato · duración · tamaño · playlists) y a la derecha
 * "Escuchar" (A/B, en el mismo segundo) y "Me quedo con esta". La que propone PAILA va marcada como recomendada.
 */
function GroupCard({ g, skipped, keep, sobran, onKeep, onSobra, onSkip, onDejar, listening, onListen }: {
  g: DupGroup; skipped: boolean; keep: number | null; sobran: Set<number>; onKeep: (id: number | null) => void; onSobra: (id: number, on: boolean) => void
  onSkip: (on: boolean) => void; onDejar: () => void; listening: boolean; onListen: (on: boolean) => void
}) {
  const isVersion = g.level === 'version'
  const items = g.items
  const letter = (k: number) => LETTERS[k] ?? String(k + 1)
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
        {g.propuesto != null && !skipped && <Pildora tone="ok">{T.paraAplicar}</Pildora>}
        {!isVersion && <label className="small"><input type="checkbox" checked={skipped} onChange={(e) => onSkip(e.target.checked)} />{T.noTocarGrupo}</label>}
        <Boton variant="ghost" size="sm" onClick={onDejar} title={T.dejarTip}>{T.dejar}</Boton>
      </div>
      {g.warning && <div className="warn-inline dup-warning"><Icon name="alert" size={13} className="ic-inline" /> {g.warning} <MissingButtons items={g.items} /></div>}
      {listening && (
        <ABPlayer elegido={elegido} sources={items.slice(0, LETTERS.length).map((it, k) => ({ label: `${letter(k)}: ${it.ext.toUpperCase()}${it.kbps && !isVersion ? ` ${it.kbps}` : ''}`, url: `paila://audio/${it.id}`, title: it.rel }))}
          hint={isVersion ? T.hintVersiones : T.hintCopias} />
      )}
      <table className="dup-filas">
        <colgroup><col style={{ width: 34 }} /><col /><col style={{ width: 70 }} /><col style={{ width: 132 }} /><col style={{ width: 84 }} /><col style={{ width: 84 }} /><col className="dup-col-pl" style={{ width: 150 }} /><col style={{ width: 268 }} /></colgroup>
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
            const queda = it.id === keep
            const recomendada = !isVersion && it.id === g.keep
            // versiones (el autor, 05/12): elegís cuál se queda; con dos, la otra va a la papelera; con más, marcás cuáles son la misma
            const vaVersion = isVersion && keep != null && !queda && (items.length === 2 || sobran.has(it.id))
            const tags = it.artist || it.title ? `${it.artist ?? '¿?'} – ${it.title ?? '¿?'}` : T.sinTags
            return (
              <tr key={it.id} className={queda ? 'keep' : isVersion && !vaVersion ? '' : 'sobra'}>
                <td><span className="dup-letra">{letter(k)}</span></td>
                <td className="dup-archivo" title={`${it.rel}\n${tags}`}>
                  <TemaFicha id={it.id} className="ellipsis" title={`${it.rel}
${tags}`}><b>{base(it.rel)}</b></TemaFicha>
                  <span className="ellipsis muted small">{tags} · {dir(it.rel)}{it.kind === 'revisar' ? T.paraRevisar : ''}</span>
                </td>
                <td><Nota grade={it.grade} title={it.grade ? GRADE_HELP[it.grade as keyof typeof GRADE_HELP] : T.sinAnalizar} /></td>
                <td className="num">{it.ext.toUpperCase()}{it.kbps ? ` · ${it.kbps}` : ''}</td>
                <td className="num">{duration(it.duration)}</td>
                <td className="num">{bytes(it.size)}</td>
                <td className="ellipsis" title={it.playlists.join('\n')}>{it.playlists.length ? `${it.playlists.slice(0, 2).join(', ')}${it.playlists.length > 2 ? T.yMas(it.playlists.length - 2) : ''}` : <span className="muted">{T.ninguna}</span>}</td>
                <td className="dup-acciones">
                  <Boton variant="ghost" size="sm" onClick={() => escuchar(k)} title={T.escucharTip}><Icon name="play" size={12} className="ic-inline" /> {T.escuchar}</Boton>
                  {isVersion && keep == null ? <Boton size="sm" variant="ghost" onClick={() => onKeep(it.id)} title={T.meQuedoVersionTip}>{T.meQuedo}</Boton>
                    : isVersion && queda ? <span className="dup-queda"><Icon name="check" size={12} className="ic-inline" />{T.seQueda} <button className="link small" onClick={() => onKeep(null)} title={T.ningunaTip}>{T.ninguna2}</button></span>
                    : isVersion ? (items.length === 2 ? <span className="small dup-a-papelera" title={T.esLaMismaTip}>{T.aLaPapelera}</span>
                      : <label className="small" title={T.esLaMismaTip}><input type="checkbox" checked={sobran.has(it.id)} onChange={(e) => onSobra(it.id, e.target.checked)} /> {T.esLaMisma}</label>)
                    : queda ? <span className="dup-queda" title={recomendada ? T.recomTip : T.eligioTip}><Icon name="check" size={12} className="ic-inline" />{T.seQueda}{recomendada ? T.recomendadaPunto : ''}</span>
                    : <Boton size="sm" variant="ghost" onClick={() => onKeep(it.id)} title={recomendada ? T.recomendadaTipSolo : T.meQuedoTip}>{T.meQuedo}{recomendada ? T.recomendadaPar : ''}</Boton>}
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
