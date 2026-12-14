// La franja «Desde internet» (D189, 13/12): internet no es una pantalla, es de dónde sale el dato. Nombres y tags, «Disco, año y
// pista» y Géneros la llevan arriba, con la misma forma: de dónde sale, cuánto falta, el botón para buscar (o seguir), el avance
// mientras busca (cuántos van, el ritmo, Cancelar) y, al terminar, lo encontrado se revisa en la misma pantalla, abajo.
import type { ReactNode } from 'react'
import { Boton, Caja, Info } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'
import type { JobState } from '@paila/shared/types'
import { JobPanel } from './jobs'
import { n } from './format'

const T = textos({
  desde: { es: 'Desde internet', en: 'From the internet' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  reintentar: { es: (k: string) => `Reintentar los ${k} con error`, en: (k: string) => `Try the ${k} with errors again` },
  claves: { es: 'Claves de internet', en: 'Internet keys' },
})

/** Una fuente (MusicBrainz, Deezer…): `falta` = le queda algo por buscar, `listo` = terminó, `apagada` = sin clave o apagada. */
export interface FuenteFranja { nombre: string; texto: string; como: 'falta' | 'listo' | 'apagada'; tip: string }
const PILDORA: Record<FuenteFranja['como'], string> = { falta: 'pill pill-blue', listo: 'pill pill-green', apagada: 'pill' }

export function FranjaInternet({ id, que, info, job, jobKey, unidad, resumen, fuentes, buscar, errores, onReintentar, onClaves, children }: {
  /** El ancla de la franja (para llevar la vista hasta acá desde un «buscarlos» de más abajo). */
  id?: string
  /** Qué se busca: «Nombres oficiales», «Disco, año y pista», «Géneros». */
  que: string
  /** Qué se manda y qué trae (el ⓘ del título). */
  info: string
  job: JobState | undefined
  jobKey: string
  /** Lo que cuenta el avance: «búsquedas», «temas». */
  unidad: string
  /** El renglón de cuánto hay, cuánto se buscó y cuánto falta (cuando no está buscando). */
  resumen: ReactNode
  fuentes: FuenteFranja[]
  buscar: { texto: string; deshabilitado: boolean; onClick: () => void }
  errores?: number
  onReintentar?: () => void
  onClaves?: () => void
  /** Lo encontrado, con su botón para verlo abajo, en el mismo renglón que buscar (así se ve sin bajar en una notebook): con eso, el botón de buscar queda neutro (uno solo lleno por pantalla). */
  children?: ReactNode
}) {
  const busca = !!job?.running
  return (
    <Caja id={id} className="franja-internet" pad head={<><b>{T.desde} · {que}</b> <Info tip={info} /></>}>
      {!busca && <div className="small">{resumen}</div>}
      {fuentes.length > 0 && (
        <div className="names-src">
          {fuentes.map((f) => <span key={f.nombre} className={PILDORA[f.como]} style={{ marginLeft: 0 }} title={f.tip}>{f.nombre}: {f.texto}</span>)}
        </div>
      )}
      {job && <JobPanel job={job} unit={unidad} onDismiss={() => window.paila.dismissJob(jobKey)}>{busca && <Boton variant="ghost" size="sm" disabled={job.cancelling} onClick={() => window.paila.cancelJob(jobKey)}>{T.cancelar}</Boton>}</JobPanel>}
      <div className="row">
        <Boton variant={children ? 'ghost' : undefined} disabled={busca || buscar.deshabilitado} onClick={buscar.onClick}>{buscar.texto}</Boton>
        {!!errores && onReintentar && <Boton variant="ghost" disabled={busca} onClick={onReintentar}>{T.reintentar(n(errores))}</Boton>}
        {children}
        {onClaves && <button className="link small push-right" onClick={onClaves}>{T.claves}</button>}
      </div>
    </Caja>
  )
}
