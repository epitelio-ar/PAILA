// Pendrive y celular (D249): ¿dónde? (los pendrives y celulares conectados, o una carpeta), ¿qué? (una playlist, un disco, temas sueltos o toda
// tu música, en la misma tabla de siempre: Elegidor.tsx) y abajo cuánto ocupa, si entra y Copiar. Lo demás, en «Opciones». Se llega también con
// «Copiar a…» desde una playlist, un disco o los temas elegidos (copiarA.ts). Los originales no se tocan nunca: solo se copia.
import { useEffect, useMemo, useState } from 'react'
import { tr } from '@paila/shared/idioma'
import { LUGAR } from '@paila/shared/lugares'
import type { PlaylistNode } from '@paila/shared/types'
import { Aviso, Boton, Cabecera, Info, Rico } from '@paila/diseno'
import BarraElegidos from './BarraElegidos'
import { ConfirmarBoton, Resultado } from './Confirmar'
import { deFabrica, queSeCopia, sobra, type Para } from './copia'
import { alPedirCopia } from './copiarA'
import CopiaDonde from './CopiaDonde'
import CopiaOpciones from './CopiaOpciones'
import { BotonFuente, FuentesConLista, TablaElegir } from './Elegidor'
import { bytes } from './format'
import { useCopia, type Hecho, type OpcionesCelular, type OpcionesEquipo } from './hooks/useCopia'
import type { DeDonde } from './hooks/useDiscos'
import { useDonde } from './hooks/useDonde'
import { useElegidor } from './hooks/useElegidor'
import { CancelarTrabajo, JobPanel } from './jobs'
import MenuMas from './MenuMas'
import { OpcionesTabla, useVerTabla } from './MenuTabla'
import { T } from './PendriveCelular.textos'
import type { useColumns } from './TrackTable'

interface Props {
  lib: DeDonde; playlists: PlaylistNode[]; columnas: ReturnType<typeof useColumns>; sonando: number | null
  /** Lo escrito en el buscador de arriba. */ busca: string; onPlay: (id: number) => void
}

export default function PendriveCelular({ lib, playlists, columnas, sonando, busca, onPlay }: Props) {
  const el = useElegidor(lib, { inicial: 'sueltos', clases: ['musica', 'revisar', 'proyectos', 'sets'], busca }), { fuente, elegidos, vista } = el
  const ver = useVerTabla(vista.rows.ids.length), uso = useDonde(T.pickDestino), { donde } = uso
  const [pedido, setPedido] = useState(0), [abiertas, setAbiertas] = useState(false)
  // lo que se cambió a mano en Opciones; lo demás queda como de fábrica, que para toda tu música es distinto
  const [para, setPara] = useState<Para>('equipo'), [deEquipo, setDeEquipo] = useState<Partial<OpcionesEquipo>>({}), [deCelular, setDeCelular] = useState<Partial<OpcionesCelular>>({})
  const [otroNombre, setOtroNombre] = useState<string | null>(null)
  const toda = fuente.tipo === 'toda', nombre = otroNombre ?? ('nombre' in fuente ? fuente.nombre : T.seleccion)
  const equipo = useMemo(() => ({ ...deFabrica(toda).equipo, ...deEquipo }), [toda, deEquipo]), celular = useMemo(() => ({ ...deFabrica(toda).celular, ...deCelular }), [toda, deCelular])
  const que = useMemo(() => queSeCopia(fuente, elegidos.ids, elegidos.lista, nombre), [fuente, elegidos.ids, elegidos.lista, nombre])
  const copia = useCopia({ que, cuantos: elegidos.cuantos, donde, para, equipo, celular }), { cuenta, corre, job } = copia
  const cerrar = () => { void window.paila.dismissJob(copia.tipo); copia.olvidar() }
  // otra cosa para copiar: el resultado de la anterior ya no va
  useEffect(() => { setOtroNombre(null); if (copia.hecho) cerrar() }, [fuente]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => alPedirCopia((p) => { if (p.tipo === 'playlist') void el.playlist(p.id, p.nombre); else if (p.tipo === 'disco') el.disco({ id: 0, titulo: p.nombre, ids: p.ids }); else el.estos(p.ids) }), []) // eslint-disable-line react-hooks/exhaustive-deps

  const de = donde?.tipo ?? 'pendrive', falta = cuenta ? sobra(cuenta) : 0
  const enMarcha = corre === 'carry-phone' && donde?.tipo === 'celular' ? T.noDesconectes : T.copiando
  const dato = corre ? enMarcha : <>
    {bytes(cuenta?.bytes ?? elegidos.suma.bytes)}
    {!donde ? ` · ${T.faltaDonde}` : cuenta && cuenta.libre != null && (falta ? <> · <span className="doubt">{T.noEntra(de)}: {T.sobran(bytes(falta))}</span></> : ` · ${T.entra(de)}`)}
    {!!cuenta?.convierten && ` · ${T.convierten(cuenta.convierten)}`}
    {!!cuenta?.saltean.length && <> · <span className="doubt">{T.noVan(cuenta.saltean.length)}</span> <Info tip={cuenta.saltean.slice(0, 8).join('\n')} /></>}
  </>
  const van = cuenta?.temas ?? elegidos.cuantos
  const todos = vista.rows.ids.length > 0 && !elegidos.todos && <Boton variant="ghost" onClick={elegidos.tocarTodos}>{T.elegirTodos}</Boton>
  return (
    <div className="page pagina-lista pagina-elegir">
      <Cabecera nivel={2} titulo={tr(LUGAR.pendrive)} ayuda={<Ayuda />} />
      <CopiaDonde uso={uso} quieto={!!corre} />
      <div className="fuentes">
        <b>{T.que}</b>
        <FuentesConLista el={el} lib={lib} playlists={playlists} dice={{ playlist: T.unaPlaylist, disco: T.unDisco }} />
        <BotonFuente puesto={fuente.tipo === 'sueltos' || fuente.tipo === 'estos'} onClick={() => el.poner('sueltos')}>{T.sueltos}</BotonFuente>
        <BotonFuente puesto={toda} onClick={() => void el.toda(T.toda)}>{T.toda}</BotonFuente>
        {fuente.tipo === 'estos' && <span className="muted small">{T.soloEstos} <button type="button" className="link" onClick={() => el.poner('sueltos')}>{T.sumarOtros}</button></span>}
        <div className="lista-cab-der"><MenuMas tip={T.verTip} clase="menu-tabla" pedido={pedido}>{() => <OpcionesTabla ver={ver} shown={columnas[0]} onToggleCol={columnas[1]} />}</MenuMas></div>
      </div>
      {copia.error && <Aviso tone="error">{copia.error}</Aviso>}
      {cuenta?.impide && cuenta.avisos.map((w) => <Aviso key={w} tone="error">{w}</Aviso>)}
      {job && <JobPanel job={job} unit={copia.tipo === 'export' ? T.temas : T.archivos} onDismiss={() => window.paila.dismissJob(copia.tipo)}><CancelarTrabajo job={job} tipo={copia.tipo} /></JobPanel>}
      {copia.hecho && <Listo h={copia.hecho} onCerrar={cerrar} />}
      <TablaElegir el={el} columnas={columnas} ver={ver} sonando={sonando} onPlay={onPlay} onOcultas={() => setPedido((n) => n + 1)} />
      {elegidos.cuantos > 0
        ? <BarraElegidos cuantos={elegidos.cuantos} ocultos={elegidos.ocultos} dato={dato} onSoltar={elegidos.soltar}>
          <Boton variant="ghost" title={T.opcionesTip} onClick={() => setAbiertas(true)}>{T.opciones}</Boton>
          <ConfirmarBoton disabled={!!corre || !cuenta || !cuenta.temas || falta > 0 || cuenta.impide} deshacer="copias" si={T.si} onSi={() => void copia.copiar()} pregunta={T.copiarPreg(van, donde?.nombre ?? '')}
            aviso={cuenta?.avisos.length ? <>{cuenta.avisos.slice(0, 4).map((w) => <div key={w}>{w}</div>)}</> : undefined}>{T.copiarN(van)}</ConfirmarBoton>
        </BarraElegidos>
        : vista.rows.ids.length > 0 && <BarraElegidos cuantos={0} titulo={T.elegi} dato={corre ? enMarcha : T.cuantosHay(vista.rows.ids.length)}>{todos}</BarraElegidos>}
      {abiertas && <CopiaOpciones donde={donde} celu={donde?.tipo === 'celular' ? uso.celulares?.find((d) => d.id === donde.celu.id) ?? null : null} enElCelular={uso.enElCelular} para={para} onPara={setPara}
        equipo={equipo} onEquipo={(o) => setDeEquipo((a) => ({ ...a, ...o }))} celular={celular} onCelular={(o) => setDeCelular((a) => ({ ...a, ...o }))}
        nombre={nombre} onNombre={'ids' in que ? setOtroNombre : undefined} cuenta={cuenta} onClose={() => setAbiertas(false)} />}
    </div>
  )
}

/** Qué hace, el auto, y cómo pasar la carpeta al celular a mano. */
function Ayuda() {
  return (<>
    <p><Rico texto={T.como} partes={{ archivo: <code>playlist.m3u8</code> }} /></p>
    <p><Rico texto={T.comoAuto} partes={{ info: <Info tip={T.queEsFat32} /> }} /></p>
    <p><b>{T.android}</b> <Rico texto={T.androidT} partes={{ music: <code>Music</code> /* idioma-ok */ }} /></p>
    <p><b>{T.iphone}</b> {T.iphoneT}</p>
  </>)
}

function Listo({ h, onCerrar }: { h: Hecho; onCerrar: () => void }) {
  const abrir = (carpeta: string) => <div className="row"><Boton variant="ghost" size="sm" onClick={() => void window.paila.openFolder(carpeta)}>{T.abrirCarpeta}</Boton></div>
  if (h.como === 'equipo') return <Resultado onCerrar={onCerrar} r={{
    hechos: T.expListo(h.r.copied, h.r.converted, h.r.skippedExisting), fallados: h.r.failed, cancelado: h.r.cancelled, deshacer: 'copias',
    extra: <>{h.donde.tipo === 'pendrive' && <div className="muted small">{T.expExpulsar}</div>}{abrir(h.r.folder)}</>,
  }} />
  const { r } = h
  return <Resultado onCerrar={onCerrar} r={{
    hechos: `${T.resFesteja(T.resCabeza(r.converted, r.copied, r.skippedExisting))}${r.device ? T.resCel(r.device.sent, r.device.already, r.device.folder) : ''}`, fallados: r.failed, cancelado: r.cancelled, deshacer: 'copias',
    extra: <>
      {r.notes.length > 0 && <ul className="small">{r.notes.slice(0, 5).map((x) => <li key={x.name}><b>{x.name.split('/').pop()}</b>: {x.note}</li>)}{r.notes.length > 5 && <li className="muted">{T.resAvisosMas(r.notes.length - 5)}</li>}</ul>}
      {!r.device && abrir(r.folder)}
    </>,
  }} />
}
