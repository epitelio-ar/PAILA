// Pantalla Configuración (14/12): 7 categorías por tarea (cfg-categorias.ts; la lista va en la columna de la izquierda, SettingsSecciones.tsx) y a la derecha solo la
// elegida, en bloques cortos. El buscador busca en todas y lleva al bloque resaltado. Acá viven también las claves de internet (con
// botón de prueba) y el diccionario de artistas; lo demás es de cada componente (Mudanza, Chequeo, SettingsShare…).
import { Icon } from './icons'
import { useEffect, useRef, useState } from 'react'
import type { DictEntry, KeyService, KeyStatus, OnlineKeysStatus, RootInfo, ScanStatus } from '@paila/shared/types'
import { avisarError, toast } from './toast'
import BpmRanges from './BpmRanges'
import { Aviso, Boton, Casilla, Info, Pildora, useCabina, Rico } from '@paila/diseno'
import { fechaHora } from '@paila/shared/idioma'
import { T } from './Settings.textos'
import EstiloChooser from './EstiloChooser'
import IdiomaChooser from './IdiomaChooser'
import { verRecorrido } from './Recorrido'
import AudioOutput from './audioout'
import { SHORTCUTS } from './Player'
import { useProfile } from './profile'
import { IR_A, useAtajoG } from './atajos'
import { DJ_TOOLS_HELP } from '@paila/shared/profile'
import { DiagnosticSettings, UpdatesSettings } from './SettingsShare'
import { useAvanzado } from './avanzado'
import PasarDeCompu from './Mudanza'
import Respaldos from './Respaldos'
import Chequeo from './Chequeo'
import NotasDeUso from './NotasDeUso'
import PlacaPrueba from './PlacaPrueba'
import { IntensityPicker } from './Intensity'
import AvisoAcoustid from './AvisoAcoustid'
import { irASeccion, type PageKey } from './nav'
import { OpcionAnalisisSolo, OpcionFlacNoche } from './analisisSolo'
import { Bloque, Categoria } from './SettingsSecciones'
import { buscarAjustes, categoria, useCategoria, type Bloque as BloqueCfg } from './cfg-categorias'
import { DiscosPie } from './DiscosPie'
import { EscanearAjuste } from './escanear'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
const when = (iso: string) => fechaHora(iso, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const ORIGIN: Record<DictEntry['origin'], () => string> = { edicion: () => T.origenEdicion, aceptado: () => T.origenAceptado, importado: () => T.origenImportado, 'a mano': () => T.origenAMano }

/** Cómo está una clave: propia, incluida en PAILA o ninguna, y cómo salió la última prueba. */
function KeyState({ k }: { k: KeyStatus }) {
  const who = k.own ? T.usasTuClave : k.builtIn ? T.claveDePaila : T.sinClave
  return (
    <span className="small">
      <span className={`pill ${k.own || k.builtIn ? 'pill-blue' : ''}`} style={{ marginLeft: 0 }}>{who}</span>
      {k.test && <span className={`pill ${k.test.ok ? 'pill-green' : 'pill-amber'}`} title={T.probadaEl(when(k.test.at))}>{k.test.ok ? <><Icon name="check" size={12} className="ic-inline" />{T.funciona}</> : <><Icon name="close" size={12} className="ic-inline" /> {k.test.msg}</>}</span>}
    </span>
  )
}

/** Una clave: los campos para pegarla, Guardar, Probar y Borrar. Lo pegado nunca se vuelve a mostrar. */
function KeyBox({ service, status, onChange }: { service: KeyService; status: KeyStatus; onChange: (s: OnlineKeysStatus) => void }) {
  const [mode, setMode] = useState<'app' | 'token'>(status.kind ?? 'app')
  const [a, setA] = useState('')
  const [b, setB] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const can = status.own || status.builtIn
  const save = async () => {
    setBusy(true); setMsg(null)
    try {
      const v = service !== 'discogs' ? a : mode === 'token' ? { token: a } : { key: a, secret: b }
      onChange(await window.paila.onlineSetKey(service, v))
      setA(''); setB('')
      const t = await window.paila.onlineTestKey(service)
      onChange(await window.paila.onlineKeys())
      setMsg(t.ok ? T.guardadaYProbada : T.guardadaFallo(t.msg))
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const test = async () => {
    setBusy(true); setMsg(null)
    try { const t = await window.paila.onlineTestKey(service); onChange(await window.paila.onlineKeys()); setMsg(t.ok ? T.funcionaPunto : t.msg) } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const remove = async () => { setBusy(true); try { onChange(await window.paila.onlineSetKey(service, null)); setMsg(T.seBorro) } finally { setBusy(false) } }
  const ready = service === 'discogs' && mode === 'app' ? a.trim() && b.trim() : a.trim()
  return (
    <div className="keybox">
      <KeyState k={status} />
      {service === 'discogs' && (
        <div className="row small">
          <label><input type="radio" checked={mode === 'app'} onChange={() => setMode('app')} />{T.claveApp}</label>
          <label><input type="radio" checked={mode === 'token'} onChange={() => setMode('token')} />{T.codigoPersonal} <Info tip={T.codigoPersonalTip} /></label>
        </div>
      )}
      <div className="row">
        {/* idioma-ok */}
        <input type="password" autoComplete="off" placeholder={service === 'audd' ? T.phAudd : service === 'acoustid' ? T.phAcoustid : service === 'acoustidUser' ? T.phAcoustidUsuario : mode === 'token' ? T.phDiscogsToken : 'Consumer Key'} value={a} onChange={(e) => setA(e.target.value)} />
        {/* idioma-ok */}
        {service === 'discogs' && mode === 'app' && <input type="password" autoComplete="off" placeholder="Consumer Secret" value={b} onChange={(e) => setB(e.target.value)} />}
        <Boton size="sm" disabled={busy || !ready} onClick={save}>{T.guardarYProbar}</Boton>
        <Boton variant="ghost" size="sm" disabled={busy || !can} onClick={test}>{busy ? T.probando : T.probar}</Boton>
        {status.own && <Boton variant="ghost" size="sm" disabled={busy} onClick={remove}>{T.borrarMiClave}</Boton>}
      </div>
      {msg && <div className="small hint">{msg}</div>}
    </div>
  )
}

/** Diccionario de artistas: lista, agregar, borrar, exportar e importar. */
function Dictionary() {
  const [list, setList] = useState<DictEntry[] | null>(null)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => { window.paila.dictList().then(setList).catch(avisarError) }, [])
  const add = async () => { setList(await window.paila.dictSet(from, to)); setFrom(''); setTo('') }
  const exp = async () => { const m = await window.paila.dictExport(); if (m) toast(m) }
  const imp = async () => {
    try {
      const r = await window.paila.dictImport()
      if (!r) return
      setList(await window.paila.dictList())
      toast(T.seAgregaron(r.added, r.same, r.clashes.length, r.clashes.slice(0, 3).map((c) => T.choque(c.from, c.mine, c.theirs)).join(' · ')))
    } catch (e) { toast(clean(e), 'error') }
  }
  const shown = (list ?? []).filter((e) => !q || `${e.from} ${e.to}`.toLowerCase().includes(q.toLowerCase()))
  return (<>
    <p className="muted small">
      <Rico texto={T.dicIntro} />
    </p>
    <div className="row">
      <input placeholder={T.phComoAparece} value={from} onChange={(e) => setFrom(e.target.value)} />
      <span>→</span>
      <input placeholder={T.phComoDebe} value={to} onChange={(e) => setTo(e.target.value)} />
      <Boton size="sm" disabled={!from.trim() || !to.trim()} onClick={add}>{T.agregar}</Boton>
      <span className="push-right" />
      <Boton variant="ghost" size="sm" disabled={!list?.length} onClick={exp} title={T.exportarTip}>{T.exportar}</Boton>
      <Boton variant="ghost" size="sm" onClick={imp} title={T.importarTip}>{T.importar}</Boton>
    </div>
    {list && list.length === 0 && <p className="muted">{T.vacio}</p>}
    {list && list.length > 0 && (<>
      {list.length > 8 && <input type="search" placeholder={T.buscarDic} value={q} onChange={(e) => setQ(e.target.value)} />}
      <div className="listbox dict-list">
        {shown.map((e) => (
          <div key={e.from} className="listbox-row dict-row">
            <span>{e.from}</span><span className="muted">→</span><b>{e.to === e.from ? <>{e.to} <span className="muted small">{T.asiEstaBien}</span></> : e.to}</b>
            <span className="muted small">{ORIGIN[e.origin]()} · {when(e.createdAt)}</span>
            <Boton variant="ghost" size="sm" onClick={async () => setList(await window.paila.dictRemove(e.from))} title={T.sacarTip}>{T.sacar}</Boton>
          </div>
        ))}
      </div>
      <div className="muted small">{T.nombres(list.length)}</div>
    </>)}
  </>)
}

export default function Settings({ onGo, roots, onAdjust, onAddFolder, scan }: { onGo: (p: PageKey) => void; roots: RootInfo[]; scan: ScanStatus; onAdjust: (r: RootInfo) => void; onAddFolder: () => void }) {
  const [st, setSt] = useState<OnlineKeysStatus | null>(null)
  const profile = useProfile()
  const [cabina, setCabina] = useCabina()
  const [atajoG, setAtajoG] = useAtajoG()
  const [avanzado, setAvanzado] = useAvanzado()
  const cat = useCategoria()
  const [q, setQ] = useState('')
  const [hallados, setHallados] = useState<BloqueCfg[]>([])
  const raiz = useRef<HTMLDivElement>(null)
  useEffect(() => { window.paila.onlineKeys().then(setSt).catch(avisarError) }, [])
  // el buscador mira el nombre, la ayuda y las palabras de cada bloque, y también lo que dice adentro (esté o no a la vista)
  useEffect(() => {
    const texto = (id: string) => raiz.current?.querySelector(`[data-bloque="${id}"]`)?.textContent ?? ''
    setHallados(buscarAjustes(q, profile.djTools, texto))
  }, [q, st, profile.djTools, avanzado])
  const ir = (b: BloqueCfg) => { setQ(''); irASeccion(b.id) }
  const buscando = q.trim() !== ''
  const c = categoria(cat)
  return (
    <div className="page cfg" ref={raiz}>
      <div className="cfg-cab">
        <div className="cfg-titulos cabecera-2"><h2>{buscando ? T.buscarTitulo : c.label}</h2></div>
        <div className="row cfg-buscar">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={T.filtrar} aria-label={T.filtrar} />
          <Info tip={T.filtrarTip} />
        </div>
      </div>
      {buscando ? (
        <div className="cfg-resultados" role="list" aria-label={T.resultados(hallados.length)}>
          <p className="muted small">{hallados.length ? T.resultados(hallados.length) : T.nadaConfig}</p>
          {hallados.map((b) => (
            <button key={b.id} type="button" role="listitem" className="cfg-resultado" onClick={() => ir(b)}>
              <Icon name={categoria(b.cat).icon} className="side-ico" />
              <span><b>{categoria(b.cat).label} › {b.label}</b><span className="muted small">{b.help}</span></span>
            </button>
          ))}
        </div>
      ) : <p className="muted cfg-ayuda">{c.help}</p>}

      <div className="cfg-cats" hidden={buscando}>
      <Categoria id="general" actual={cat}>
        <Bloque id="cfg-pantalla">
          <IdiomaChooser />
          <div className="rotulo" style={{ margin: '10px 0 6px' }}>{T.estilo} <Info tip={T.estiloTip} /></div>
          <EstiloChooser />
          <Casilla checked={cabina} onChange={setCabina} label={T.cabina} detail={T.cabinaDetalle} info={T.cabinaTip} />
          <div className="row" style={{ margin: '8px 0 0' }}><Boton variant="ghost" size="sm" onClick={verRecorrido}>{T.verRecorrido}</Boton><span className="muted small">{T.recorridoDetalle}</span></div>
        </Bloque>
        <Bloque id="cfg-actualizaciones"><UpdatesSettings /></Bloque>
      </Categoria>

      <Categoria id="musica" actual={cat}>
        <Bloque id="cfg-discos"><DiscosPie roots={roots} onAdjust={onAdjust} onAddFolder={onAddFolder} /><EscanearAjuste scan={scan} /></Bloque>
        <Bloque id="cfg-respaldos"><Respaldos /></Bloque>
        <Bloque id="cfg-papelera">
          <p className="muted small">{T.papeleraTexto}</p>
          <Boton variant="ghost" size="sm" onClick={() => onGo('trash')}>{T.abrirPapelera}</Boton>
        </Bloque>
        <Bloque id="cfg-mudanza"><PasarDeCompu /></Bloque>
      </Categoria>

      {/* el análisis: si lo nuevo se analiza solo, en segundo plano, y cuánto trabaja PAILA al escuchar la música (M1) */}
      <Categoria id="sonido" actual={cat}>
        <Bloque id="cfg-analisis">
          <OpcionAnalisisSolo />
          <OpcionFlacNoche />
          <IntensityPicker />
        </Bloque>
        <Bloque id="cfg-reproductor" info={`${T.atajosReproductor}\n${SHORTCUTS}`}><AudioOutput /></Bloque>
      </Categoria>

      <Categoria id="internet" actual={cat}>
      <Bloque id="cfg-internet" info={T.serviciosTip}>
        <p className="muted small">
          <Rico texto={st && !st.secure ? T.clavesSinCifrar : T.clavesIntro} />
        </p>
      {st && (<>
        <div className="box">
          <div className="box-head"><b>MusicBrainz</b><Pildora tone="ok">{T.sinClaveP}</Pildora></div>
          <div className="choice-body keybox small muted">{T.mbDetalle}</div>
        </div>
        <div className="box">
          <div className="box-head"><b>Deezer</b><Pildora tone="ok">{T.sinClaveP}</Pildora></div>
          <label className="choice small"><input type="checkbox" checked={st.deezer} onChange={async (e) => setSt(await window.paila.onlineSetDeezer(e.target.checked))} />
            <span className="choice-body">{T.deezerDetalle}</span></label>
        </div>
        <div className="box">
          <div className="box-head"><b>Discogs</b><Info tip={T.discogsTip} /></div>
          <KeyBox service="discogs" status={st.discogs} onChange={setSt} />
          {!st.discogs.own && <div className="small"><button type="button" className="link" onClick={() => void window.paila.onlineAbrirSitio('discogsClave')}>{T.sacarClaveDiscogs}</button></div>}
          <div className="muted small">{T.discogsAviso}</div>
        </div>
        <div className="box">
          <div className="box-head"><b>AudD</b><Pildora>{T.opcional}</Pildora><Info tip={T.auddTip} /></div>
          <label className="choice small"><input type="checkbox" checked={st.auddOn} onChange={async (e) => setSt(await window.paila.onlineSetAudd(e.target.checked))} />
            <span className="choice-body"><Rico texto={T.auddDetalle} /></span></label>
          {st.auddOn && <KeyBox service="audd" status={st.audd} onChange={setSt} />}
        </div>
        <div className="box">
          <div className="box-head"><b>AcoustID</b><Info tip={T.acoustidTip} /></div>
          <AvisoAcoustid antes falta={st.acoustidFalta} />
          <div className="small rotulo">{T.acoustidUsuario} <Info tip={T.acoustidUsuarioTip} /> <button type="button" className="link" onClick={() => void window.paila.onlineAbrirSitio('acoustidClave')}>{T.sacarClaveAcoustid}</button></div>
          <KeyBox service="acoustidUser" status={st.acoustidUser} onChange={setSt} />
          <div className="small rotulo">{T.acoustidApp}</div>
          <KeyBox service="acoustid" status={st.acoustid} onChange={setSt} />
        </div>
      </>)}
      </Bloque>
      </Categoria>

      <Categoria id="dj" actual={cat}>
        <Bloque id="cfg-dj" info={DJ_TOOLS_HELP}>
          <Casilla checked={profile.djTools} onChange={(on) => { void profile.setDjTools(on) }} label={T.prenderHerramientas}
            detail={T.prenderDetalle}
            info={DJ_TOOLS_HELP} />
          <Aviso>{T.prenderAviso}</Aviso>
        </Bloque>
        {profile.djTools && (<>
          <Bloque id="cfg-bpm" info={T.bpmTip}><BpmRanges /></Bloque>
          <Bloque id="cfg-programas-dj">
            <p className="muted small">{T.programasDjTexto}</p>
            <Boton variant="ghost" size="sm" onClick={() => onGo('rekordbox')}>{T.irProgramasDj}</Boton>
          </Bloque>
        </>)}
      </Categoria>

      <Categoria id="avanzado" actual={cat}>
        <Bloque id="cfg-diccionario" info={T.dicTip}><Dictionary /></Bloque>
        <Bloque id="cfg-teclas">
          <Casilla checked={atajoG} onChange={setAtajoG} label={T.atajoG}
            detail={T.atajoGDetalle(IR_A.slice(0, 4).map((x) => `${x.tecla} ${x.nombre}`).join(', '))}
            info={T.atajoGTip} />
        </Bloque>
        <Bloque id="cfg-avanzado">
          <Casilla checked={avanzado} onChange={setAvanzado} label={T.avanzado} detail={T.avanzadoDetalle} info={T.avanzadoTip} />
          {/* con el modo avanzado: medir si la placa de video separaría la voz más rápido (Separar voz sigue con el procesador) */}
          {avanzado && <PlacaPrueba />}
        </Bloque>
        <Bloque id="cfg-notas"><NotasDeUso /></Bloque>
      </Categoria>

      <Categoria id="ayuda" actual={cat}>
        <Bloque id="cfg-chequeo"><Chequeo onGo={onGo} /></Bloque>
        <Bloque id="cfg-diagnostico"><DiagnosticSettings /></Bloque>
      </Categoria>
      </div>
    </div>
  )
}
