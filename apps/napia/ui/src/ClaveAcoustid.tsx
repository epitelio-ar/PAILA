// NAPIA, «Comparar por el sonido» (Ajustes › Avanzado): un renglón chico, nunca un recuadro en la pantalla principal (el autor,
// 14/12: «es raro e incómodo ahí»). NAPIA compara la huella de lo que baja con el tema pedido (electron/huellas.ts) y usa sola las
// claves de AcoustID que ya tiene PAILA; solo si no hay ninguna personal (desde el 1/1/2027 AcoustID la pide) se puede cargar acá,
// al desplegar. Sin ella NAPIA baja igual, solo que no confirma por el sonido. El valor de la clave nunca se muestra.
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
  sacar: { es: 'Sacar mi clave (gratis)', en: 'Get my key (free)' },
  sacarTip: {
    es: 'Se abre acoustid.org/api-key: entrás con tu cuenta (o creás una, gratis), copiás la clave y la pegás acá.',
    en: 'acoustid.org/api-key opens: sign in with your account (or create one, free), copy the key and paste it here.',
  },
  campo: { es: 'Tu clave personal de AcoustID', en: 'Your personal AcoustID key' },
  guardar: { es: 'Guardar', en: 'Save' },
  cargada: { es: 'Tu clave de AcoustID está cargada.', en: 'Your AcoustID key is saved.' },
  cargadaTip: { es: 'Se guarda cifrada con tu cuenta de la compu. NAPIA nunca la muestra.', en: 'It is saved encrypted with your computer account. NAPIA never shows it.' },
  sinGuardar: {
    es: 'En esta compu no se pudo cifrar, así que no se guardó: vale hasta que cierres NAPIA y la próxima vez hay que cargarla de nuevo.',
    en: 'On this computer it could not be encrypted, so it was not saved: it lasts until you close NAPIA and next time you have to enter it again.',
  },
  cambiar: { es: 'Cambiar', en: 'Change' },
  conPaila: { es: 'Con la clave de PAILA.', en: "With PAILA's key." },
  conPailaTip: { es: 'NAPIA usa sola la clave personal de AcoustID que ya cargaste en PAILA: no hace falta nada más.', en: 'NAPIA uses on its own the personal AcoustID key you already added in PAILA: nothing else is needed.' },
  anda: { es: 'Anda.', en: 'Working.' },
  noDisponible: { es: 'No disponible en esta copia: NAPIA baja igual, sin confirmar por el sonido.', en: 'Not available in this copy: NAPIA still downloads, without confirming by sound.' },
  faltaCorta: { es: 'Falta tu clave personal (gratis): NAPIA baja igual, sin confirmar por el sonido.', en: 'Your personal key (free) is missing: NAPIA still downloads, without confirming by sound.' },
  cargar: { es: 'Cargarla', en: 'Add it' },
  quitar: { es: 'Quitar', en: 'Remove' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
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
  if (!e) return null
  const guardar = async (v: string | null) => {
    setOcupado(true); setAviso(null)
    try {
      const r = await window.napia.ponerClaveAcoustid(v)
      setE(r)
      if (r.error) setAviso(r.error)
      if (r.ok || v == null) { setTexto(''); setEditando(false) }
    } finally { setOcupado(false) }
  }
  const estado = !e.hayDeFabrica ? T.noDisponible : e.propia ? T.cargada : e.dePaila ? T.conPaila : e.falta ? T.faltaCorta : T.anda
  return (
    <div className="ajuste-renglon">
      <span><b>{T.titulo}</b><Info tip={T.tip} /> <span className="muted">{estado}</span>{e.dePaila && !e.propia && <Info tip={T.conPailaTip} />}{e.propia && !e.sinGuardar && <Info tip={T.cargadaTip} />}
        {e.hayDeFabrica && !editando && (e.propia || (e.falta && !e.dePaila)) && <>{' '}<button className="link small" disabled={disabled || ocupado} onClick={() => setEditando(true)}>{e.propia ? T.cambiar : T.cargar}</button></>}
        {e.propia && !editando && <>{' · '}<button className="link small" disabled={disabled || ocupado} onClick={() => void guardar(null)}>{T.quitar}</button></>}
      </span>
      {e.propia && e.sinGuardar && <p className="small muted" style={{ margin: 'var(--sp-1) 0 0' }}>{T.sinGuardar}</p>}
      {aviso === 'sinInternet' && <p className="small muted" style={{ margin: 'var(--sp-1) 0 0' }}>{T.sinInternet}</p>}
      {editando && (
        <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end', marginTop: 'var(--sp-2)' }}>
          <Campo label={T.campo}>
            <input type="text" value={texto} disabled={disabled || ocupado} spellCheck={false} autoComplete="off" onChange={(x) => setTexto(x.target.value)} onKeyDown={(x) => { if (x.key === 'Enter' && texto.trim()) void guardar(texto) }} style={{ width: 180 }} />
          </Campo>
          <Boton size="sm" disabled={disabled || ocupado || !texto.trim()} onClick={() => void guardar(texto)}>{T.guardar}</Boton>
          <span className="row" style={{ gap: 'var(--sp-1)' }}><Boton size="sm" variant="ghost" onClick={() => void window.napia.abrirPaginaAcoustid()}>{T.sacar}</Boton><Info tip={T.sacarTip} /></span>
          <Boton size="sm" variant="ghost" onClick={() => { setEditando(false); setTexto('') }}>{T.cancelar}</Boton>
        </div>
      )}
      {aviso && aviso !== 'sinInternet' && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T[aviso]}</Aviso>}
    </div>
  )
}
