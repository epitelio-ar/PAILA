// El análisis de lo nuevo en segundo plano (electron/analisis-solo.ts) en la pantalla: cómo está (para la barra de arriba) y la
// opción de Configuración para apagarlo (prendido de fábrica). Al lado, la revisión de los FLAC por dentro de noche
// (electron/flac-noche.ts, V24e): prendida de fábrica, con cuántos van y «Revisar ahora».
import { useEffect, useState } from 'react'
import type { EstadoAnalisisSolo, EstadoFlacNoche } from '@paila/shared/types'
import { Boton, Casilla } from '@paila/diseno'
import { cant, num as n, textos } from '@paila/shared/idioma'
import { useJob } from './jobs'
import { avisarError } from './toast'

export const T = textos({
  opcion: { es: 'Analizar solos los temas nuevos', en: 'Analyze new tracks on their own' },
  opcionDetalle: {
    es: 'Cuando llega música nueva, PAILA la analiza sola (calidad, BPM, tono y lo demás) en segundo plano, de a poco, sin que se lo pidas.',
    en: 'When new music arrives, PAILA analyzes it by itself (quality, BPM, key and the rest) in the background, little by little, without you asking.',
  },
  opcionTip: {
    es: 'Va con prioridad baja y pocos núcleos (los «motores» del procesador) mientras usás la compu, y más rápido si la dejás quieta. Espera si PAILA está cambiando archivos o separando una voz, y a batería no arranca: sigue al enchufar la notebook. Solo lee tus archivos; lo que averigua queda en la base de PAILA. Apagado, lo nuevo se analiza cuando tocás Escanear o «Analizar» arriba.',
    en: 'It runs at low priority and with few cores (the "engines" of the processor) while you use the computer, and faster if you leave it alone. It waits if PAILA is changing files or separating vocals, and on battery it does not start: it continues when you plug in the laptop. It only reads your files; what it finds out stays in PAILA\'s database. When it\'s off, new music gets analyzed when you press Scan or "Analyze" at the top.',
  },
  flac: { es: 'Revisar de noche que los FLAC estén sanos por dentro', en: 'Check at night that FLAC files are intact inside' },
  flacDetalle: {
    es: 'Cada FLAC trae guardada una «suma» de su sonido. De noche, con la compu quieta y enchufada, PAILA escucha cada FLAC entero y se fija que la suma coincida: si un disco empieza a fallar, el tema dañado aparece en «Dañados» aunque todavía se abra.',
    en: 'Every FLAC file stores a "checksum" of its sound. At night, with the computer idle and plugged in, PAILA listens to each FLAC all the way through and checks that the checksum matches: if a drive starts failing, the damaged track shows up in "Damaged" even if it still opens.',
  },
  flacTip: {
    es: 'De la 1 a las 7, si PAILA está abierta, la compu lleva 5 minutos sin que la toques, está enchufada y PAILA no está haciendo otra cosa. Para apenas tocás la compu. Va de a un tema, con prioridad baja, y solo lee: no cambia nada. Cada FLAC se vuelve a revisar una vez por mes, o si cambió.',
    en: 'From 1 to 7 am, if PAILA is open, the computer has been untouched for 5 minutes, it is plugged in and PAILA is not doing anything else. It stops as soon as you touch the computer. It goes one track at a time, at low priority, and only reads: it changes nothing. Each FLAC is checked again once a month, or if it changed.',
  },
  flacVan: {
    es: (rev: number, total: number) => `Revisados ${n(rev)} de ${cant(total, 'FLAC', 'FLAC')}`,
    en: (rev: number, total: number) => `${n(rev)} of ${cant(total, 'FLAC file', 'FLAC files')} checked`,
  },
  flacMal: { es: (m: number) => `${cant(m, 'dañado', 'dañados')} (en «Dañados»)`, en: (m: number) => `${n(m)} damaged (in “Damaged”)` },
  flacSinSuma: { es: (s: number) => `${n(s)} sin suma guardada (no se pueden comprobar)`, en: (s: number) => `${n(s)} without a stored checksum (can’t be checked)` },
  flacAhora: { es: 'Revisar ahora', en: 'Check now' },
  flacFrenar: { es: 'Frenar', en: 'Stop' },
})

/** Configuración → Análisis y sonido: «Revisar de noche que los FLAC estén sanos por dentro», con cuántos van. Sin FLAC, no aparece. */
export function OpcionFlacNoche() {
  const [e, setE] = useState<EstadoFlacNoche | null>(null)
  const corre = useJob('flac')?.running
  useEffect(() => { window.paila.flacNoche().then(setE).catch(() => null) }, [corre])
  if (!e || !e.flac) return null
  const partes = [T.flacVan(e.revisados, e.flac), e.mal ? T.flacMal(e.mal) : '', e.sinSuma ? T.flacSinSuma(e.sinSuma) : ''].filter(Boolean)
  return <>
    <Casilla checked={e.prendido} onChange={(on) => { void window.paila.flacNochePrender(on).then(setE).catch(avisarError) }}
      label={T.flac} detail={T.flacDetalle} info={T.flacTip} />
    <p className="muted small" style={{ margin: '0 0 var(--sp-2) var(--sp-5)' }}>
      {partes.join(' · ')}{' '}
      {e.corriendo
        ? <Boton variant="ghost" size="sm" onClick={() => { void window.paila.flacNocheFrenar().then(setE).catch(avisarError) }}>{T.flacFrenar}</Boton>
        : e.faltan > 0 && <Boton variant="ghost" size="sm" onClick={() => { void window.paila.flacNocheAhora().then(setE).catch(avisarError) }}>{T.flacAhora}</Boton>}
    </p>
  </>
}

/** Cómo está el análisis de lo nuevo, al día (la app avisa cuando cambia). */
export function useAnalisisSolo(): [EstadoAnalisisSolo | null, (e: EstadoAnalisisSolo) => void] {
  const [e, setE] = useState<EstadoAnalisisSolo | null>(null)
  useEffect(() => {
    let vivo = true
    window.paila.analisisSolo().then((x) => { if (vivo) setE(x) }).catch(() => null)
    const off = window.paila.onAnalisisSolo(setE)
    return () => { vivo = false; off() }
  }, [])
  return [e, setE]
}

/** Configuración → Análisis y sonido: «Analizar solos los temas nuevos». */
export function OpcionAnalisisSolo() {
  const [e, setE] = useAnalisisSolo()
  return <Casilla checked={e?.prendido ?? true} onChange={(on) => { void window.paila.analisisSoloPrender(on).then(setE).catch(avisarError) }}
    label={T.opcion} detail={T.opcionDetalle} info={T.opcionTip} />
}
