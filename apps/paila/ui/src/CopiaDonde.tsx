// «¿Dónde?», en Pendrive y celular: una tarjeta por pendrive y por celular conectados, con su lugar libre, y una carpeta que se elige. Sin
// nada enchufado lo dice: no hay tarjetas de mentira. Debajo, qué hacer si el celular no se ve o no deja ver sus archivos.
import { Aviso, Boton, Rico } from '@paila/diseno'
import { esMac } from '@paila/shared/teclas'
import { bytes } from './format'
import type { UsoDonde } from './hooks/useDonde'
import { T } from './PendriveCelular.textos'

const Tarjeta = ({ si, titulo, sub, tip, apagada, onClick }: { si?: boolean; titulo: string; sub: string; tip?: string; apagada?: boolean; onClick?: () => void }) => (
  <button type="button" className={`donde${si ? ' on' : ''}`} aria-pressed={!!si} disabled={apagada} title={tip} onClick={onClick}><b className="ellipsis">{titulo}</b><span className="ellipsis">{sub}</span></button>
)

export default function CopiaDonde({ uso, quieto }: { uso: UsoDonde; /** Mientras copia no se cambia. */ quieto: boolean }) {
  const { donde, pendrives, celulares, buscando } = uso
  const cerrados = celulares?.filter((d) => !d.apple && !d.storages.length) ?? [], iphones = celulares?.filter((d) => d.apple) ?? []
  const libre = (id: string) => { const d = celulares!.find((x) => x.id === id)!; const s = d.storages.find((x) => donde?.tipo === 'celular' && donde.celu.id === id && x.name === donde.celu.storage) ?? d.storages[0]; return s?.freeBytes }
  const otraVez = <Boton variant="ghost" size="sm" onClick={() => void uso.buscarCelulares()} loading={buscando}>{T.buscarDeNuevo}</Boton>
  return (<>
    <div className="fuentes dondes" role="group" aria-label={T.donde}>
      <b>{T.donde}</b>
      {pendrives?.map((p) => <Tarjeta key={p.ruta} si={donde?.tipo === 'pendrive' && donde.ruta === p.ruta} apagada={quieto} titulo={p.nombre ? T.elPendrive(p.nombre) : T.elPendrive(p.ruta.replace(/\\$/, ''))} sub={T.hayLibre(bytes(p.libre))} tip={p.ruta} onClick={() => uso.pendrive(p)} />)}
      {!pendrives?.length && <Tarjeta apagada titulo={T.pendrive} sub={pendrives ? T.sinPendrive : T.mirando} />}
      {celulares?.map((d) => {
        const l = d.storages.length ? libre(d.id) : null
        return <Tarjeta key={d.id} si={donde?.tipo === 'celular' && donde.celu.id === d.id} apagada={quieto} titulo={d.name} sub={d.apple || !d.storages.length ? T.noSePuede : l != null ? T.hayLibre(bytes(l)) : T.conectado} onClick={() => uso.celular(d)} />
      })}
      {/* por cable, solo en Windows (core/mtp.ts) */}
      {!esMac && !celulares?.length && <Tarjeta apagada={quieto} titulo={T.celular} sub={buscando && uso.comoConectar ? T.mirando : T.conCable} onClick={() => uso.celular(null)} />}
      <Tarjeta si={donde?.tipo === 'carpeta'} apagada={quieto} titulo={donde?.tipo === 'carpeta' ? T.laCarpeta(donde.nombre) : T.unaCarpetaD} sub={donde?.tipo === 'carpeta' ? donde.ruta : T.laElegis} tip={donde?.tipo === 'carpeta' ? donde.ruta : undefined} onClick={() => void uso.carpeta()} />
    </div>
    {uso.comoConectar && celulares && !buscando && (cerrados.length ? <Aviso tone="atencion"><Rico texto={T.noDeja(cerrados.map((d) => d.name).join(', '))} /> {otraVez}</Aviso>
      : iphones.length ? <Aviso tone="info">{T.apple(iphones.map((d) => d.name).join(', '))}</Aviso>
        : <Aviso tone="info"><Rico texto={T.ninguno} partes={{ boton: otraVez }} /></Aviso>)}
  </>)
}
