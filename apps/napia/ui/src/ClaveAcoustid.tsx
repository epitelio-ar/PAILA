// NAPIA, «Comparar por el sonido»: la clave personal de AcoustID. NAPIA compara la huella de lo que baja con el tema pedido
// (electron/huellas.ts) y, desde el 1/1/2027, AcoustID pide también la clave de cada persona (gratis, con su cuenta). Sin ella
// NAPIA baja igual, solo que no confirma por el sonido. Solo se muestra si NAPIA trae la clave de aplicación; con la clave ya
// cargada queda en una línea (pendiente D209b, 14/12/2026).
import { useEffect, useState } from 'react'
import { Aviso, Boton, Campo, Info } from '@paila/diseno'
import type { EstadoClaveAcoustid } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'

const T = textos({
  titulo: { es: 'Comparar por el sonido', en: 'Compare by sound' },
  tip: {
    es: 'NAPIA escucha lo que baja y le pregunta a AcoustID (una base libre de huellas de sonido) si de verdad es el tema que pediste. Solo manda la huella, nunca el audio.',
    en: 'NAPIA listens to what it downloads and asks AcoustID (a free sound-fingerprint database) whether it really is the track you asked for. It only sends the fingerprint, never the audio.',
  },
  pronto: {
    es: 'Desde el 1 de enero de 2027, AcoustID pide además tu clave personal (gratis). Sin ella NAPIA baja igual, pero no puede confirmar por el sonido.',
    en: 'From January 1, 2027, AcoustID also asks for your personal key (free). Without it NAPIA still downloads, but cannot confirm by sound.',
  },
  ya: {
    es: 'AcoustID ahora pide tu clave personal (gratis). Sin ella NAPIA baja igual, pero no confirma por el sonido.',
    en: 'AcoustID now asks for your personal key (free). Without it NAPIA still downloads, but does not confirm by sound.',
  },
  sacar: { es: 'Sacar mi clave (gratis)', en: 'Get my key (free)' },
  sacarTip: {
    es: 'Se abre acoustid.org/api-key: entrás con tu cuenta (o creás una, gratis), copiás la clave y la pegás acá.',
    en: 'acoustid.org/api-key opens: sign in with your account (or create one, free), copy the key and paste it here.',
  },
  campo: { es: 'Tu clave personal de AcoustID', en: 'Your personal AcoustID key' },
  guardar: { es: 'Guardar', en: 'Save' },
  cargada: { es: 'Tu clave de AcoustID está cargada.', en: 'Your AcoustID key is saved.' },
  cargadaTip: { es: 'Se guarda cifrada con tu cuenta de la compu. NAPIA nunca la muestra.', en: 'It is saved encrypted with your computer account. NAPIA never shows it.' },
  cambiar: { es: 'Cambiar', en: 'Change' },
  quitar: { es: 'Quitar', en: 'Remove' },
  formato: { es: 'Esa no parece la clave: son unas 10 letras y números, sin espacios.', en: 'That does not look like the key: it is about 10 letters and numbers, no spaces.' },
  noAcepta: { es: 'AcoustID no aceptó esa clave: copiala de nuevo de acoustid.org/api-key.', en: 'AcoustID did not accept that key: copy it again from acoustid.org/api-key.' },
  sinInternet: { es: 'Se guardó, pero no se pudo probar (no hay internet). Se prueba sola la próxima vez que NAPIA compare.', en: 'It was saved, but could not be tested (no internet). It gets tested on its own next time NAPIA compares.' },
})

export function ClaveAcoustid({ disabled }: { disabled?: boolean }) {
  const [e, setE] = useState<EstadoClaveAcoustid | null>(null)
  const [texto, setTexto] = useState('')
  const [editando, setEditando] = useState(false)
  const [aviso, setAviso] = useState<'formato' | 'noAcepta' | 'sinInternet' | null>(null)
  const [ocupado, setOcupado] = useState(false)
  useEffect(() => { void window.napia.claveAcoustid().then(setE).catch(() => {}) }, [])
  if (!e?.hayDeFabrica) return null
  const guardar = async (v: string | null) => {
    setOcupado(true); setAviso(null)
    try {
      const r = await window.napia.ponerClaveAcoustid(v)
      setE(r)
      if (r.error) setAviso(r.error)
      if (r.ok || v == null) { setTexto(''); setEditando(false) }
    } finally { setOcupado(false) }
  }

  if (e.propia && !editando) {
    return (
      <p className="small muted" style={{ margin: 'var(--sp-3) 0 0' }}>
        {T.cargada}<Info tip={T.cargadaTip} />{' '}
        <button className="link small" disabled={disabled || ocupado} onClick={() => setEditando(true)}>{T.cambiar}</button>{' · '}
        <button className="link small" disabled={disabled || ocupado} onClick={() => void guardar(null)}>{T.quitar}</button>
        {aviso === 'sinInternet' && <><br />{T.sinInternet}</>}
      </p>
    )
  }
  return (
    <section style={{ marginTop: 'var(--sp-4)' }}>
      <h3 className="small" style={{ margin: 0 }}>{T.titulo}<Info tip={T.tip} /></h3>
      {e.falta && <p className="small muted" style={{ margin: 'var(--sp-1) 0 var(--sp-2)' }}>{e.falta === 'ya' ? T.ya : T.pronto}</p>}
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
        <Campo label={T.campo}>
          <input type="text" value={texto} disabled={disabled || ocupado} spellCheck={false} autoComplete="off" onChange={(x) => setTexto(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && texto.trim()) void guardar(texto) }} style={{ width: 180 }} />
        </Campo>
        <Boton size="sm" disabled={disabled || ocupado || !texto.trim()} onClick={() => void guardar(texto)}>{T.guardar}</Boton>
        <span className="row" style={{ gap: 'var(--sp-1)' }}><Boton size="sm" variant="ghost" onClick={() => void window.napia.abrirPaginaAcoustid()}>{T.sacar}</Boton><Info tip={T.sacarTip} /></span>
      </div>
      {aviso && aviso !== 'sinInternet' && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T[aviso]}</Aviso>}
    </section>
  )
}
