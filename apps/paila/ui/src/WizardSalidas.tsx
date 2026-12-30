// Primera pantalla: las tres puertas de al lado, para quien no viene a elegir una carpeta. Todavía no tengo música, ya uso PAILA en otra compu
// y solo quiero buscar y bajar (eso es NAPIA). Cada una dice qué va a pasar antes de hacerlo, y se puede volver.
import { Aviso, Boton, Rico } from '@paila/diseno'
import { TraerDeOtraCompu } from './Mudanza'
import Marco from './WizardMarco'
import type { Salida } from './WizardLugares'
import { T } from './Wizard.textos'

interface Props { cual: Salida; error: string; ocupado: boolean; onCrear: () => void; onNapia: () => void; onVolver: () => void }

export default function Salidas({ cual, error, ocupado, onCrear, onNapia, onVolver }: Props) {
  const volver = <button type="button" className="link" disabled={ocupado} onClick={onVolver}>{T.volver}</button>
  const mal = error && <Aviso tone="error">{error}</Aviso>
  if (cual === 'sinMusica') return (
    <Marco titulo={T.sinT}>
      <p className="bajada"><Rico texto={T.sinTxt} /></p>
      {mal}
      <div className="primera-fila"><Boton size="lg" loading={ocupado} onClick={onCrear}>{T.sinBoton}</Boton>{volver}</div>
      <p className="primera-nota">{T.sinPie}</p>
    </Marco>
  )
  if (cual === 'otra') return (
    <Marco titulo={T.otraT}>
      <ol className="primera-pasos"><li>{T.otraPaso1}</li><li>{T.otraPaso2}</li><li>{T.otraPaso3}</li></ol>
      <div className="primera-fila"><TraerDeOtraCompu variant="primary" texto={T.otraBoton} />{volver}</div>
      <p className="primera-nota">{T.otraPie}</p>
    </Marco>
  )
  return (
    <Marco titulo={T.napiaT}>
      <p className="bajada">{T.napiaTxt}</p>
      {mal}
      <div className="primera-fila"><Boton size="lg" loading={ocupado} onClick={onNapia}>{T.napiaBoton}</Boton>{volver}</div>
      <p className="primera-nota">{T.napiaPie}</p>
    </Marco>
  )
}
