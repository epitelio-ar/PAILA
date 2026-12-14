// La barra de arriba a la derecha: el escaneo o el análisis en curso (avance, Pausar, Detener; la pantalla Análisis se sacó: M1)
// y, quieta, Escanear. El análisis que arrancó solo, en segundo plano, se dice así; y si quedaron temas sin analizar esperando
// (a batería, PAILA ocupada, apagado en Configuración o detenido), lo dice en chico, con «Analizar» cuando no va a arrancar solo.
import type { ScanStatus } from '@paila/shared/types'
import { Barra, Boton, Info } from '@paila/diseno'
import { cant, fechaHora, textos } from '@paila/shared/idioma'
import { T as TA } from './App.textos'
import { faltaText, type Eta } from './eta'
import { n } from './format'
import { pasada, textoPausa } from './pausa'
import { useAnalisisSolo } from './analisisSolo'
import { avisarError } from './toast'

const T = textos({
  segundoPlano: { es: 'Analizando en segundo plano', en: 'Analyzing in the background' },
  segundoPlanoTip: {
    es: 'PAILA analiza sola los temas nuevos o sin analizar (calidad, BPM, tono…), de a poco y con prioridad baja para no trabar la compu; si la dejás quieta, va más rápido. A batería se pausa y sigue al enchufar. Solo lee tus archivos, no los cambia. Lo podés pausar acá o apagar en Configuración → Análisis.',
    en: 'PAILA analyzes new or not yet analyzed tracks by itself (quality, BPM, key…), little by little and at low priority so the computer doesn\'t freeze; if you leave it alone, it goes faster. On battery it pauses and continues when you plug in. It only reads your files, it doesn\'t change them. You can pause it here or turn it off in Settings → Analysis.',
  },
  sinAnalizar: { es: (k: number) => `${cant(k, 'tema', 'temas')} sin analizar`, en: (k: number) => `${cant(k, 'track', 'tracks')} not analyzed` },
  alEnchufar: { es: 'se analizan al enchufar la notebook', en: 'they get analyzed when you plug in the laptop' },
  alTerminar: { es: 'se analizan cuando PAILA termine lo que está haciendo', en: 'they get analyzed when PAILA finishes what it is doing' },
  analizar: { es: 'Analizar', en: 'Analyze' },
  analizarTip: {
    es: 'Analiza ahora lo que falta (calidad, BPM, tono…), al ritmo elegido en Configuración → Análisis. Solo lee tus archivos.',
    en: 'Analyzes what is missing now (quality, BPM, key…), at the pace chosen in Settings → Analysis. It only reads your files.',
  },
})

export default function BarraAnalisis({ s, eta, onEscanear }: { s: ScanStatus; eta: Eta; onEscanear: () => void }) {
  const [solo] = useAnalisisSolo()
  const pct = s.toProbe ? Math.round((s.probed * 100) / s.toProbe) : 0
  if (s.running) {
    const enSegundoPlano = s.job === 'analysis' && !!s.solo && !s.paused
    return (
      <div className={`scanbox${s.solo ? ' scanbox-solo' : ''}`}>
        <div className="scan-text">
          <b title={s.paused ? `${pasada(s)}${s.heldBy ? `. ${TA.pausaSigue}` : ''}` : enSegundoPlano ? s.phase : undefined}>{s.paused ? textoPausa(s) : enSegundoPlano ? T.segundoPlano : s.phase}</b>
          <span className="muted small">
            {s.toProbe ? `${TA.avance(n(s.probed), n(s.toProbe), pct)}${s.paused ? '' : ` · ${faltaText(eta.minutes, eta.doubtful)}`}` : `${TA.encontrados(s.found)}${s.current ? TA.mirando(s.current.split(/[\\/]/).slice(-2).join('/')) : ''}`}
          </span>
        </div>
        {s.solo && <Info tip={T.segundoPlanoTip} />}
        <Barra value={pct} />
        {s.paused
          ? <Boton onClick={() => window.paila.scanResume()}>{TA.seguir}</Boton>
          : <Boton variant="ghost" onClick={() => window.paila.scanPause()}>{TA.pausar}</Boton>}
        <Boton variant="ghost" disabled={s.stopping} onClick={() => window.paila.scanCancel()}>{s.stopping ? TA.deteniendo : TA.detener}</Boton>
      </div>
    )
  }
  // quieta: si quedaron temas esperando, eso (en chico) en vez de cómo terminó lo último
  const espera = solo && solo.pendientes > 0 ? solo.espera : null
  return (
    <div className="scanbox">
      {espera
        ? <span className="muted small">{T.sinAnalizar(solo!.pendientes)}{espera === 'bateria' ? ` · ${T.alEnchufar}` : espera === 'ocupada' ? ` · ${T.alTerminar}` : ''}</span>
        : <span className="muted small" title={s.finishedAt ? fechaHora(s.finishedAt) : ''}>{s.phase}</span>}
      {(espera === 'apagado' || espera === 'detenido') && <Boton variant="ghost" size="sm" onClick={() => { void window.paila.analisisSoloAhora().catch(avisarError) }} title={T.analizarTip}>{T.analizar}</Boton>}
      <Boton variant="ghost" size="sm" onClick={onEscanear} title={TA.escanearTip}>{TA.escanear}</Boton><Info tip={TA.escanearTip} />
    </div>
  )
}
