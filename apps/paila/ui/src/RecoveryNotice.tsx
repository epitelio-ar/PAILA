// Aviso en Inicio cuando PAILA se cortó la vez anterior en medio de una operación (luz, cuelgue, cierre forzado):
// qué encontró a medias al abrir y qué hizo con cada cosa (ver core/recovery.ts).
import { useEffect, useState } from 'react'
import type { RecoveryItem, RecoveryReport } from '@paila/shared/types'
import { Boton } from '@paila/diseno'
import { toast } from './toast'
import { textos, tr } from '@paila/shared/idioma'

const T = textos({
  titulo: { es: 'La última vez PAILA se cerró de golpe', en: 'PAILA closed suddenly last time' },
  explica: { es: 'Puede haber sido un corte de luz, un cuelgue o un cierre forzado. PAILA anota cada paso antes de tocar un archivo, así que al abrir revisó lo que había quedado a medias', en: 'It may have been a power cut, a crash or a forced close. PAILA writes down every step before touching a file, so when it opened it checked what had been left half done' },
  enOrden: { es: ' y lo dejó en orden: no se perdió nada', en: " and put it back in order: nothing was lost" },
  entendido: { es: 'Entendido', en: 'Got it' },
  dejar: { es: 'Dejar para revisar', en: 'Leave it to review' },
  dejarAyuda: { es: 'PAILA no prueba más con esto y te dice dónde quedó cada archivo. No borra ni mueve nada.', en: "PAILA stops trying with this one and tells you where each file is. It doesn't delete or move anything." },
  probar: { es: 'Probar de nuevo', en: 'Try again' },
  sigue: { es: 'Todavía no se pudo. PAILA vuelve a probar sola un rato más.', en: "It couldn't be done yet. PAILA will keep trying on its own for a while longer." },
})

const RESULT: Record<RecoveryItem['result'], { label: string; pill: string; help: string }> = {
  completado: { label: tr({ es: 'Terminado', en: 'Finished' }), pill: 'pill-green', help: tr({ es: 'Ya se había hecho: faltaba anotarlo en PAILA y se anotó.', en: 'It was already done: PAILA just had to note it down, and it did.' }) },
  'no-hecho': { label: tr({ es: 'No se hizo', en: 'Not done' }), pill: 'pill-blue', help: tr({ es: 'No se llegó a tocar: quedó como estaba.', en: "It was never touched: it's as it was." }) },
  'vuelto-atras': { label: tr({ es: 'Vuelto atrás', en: 'Rolled back' }), pill: 'pill-blue', help: tr({ es: 'Había quedado a medias: volvió a como estaba antes.', en: 'It was left half done: it went back to how it was before.' }) },
  revisar: { label: tr({ es: 'Para revisar', en: 'To review' }), pill: 'pill-amber', help: tr({ es: 'PAILA no lo pudo resolver solo: leé qué mirar.', en: "PAILA couldn't sort it out by itself: read what to look at." }) },
  pendiente: { label: tr({ es: 'Falta el disco', en: 'Disk missing' }), pill: 'pill-amber', help: tr({ es: 'Está en un disco que no está conectado: cuando lo conectes, PAILA lo revisa sola (no hace falta cerrarla).', en: "It's on a disk that isn't connected: when you connect it, PAILA checks it on its own (no need to close it)." }) },
  'sin-terminar': { label: tr({ es: 'Sin terminar', en: 'Not finished' }), pill: 'pill-amber', help: tr({ es: 'PAILA no lo pudo terminar todavía: vuelve a probar sola.', en: "PAILA hasn't been able to finish it yet: it keeps trying on its own." }) },
  dejado: { label: tr({ es: 'Sin terminar', en: 'Not finished' }), pill: 'pill-amber', help: tr({ es: 'PAILA probó muchas veces y ya no prueba cada rato. Lo que quedó a medias sigue anotado y cuidado.', en: 'PAILA tried many times and is no longer trying every so often. What was left half done is still noted down and protected.' }) },
}

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export default function RecoveryNotice() {
  const [rep, setRep] = useState<RecoveryReport | null>(null)
  const [probando, setProbando] = useState(false)
  useEffect(() => { window.paila.recovery().then(setRep).catch(() => {}) }, [])
  useEffect(() => window.paila.onRecovery((r) => setRep(r)), []) // volvió un disco con la app abierta, o no se pudo terminar algo
  // se fue o volvió un disco: lo que falta terminar ahí cambia de motivo en el momento
  useEffect(() => window.paila.onRoots(() => { window.paila.recovery().then(setRep).catch(() => {}) }), [])
  if (!rep?.items.length) return null
  const abierto = (i: RecoveryItem) => i.result === 'pendiente' || i.result === 'sin-terminar' || i.result === 'dejado'
  const resueltos = rep.items.filter((i) => !abierto(i))
  const enOrden = resueltos.length > 0 && resueltos.every((i) => i.result !== 'revisar')
  const trabado = (r: RecoveryReport) => r.items.some((i) => i.result === 'sin-terminar' || i.result === 'dejado')
  const probar = async () => {
    setProbando(true)
    try { const r = await window.paila.recoveryRetry(); setRep(r); if (trabado(r)) toast(T.sigue, 'error') } catch (e) { toast(clean(e), 'error') } finally { setProbando(false) }
  }
  const dejar = (id: number) => window.paila.recoveryLeave(id).then(setRep).catch((e: unknown) => toast(clean(e), 'error'))
  return (
    <section className="callout recovery">
      <h3>{T.titulo}</h3>
      <p className="muted">
        {T.explica}{enOrden ? T.enOrden : ''}.
      </p>
      <ul className="recovery-list">
        {rep.items.map((i) => (
          <li key={i.id}>
            <span className={`pill ${RESULT[i.result].pill}`} title={RESULT[i.result].help}>{RESULT[i.result].label} ⓘ</span>
            <b>{i.op}:</b> {i.message}
            {abierto(i) && <> <Boton variant="ghost" size="sm" disabled={probando} title={T.dejarAyuda} onClick={() => dejar(i.id)}>{T.dejar}</Boton></>}
          </li>
        ))}
      </ul>
      {trabado(rep) && <Boton size="sm" disabled={probando} onClick={probar}>{T.probar}</Boton>}
      {resueltos.length > 0 && <Boton variant="ghost" size="sm" onClick={() => window.paila.recoverySeen(resueltos.map((i) => i.id)).then(setRep)}>{T.entendido}</Boton>}
    </section>
  )
}
