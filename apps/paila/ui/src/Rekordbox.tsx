// Pantalla Programas de DJ (antes "Rekordbox y cabina"), en este orden: traer lo de Rekordbox y Serato (antes de exportar, para no
// perder grilla y cues; RekordboxPro.tsx), exportar a Rekordbox, Traktor, Serato, VirtualDJ o Engine DJ (los otros en ExportarDj.tsx)
// y cómo abrirlo, compatibilidad con los equipos, convertir, traer tus playlists del rekordbox.xml o de un pendrive (TraerRekordbox.tsx),
// grilla y cues.
import { useEffect, useMemo, useState } from 'react'
import type { CompatReport, DeviceProfile, DjExportResult, PlaylistNode, RekordboxResult } from '@paila/shared/types'
import { n } from './format'
import { toast } from './toast'
import { Aviso, Boton, Info, Cabecera, Pestanas, Rico } from '@paila/diseno'
import { tr } from '@paila/shared/idioma'
import { T } from './Rekordbox.textos'
import { ImportSection, TIPS } from './RekordboxPro'
import { TraerSection } from './TraerRekordbox'
import type { PageKey } from './nav'
import { APPS, DjGuide, DjPlace, DjResult, TIP_DENTRO, NOT_READ, type ExportApp } from './ExportarDj'
import { ConfirmarBoton, Resultado } from './Confirmar'
import { ConvertirFormatos } from './ConvertirFormatos'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

/** Programas de DJ: compatibilidad con tu equipo, exportar rekordbox.xml y la guía paso a paso. */
export default function Rekordbox({ playlists, onPlaylistsChanged, onGo, onStaged, openXml }: { playlists: PlaylistNode[]; onPlaylistsChanged: () => void; onGo: (p: PageKey) => void; /** algo quedó en Cambios pendientes */ onStaged?: () => void; /** un rekordbox.xml soltado en la ventana */ openXml?: { path: string; at: number } | null }) {
  const [app, setApp] = useState<ExportApp>('rekordbox')
  const [djRes, setDjRes] = useState<DjExportResult | null>(null)
  const [intoFiles, setIntoFiles] = useState(true)
  const [devices, setDevices] = useState<DeviceProfile[]>([])
  const [device, setDevice] = useState('cdj-nxs2')
  const [compat, setCompat] = useState<CompatReport | null>(null)
  const [scope, setScope] = useState<'todo' | 'playlists'>('todo')
  const [chosen, setChosen] = useState<Set<number>>(new Set())
  const [res, setRes] = useState<RekordboxResult | null>(null)
  const [busy, setBusy] = useState(false)
  const [withGrid, setWithGrid] = useState(true)
  const [suggested, setSuggested] = useState(false) // opcionales y apagados: son aproximados (decisión del 22/10)
  const [moving, setMoving] = useState(true) // PAILA está segura de su grilla donde el tempo se mueve: se ofrece usarla, ya tildada
  const [msg, setMsg] = useState<string | null>(null)


  useEffect(() => { window.paila.rekordboxDevices().then(setDevices) }, [])
  useEffect(() => { setCompat(null); window.paila.rekordboxCompat(device).then(setCompat).catch((e) => setMsg(clean(e))) }, [device])

  const dev = devices.find((d) => d.id === device)
  const grouped = useMemo(() => {
    const m = new Map<string, number>()
    // los de frecuencia de muestreo alta (88, 96, 192 kHz…) van juntos en un solo renglón
    const key = (i: CompatReport['issues'][number]) => (i.maxKhz != null ? T.altoKhz(String(i.maxKhz)) : i.reason)
    for (const i of compat?.issues ?? []) m.set(key(i), (m.get(key(i)) ?? 0) + 1)
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [compat])
  const lists = playlists.filter((p) => p.kind !== 'folder')

  const exportXml = async () => {
    setBusy(true); setMsg(null); setRes(null); setDjRes(null)
    const opts = { grid: withGrid, suggestedCues: suggested, pailaWhenMoving: withGrid && moving }
    const ids = scope === 'playlists' ? [...chosen] : []
    try {
      if (app === 'rekordbox') { const r = await window.paila.rekordboxExport(scope, ids, opts); if (r) setRes(r) }
      else {
        const r = await window.paila.djExport(app, scope, ids, { ...opts, intoFiles: app === 'serato' && intoFiles })
        if (r) { setDjRes(r); if (r.staged) onStaged?.() }
      }
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }

  const makePlaylist = async () => {
    try {
      const k = await window.paila.rekordboxCompatPlaylist(device)
      toast(T.listoPlaylist(k)) // el botón está lejos del aviso de arriba: se dice donde se ve
      onPlaylistsChanged()
    } catch (e) { setMsg(clean(e)) }
  }

  return (
    <div className="page">
      <Cabecera nivel={2} titulo={tr({ es: 'Programas de DJ', en: 'DJ software' })} sub={T.sub} ayuda={<Rico texto={T.ayuda} />} />

      {msg && <Aviso>{msg}</Aviso>}

      <h4>{T.h4}</h4>
      <ImportSection />

      <h4>{T.h6}</h4>
      <Pestanas label={T.programa} items={APPS} value={app} onChange={(k) => { setApp(k); setRes(null); setDjRes(null) }} />
      {app !== 'rekordbox' && <DjPlace app={app} />}
      <div className="rep-opts">
        <label><input type="radio" checked={scope === 'todo'} onChange={() => setScope('todo')} /> {T.todoMiMusica}</label>
        <label><input type="radio" checked={scope === 'playlists'} onChange={() => setScope('playlists')} /> {T.soloPlaylists}</label>
      </div>
      {scope === 'playlists' && (
        <div className="listbox" style={{ maxHeight: 180, marginBottom: 10 }}>
          {lists.map((p) => (
            <label key={p.id} className="listbox-row"><span><input type="checkbox" checked={chosen.has(p.id)} onChange={(e) => setChosen((s) => { const t = new Set(s); e.target.checked ? t.add(p.id) : t.delete(p.id); return t })} /> {p.name}</span><span className="muted">{p.count}</span></label>
          ))}
          {!lists.length && <div className="muted small listbox-row">{T.sinPlaylists}</div>}
        </div>
      )}
      <div className="rep-opts">
        <label><input type="checkbox" checked={withGrid} onChange={(e) => setWithGrid(e.target.checked)} /> <Rico texto={T.conGrilla} partes={{ info: <Info tip={TIPS.grilla} /> }} /></label>
        {withGrid && <label style={{ marginLeft: 22 }}><input type="checkbox" checked={moving} onChange={(e) => setMoving(e.target.checked)} /> <Rico texto={T.grillaVariable} partes={{ info: <Info tip={TIPS.variable} />, extra: app === 'traktor' || app === 'virtualdj' || app === 'engine' ? T.unSoloBpm : '' }} /></label>}
        <label><input type="checkbox" checked={suggested} onChange={(e) => setSuggested(e.target.checked)} /> <Rico texto={T.cuesSugeridos} partes={{ cue: <Info tip={TIPS.cue} />, memory: <Info tip={TIPS.memory} /> }} /></label>
        {app === 'serato' && <label><input type="checkbox" checked={intoFiles} onChange={(e) => setIntoFiles(e.target.checked)} /> <Rico texto={T.dentroDeArchivos} partes={{ info: <Info tip={TIP_DENTRO.tip} /> }} /></label>}
      </div>
      <div className="row">
        <ConfirmarBoton disabled={busy || (scope === 'playlists' && !chosen.size)} onSi={exportXml} deshacer="copias" pregunta={T.exportarPreg(APPS.find((a) => a.key === app)?.label ?? '', scope === 'todo')}>{busy ? T.exportando : app === 'rekordbox' ? T.exportarRb : app === 'traktor' ? T.exportarTraktor : app === 'serato' ? T.exportarSerato : app === 'engine' ? T.exportarEngine : T.exportarVdj}</ConfirmarBoton>
        <span className="muted small">{T.inteligentes} {NOT_READ[app]}</span>
      </div>
      {djRes && <DjResult r={djRes} />}
      {res && <Resultado r={{ hechos: T.seGuardo(res.file, res.tracks, res.playlists, res.grids, res.cues), fallados: res.skipped.map((s) => ({ rel: s.rel, error: s.reason })), deshacer: 'copias' }} />}

      <h4>{T.h7(APPS.find((a) => a.key === app)?.label ?? '')}</h4>
      {app !== 'rekordbox' ? <DjGuide app={app} /> : (<>
      <ol className="guide">
        <li><Rico texto={T.g1} /></li>
        <li><Rico texto={T.g2} partes={{ xml: <code>rekordbox.xml</code> }} /></li>
        <li><Rico texto={T.g3} /></li>
        <li><Rico texto={T.g4} /></li>
        <li>{T.g5}</li>
        <li>{T.g6}</li>
        <li>{T.g7}</li>
      </ol>
      <p className="muted small"><Rico texto={T.avisoMover} /></p>
      </>)}

      <h4>{T.h1}</h4>
      <div className="row">
        <select value={device} onChange={(e) => setDevice(e.target.value)}>{devices.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
        <span className="muted small">{dev?.note} {T.orientativo}</span>
      </div>
      {compat && (
        <div className="callout">
          <Rico texto={T.sonaran} partes={{ ok: <b>{n(compat.ok)}</b>, mal: <b className={compat.issues.length ? 'doubt' : ''}>{n(compat.issues.length)}</b> }} />
          {grouped.map(([reason, c]) => <div key={reason} className="small">{T.renglon(c, reason)}</div>)}
          {compat.issues.length > 0 && (
            <div className="row" style={{ marginTop: 8 }}>
              <Boton variant="ghost" size="sm" onClick={makePlaylist}>{T.crearPlaylist(compat.issues.length)}</Boton>
              <span className="muted small">{T.despuesPendrive}</span>
            </div>
          )}
        </div>
      )}

      <h4>{T.h2}</h4>
      <ConvertirFormatos dj onPlaylistsChanged={onPlaylistsChanged} />

      <h4>{T.h3}</h4>
      <TraerSection onPlaylistsChanged={onPlaylistsChanged} onGo={onGo} openXml={openXml} />

      {/* la grilla tiene su pantalla en Herramientas (GrillaPagina.tsx): al fondo de esta quedaba escondida (el autor, 16/12) */}
      <h4>{T.h5} <Info tip={TIPS.grilla} /></h4>
      <p className="small">{T.grillaAparte} <Boton size="sm" variant="ghost" onClick={() => onGo('grilla')}>{T.abrirGrilla}</Boton></p>

    </div>
  )
}
