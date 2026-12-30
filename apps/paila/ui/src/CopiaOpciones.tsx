// «Opciones», en Pendrive y celular: para qué se preparan los temas (un equipo o el auto, o un celular), convertir, numerar, carpetas y nombres,
// y cómo va a quedar cada uno antes de copiar nada. Todo sale puesto de fábrica (copia.ts): esta ventana es para cambiarlo.
import { Aviso, Boton, Info, Rico, Ventana } from '@paila/diseno'
import type { PhoneDevice, PhoneQuality } from '@paila/shared/types'
import { num } from '@paila/shared/idioma'
import type { Cuenta, Donde, Para } from './copia'
import { TemaFicha } from './ficha'
import { bytes } from './format'
import { Icon } from './icons'
import type { OpcionesCelular, OpcionesEquipo } from './hooks/useCopia'
import type { UsoDonde } from './hooks/useDonde'
import { T } from './PendriveCelular.textos'

const KBPS = { aac: { chica: 128, normal: 192, alta: 256 }, mp3: { chica: 128, normal: 192, alta: 320 } } as const
const CALIDAD: Record<PhoneQuality, () => string> = { chica: () => T.qChica, normal: () => T.qNormal, alta: () => T.qAlta, original: () => T.qOriginal }
const ID = 'opciones-copiar' // idioma-ok (el id del título)

interface Props {
  donde: Donde | null; celu: PhoneDevice | null; enElCelular: UsoDonde['enElCelular']
  para: Para; onPara: (p: Para) => void
  equipo: OpcionesEquipo; onEquipo: (o: Partial<OpcionesEquipo>) => void
  celular: OpcionesCelular; onCelular: (o: Partial<OpcionesCelular>) => void
  /** Cómo se llama la carpeta que se arma. */ nombre: string; /** Solo si no es una playlist entera, que va con el suyo. */ onNombre?: (n: string) => void
  cuenta: Cuenta | null; onClose: () => void
}

export default function CopiaOpciones(p: Props) {
  const alCelular = p.donde?.tipo === 'celular' || p.para === 'celular'
  return (
    <Ventana onClose={p.onClose} className="rep-modal" titulo={ID}>
      <h2 id={ID}>{T.opciones}</h2>
      {p.donde?.tipo !== 'celular' && <div className="rep-opts">
        <b className="small">{T.para}</b>
        <label><input type="radio" checked={!alCelular} onChange={() => p.onPara('equipo')} /> {T.paraEquipo}</label>
        <label><input type="radio" checked={alCelular} onChange={() => p.onPara('celular')} /> {T.paraCelular}</label>
      </div>}
      {alCelular ? <Celular {...p} /> : <Equipo {...p} />}
      <h3>{T.vaAQuedar}</h3>
      {p.cuenta ? <Vista c={p.cuenta} /> : <p className="muted small">{T.sinVista}</p>}
      <div className="actionrow"><Boton onClick={p.onClose}>{T.listo}</Boton></div>
    </Ventana>
  )
}

const Nombre = ({ nombre, onNombre }: Pick<Props, 'nombre' | 'onNombre'>) => onNombre ? <label>{T.nombreCarpeta} <input value={nombre} maxLength={80} onChange={(e) => onNombre(e.target.value)} /></label> : null

function Equipo({ equipo: o, onEquipo: poner, nombre, onNombre }: Props) {
  return (<>
    <div className="rep-opts">
      <b className="small">{T.comoQueda}</b>
      <label><input type="radio" checked={!o.carpetas} onChange={() => poner({ carpetas: false })} /> {T.enUna} <Info tip={T.enUnaTip} /></label>
      <label><input type="radio" checked={!!o.carpetas} onChange={() => poner({ carpetas: true })} /> {T.enCarpetas} <Info tip={T.enCarpetasTip} /></label>
      {!o.carpetas && <label><input type="checkbox" checked={o.numbered} onChange={(e) => poner({ numbered: e.target.checked })} /> {T.numerarE}</label>}
      <label><input type="checkbox" checked={o.subfolder} onChange={(e) => poner({ subfolder: e.target.checked })} /> {onNombre ? T.enCarpeta : T.subcarpeta(nombre)}
        {onNombre && <> <input value={nombre} maxLength={80} disabled={!o.subfolder} aria-label={T.nombreCarpeta} onChange={(e) => onNombre(e.target.value)} /></>}</label>
    </div>
    <div className="rep-opts">
      <label><input type="checkbox" checked={!!o.auto} onChange={(e) => poner({ auto: e.target.checked })} /> {T.paraAuto} <Info tip={T.paraAutoTip} /></label>
      <label title={T.keepFlacTip}><input type="checkbox" checked={o.keepFlac} onChange={(e) => poner({ keepFlac: e.target.checked })} /> {o.auto ? T.keepFlacAuto : T.keepFlac}</label>
      <label><input type="checkbox" checked={o.convert} onChange={(e) => poner({ convert: e.target.checked })} /> {o.auto ? T.convertirAuto : T.convertir}</label>
      <label title={T.fat32Tip}><input type="checkbox" checked={o.fat32} onChange={(e) => poner({ fat32: e.target.checked })} /> {T.fat32}</label>
    </div>
  </>)
}

function Celular({ donde, celu, enElCelular, celular: o, onCelular: poner, nombre, onNombre }: Props) {
  const original = o.quality === 'original'
  return (
    <div className="rep-opts">
      {donde?.tipo === 'celular' && <div className="row small">
        {celu && celu.storages.length > 1 && <label>{T.almacenamiento}{' '}
          <select value={donde.celu.storage} onChange={(e) => enElCelular({ storage: e.target.value })}>
            {celu.storages.map((s) => <option key={s.name} value={s.name}>{s.name}{s.freeBytes != null ? T.libres(bytes(s.freeBytes)) : ''}</option>)}
          </select></label>}
        <label>{T.carpeta} <input value={donde.celu.folder} onChange={(e) => enElCelular({ folder: e.target.value })} style={{ width: 120 }} /> <Info tip={T.carpetaTip} /></label>
      </div>}
      <Nombre nombre={nombre} onNombre={onNombre} />
      <div className="row small">
        {T.calidad} <Info tip={T.kb} />
        {(['chica', 'normal', 'alta', 'original'] as const).map((q) => (
          <label key={q}><input type="radio" checked={o.quality === q} onChange={() => poner({ quality: q })} /> {CALIDAD[q]()}{q !== 'original' ? T.hasta(KBPS[o.format][q]) : <> <Info tip={T.original} /></>}</label>
        ))}
      </div>
      {!original && <div className="hint small"><Rico texto={T.achica} partes={{ info: <Info tip={T.techo} /> }} /></div>}
      <div className="row small">
        {T.formato}
        <label className={original ? 'muted' : ''}><input type="radio" disabled={original} checked={o.format === 'aac'} onChange={() => poner({ format: 'aac' })} /> AAC (.m4a) <Info tip={T.aac} /></label>
        <label className={original ? 'muted' : ''}><input type="radio" disabled={original} checked={o.format === 'mp3'} onChange={() => poner({ format: 'mp3' })} /> MP3 <Info tip={T.mp3} /></label>
        {original && <span className="muted">{T.sinConvertir}</span>}
      </div>
      <div className="row small">
        {T.carpetas}
        <label><input type="radio" checked={o.layout === 'lista'} onChange={() => poner({ layout: 'lista' })} /> {T.unaCarpeta} <Info tip={T.layoutL} /></label>
        <label><input type="radio" checked={o.layout === 'discos'} onChange={() => poner({ layout: 'discos' })} /> {T.artistaAlbum} <Info tip={T.layoutD} /></label>
      </div>
      {o.layout === 'lista' && <label className="small"><input type="checkbox" checked={o.numbered} onChange={(e) => poner({ numbered: e.target.checked })} /> {T.numerar}</label>}
    </div>
  )
}

/** Los avisos, y unos renglones de ejemplo: cómo se llama hoy y cómo se va a llamar (con un engranaje, si se convierte). */
function Vista({ c }: { c: Cuenta }) {
  return (<>
    {c.avisos.map((w) => <Aviso key={w} tone="atencion">{w}</Aviso>)}
    <div className="listbox">
      {c.carpetas ? (<>
        <div className="pair-row"><span className="small"><Rico texto={T.quedanCarpetas(c.carpetas.carpetas)} /></span></div>
        {c.carpetas.ejemplos.map((e) => <div key={e.dir} className="small copia-carpeta"><b>{e.dir.split('/').join(' › ')}</b> <span className="muted">({T.temasN(e.temas)})</span>{e.archivos.map((a) => <div key={a} className="muted ellipsis">{a}</div>)}</div>)}
      </>) : (<>
        {c.ejemplos.map((r) => <div key={r.id} className="pair-row"><TemaFicha id={r.id} className="muted ellipsis">{r.de}</TemaFicha><span title={r.porque}>{r.convierte ? <Icon name="gear" size={14} className="ic-inline" /> : '→'}</span><span className="ellipsis" title={r.porque ? `${r.porque}\n${r.a}` : r.a}>{r.a}</span></div>)}
        {c.temas > c.ejemplos.length && <div className="muted small pair-row">{T.ymas(num(c.temas - c.ejemplos.length))}</div>}
      </>)}
    </div>
  </>)
}
