// Configuración, con el modo avanzado (solo Windows): "Probar la placa de video (experimental)". Avisa antes que la pantalla puede
// parpadear unos segundos, separa ~10 s de un tema con el procesador y con la placa (ipc/placa.ts, core/stems/placa.ts) y
// muestra los dos tiempos, si dio lo mismo y el informe para mandar. Separar voz no cambia: sigue con el procesador.
import { useState } from 'react'
import type { PlacaPrueba as Resultado } from '@paila/shared/types'
import { Aviso, Boton, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import { avisarError } from './toast'

const T = textos({
  boton: { es: 'Probar la placa de video (experimental)', en: 'Test the graphics card (experimental)' },
  tip: {
    es: 'PAILA separa la voz con el procesador. Esta prueba mira si tu placa de video lo haría más rápido: separa 10 segundos de un tema de las dos maneras y compara. La primera vez baja lo que haga falta (unos 130 MB si nunca usaste Separar voz). No cambia nada de cómo trabaja PAILA.',
    en: "PAILA separates vocals with the processor. This test checks whether your graphics card would do it faster: it separates 10 seconds of a track both ways and compares. The first time it downloads what it needs (about 130 MB if you never used Separate vocals). It doesn't change how PAILA works.",
  },
  aviso: {
    es: 'En el peor caso, la pantalla puede parpadear o quedar en negro unos segundos mientras Windows reinicia el controlador de la placa. No se pierde nada y PAILA sigue andando.',
    en: "In the worst case, the screen may flicker or go black for a few seconds while Windows restarts the graphics card driver. Nothing is lost and PAILA keeps working.",
  },
  probarIgual: { es: 'Probar igual', en: 'Test anyway' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  probando: { es: 'Probando… (tarda un minuto o dos)', en: 'Testing… (it takes a minute or two)' },
  procesador: { es: 'Procesador', en: 'Processor' },
  placa: { es: 'Placa de video', en: 'Graphics card' },
  fallo: { es: 'no anduvo', en: "didn't work" },
  seg: { es: (s: string) => `${s} s`, en: (s: string) => `${s} s` },
  conviene: { es: 'La placa anduvo y fue más rápida. Mandá el informe a quien te ayuda con PAILA: sirve para decidir si vale la pena usarla.', en: 'The card worked and was faster. Send the report to whoever helps you with PAILA: it helps decide whether using it is worth it.' },
  noConviene: { es: 'La placa anduvo, pero no fue más rápida que el procesador: en esta compu conviene el procesador (es lo que ya usa PAILA).', en: "The card worked, but it wasn't faster than the processor: on this computer the processor is better (it's what PAILA already uses)." },
  distinto: { es: 'La placa dio un resultado distinto al del procesador: no sirve para esto en esta compu.', en: 'The card gave a different result than the processor: it doesn\'t work for this on this computer.' },
  falloTodo: { es: 'La placa no pudo hacerlo en esta compu. PAILA sigue con el procesador, como siempre.', en: "The card couldn't do it on this computer. PAILA keeps using the processor, as always." },
  error: { es: (e: string) => `Qué dijo: ${e}`, en: (e: string) => `What it said: ${e}` },
  mostrar: { es: 'Mostrar el informe', en: 'Show the report' },
  informeTip: { es: 'Un archivo de texto con la placa, el controlador, los tiempos y el error si hubo. No lleva tus temas, tus carpetas ni tu nombre.', en: 'A text file with the card, the driver, the times and the error if there was one. It does not include your tracks, folders or name.' },
})

const num = (x: number) => x.toFixed(1)

export default function PlacaPrueba() {
  const [paso, setPaso] = useState<'nada' | 'preguntando' | 'probando'>('nada')
  const [r, setR] = useState<Resultado | null>(null)
  if (!navigator.userAgent.includes('Windows')) return null
  const probar = async () => {
    setPaso('probando'); setR(null)
    try { setR(await window.paila.placaProbar()) } catch (e) { avisarError(e) } finally { setPaso('nada') }
  }
  const frase = r && { conviene: T.conviene, 'no-conviene': T.noConviene, distinto: T.distinto, fallo: T.falloTodo }[r.veredicto]
  return (
    <div style={{ margin: '4px 0 12px' }}>
      <div className="row">
        <Boton variant="ghost" size="sm" disabled={paso !== 'nada'} loading={paso === 'probando'} onClick={() => setPaso('preguntando')}>{T.boton}</Boton>
        <Info tip={T.tip} />
        {paso === 'probando' && <span className="muted small">{T.probando}</span>}
      </div>
      {paso === 'preguntando' && (
        <Aviso tone="atencion">
          <div>{T.aviso}</div>
          <div className="row" style={{ marginTop: 6 }}>
            <Boton size="sm" onClick={() => void probar()}>{T.probarIgual}</Boton>
            <Boton size="sm" variant="ghost" onClick={() => setPaso('nada')}>{T.cancelar}</Boton>
          </div>
        </Aviso>
      )}
      {r && (
        <Aviso tone={r.veredicto === 'conviene' ? 'ok' : r.veredicto === 'no-conviene' ? 'info' : 'atencion'}>
          <div className="small">
            {T.procesador}: <b>{r.cpu ? T.seg(num(r.cpu.segundos)) : T.fallo}</b> · {T.placa}: <b>{r.placa ? T.seg(num(r.placa.segundos)) : T.fallo}</b>
          </div>
          <div>{frase}</div>
          {r.error && <div className="muted small">{T.error(r.error)}</div>}
          <div className="row" style={{ marginTop: 6 }}>
            <Boton size="sm" variant="ghost" onClick={() => void window.paila.placaMostrar()}>{T.mostrar}</Boton>
            <Info tip={T.informeTip} />
          </div>
        </Aviso>
      )}
    </div>
  )
}
