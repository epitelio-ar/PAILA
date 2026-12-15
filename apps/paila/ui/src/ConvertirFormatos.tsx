// Convertir lo que casi ningún programa lee (WMA, OGG, Opus, WebM) a MP3 320 o FLAC, conservando tags, tapa, nombre y playlists
// (el original va a la Papelera, con deshacer). Lo usan Programas de DJ (`dj`) y Espacio → Formatos (el autor, 05/12: no es solo de DJ).
import { useEffect, useMemo, useState } from 'react'
import type { DjTarget, Unreadable } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'
import { bytes, n } from './format'
import { JobPanel, useJob } from './jobs'
import { Boton, Rico, Cargando } from '@paila/diseno'
import { T } from './Rekordbox.textos'
import { ConfirmarBoton, Resultado, type ResultadoTanda } from './Confirmar'

const C = textos({
  ninguno: { es: 'Ninguno: toda tu Música está en formatos que lee cualquier programa.', en: 'None: all your Music is in formats any program can read.' },
  convIntro: {
    es: 'Muchos programas, celulares, autos y equipos no los leen, y PAILA no les puede escribir tags. Se convierten **conservando tags, tapa, nombre y playlists**; el original va a la Papelera (Reemplazos), así que se puede deshacer.',
    en: 'Many programs, phones, cars and players can\'t read them, and PAILA can\'t write tags to them. They are converted **keeping tags, cover art, name and playlists**; the original goes to the Trash (Replacements), so it can be undone.',
  },
  mp3: {
    es: '**MP3 320** (recomendado): lo lee cualquier cosa. Pasar de un formato con pérdida a otro pierde un poquito más, casi nada a 320.',
    en: '**MP3 320** (recommended): anything can play it. Going from one lossy format to another loses a little more, almost nothing at 320.',
  },
  flac: {
    es: '**FLAC**: no se pierde nada más, pero ocupa unas 5 veces más y la calidad sigue siendo la del original.',
    en: '**FLAC**: nothing more is lost, but it takes about 5 times the space and the quality stays the same as the original.',
  },
})

export function ConvertirFormatos({ dj = false, onPlaylistsChanged }: { dj?: boolean; onPlaylistsChanged: () => void }) {
  const [unread, setUnread] = useState<Unreadable[] | null>(null)
  const [target, setTarget] = useState<DjTarget>('mp3')
  const [convRes, setConvRes] = useState<ResultadoTanda | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const convJob = useJob('djconvert')
  // la lista se vuelve a pedir cuando termina una conversión
  useEffect(() => { if (!convJob?.running) window.paila.djUnreadable().then(setUnread).catch(() => setUnread([])) }, [convJob?.running])
  const byFormat = useMemo(() => {
    const m = new Map<string, number>()
    for (const u of unread ?? []) { const k = u.lossless ? T.wmaSinPerdida : u.ext === 'wma' || u.ext === 'asf' ? 'WMA' : u.codec === 'opus' ? 'Opus' : 'OGG'; m.set(k, (m.get(k) ?? 0) + 1) } // idioma-ok
    return [...m.entries()].sort((a, b) => b[1] - a[1])
  }, [unread])
  const convert = async () => {
    setMsg(null); setConvRes(null)
    try { const r = await window.paila.djConvert(target); setConvRes({ hechos: T.convertidos(r.converted), fallados: r.failed, deshacer: 'historial' }); onPlaylistsChanged() } catch (e) { setMsg((e as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')) }
  }
  return (<>
    {!unread ? <Cargando /> : !unread.length && !convJob ? <p className="muted small">{dj ? T.ninguno : C.ninguno}</p> : (
      <div className="box">
        {/* el botón va en la cabecera de la caja: abajo de las dos opciones, en una notebook con la barra «Para aplicar» arriba,
            quedaba tapado por el reproductor (prueba en su PC del 15/12) */}
        {unread.length > 0 && <div className="box-head" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}><b>{T.nTemas(unread.length)}</b><span className="muted small"> {byFormat.map(([k, c]) => `${n(c)} ${k}`).join(' · ')} · {bytes(unread.reduce((s, u) => s + u.size, 0))}</span>
          {!convJob?.running && <span className="push-right"><ConfirmarBoton onSi={convert} deshacer="historial" pregunta={T.convertirPreg(unread.length, target === 'mp3' ? 'MP3 320' : 'FLAC')} aviso={<span className="small">{T.convertirAviso}</span>}>{T.convertir(unread.length)}</ConfirmarBoton></span>}</div>}
        <div className="box-row" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}>
        {unread.length > 0 && (<>
          <div className="rep-opts">
            <label><input type="radio" checked={target === 'mp3'} onChange={() => setTarget('mp3')} /> <Rico texto={dj ? T.mp3 : C.mp3} /></label>
            <label><input type="radio" checked={target === 'flac'} onChange={() => setTarget('flac')} /> <Rico texto={dj ? T.flac : C.flac} /></label>
          </div>
        </>)}
        {convJob && <JobPanel job={convJob} unit={T.unidad} onDismiss={() => window.paila.dismissJob('djconvert')}>{convJob.running && <Boton variant="ghost" size="sm" disabled={convJob.cancelling} onClick={() => window.paila.cancelJob('djconvert')}>{T.cancelar}</Boton>}</JobPanel>}
        {/* la explicación y la nota van abajo de todo (recorrido del 11/12, capturas del 14/12) */}
        {unread.length > 0 && (<p className="muted small">
          <Rico texto={dj ? T.convIntro : C.convIntro} />
          {unread.some((u) => u.lossless) && <Rico texto={T.convWma} />} {T.convNota}
        </p>)}
        </div>
      </div>
    )}

    {convRes && <Resultado r={convRes} onCerrar={() => setConvRes(null)} />}
    {msg && <p className="doubt small">{msg}</p>}
  </>)
}
