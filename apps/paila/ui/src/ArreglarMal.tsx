// La puerta «Algunos suenan mal»: por disco, qué nota tiene cada tema y buscarlos con NAPIA. Es la misma lista de «Mejorar calidad» (lo
// que tenés y sigue por mejorar), así que el número es el mismo. El botón no cambia ni baja nada: abre NAPIA con la lista, y ahí se aprieta «Bajar».
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { NotaDesde } from '@paila/shared/nota-mala'
import type { LibraryStats } from '@paila/shared/tableview'
import type { WantedItem } from '@paila/shared/types'
import { Aviso, Boton, Cargando, Info, Nota } from '@paila/diseno'
import { T } from './Arreglar.textos'
import { MarcoPuerta } from './ArreglarMarco'
import { TemaFicha } from './ficha'
import { n } from './format'
import { refrescarEstado, useEstado } from './hooks/useEstado'
import { useListaAlDia } from './hooks/useListaAlDia'
import { pasaFiltro } from './mejorarCuentas'
import { mejorarConNapia } from './napiaMejorar'
import type { PageKey } from './nav'
import { EscalaNotas, NotaDesdeAjuste } from './NotaDesde'
import { GRADES } from './problems'
import { Tapa } from './Tapas'

const DE_A = 60
/** Desde cuántos se dice que son muchos y se puede empezar por unos discos. */
const MUCHOS = 100
/** Ni vacío ni una etiqueta de relleno. */
const artistaConocido = (a: string) => !!a.trim() && !/^(?:unknown|desconocido|artista desconocido|unknown artist|sin artista|no artist|varios|varios artistas|various|various artists|va|<.*>)$/i.test(a.trim())
interface Disco { clave: string; disco: string; artista: string; temas: WantedItem[] }
const peor = (xs: WantedItem[]) => xs.reduce<string | null>((p, x) => (x.grade && (p == null || GRADES.indexOf(x.grade as never) > GRADES.indexOf(p as never)) ? x.grade : p), null)

/** Por disco; lo que no tiene disco, junto por artista. Arriba, lo que se reconoce y suena peor (después, el que tiene más temas); los sueltos van después de los discos y lo de artista desconocido, al final. */
export function porDisco(items: WantedItem[]): Disco[] {
  const g = new Map<string, WantedItem[]>()
  for (const i of items) { const k = `${i.artist}\u0000${i.album ?? ''}`; const xs = g.get(k); if (xs) xs.push(i); else g.set(k, [i]) }
  return [...g].map(([clave, temas]) => ({ clave, temas, disco: temas[0].album ?? '', artista: temas[0].artist }))
    .map((d) => ({ d, lugar: artistaConocido(d.artista) ? (d.disco ? 0 : 1) : 2, nota: GRADES.indexOf(peor(d.temas) as never) }))
    .sort((a, b) => a.lugar - b.lugar || b.nota - a.nota || b.d.temas.length - a.d.temas.length || a.d.clave.localeCompare(b.d.clave)).map((x) => x.d)
}

function Renglon({ d, fuera, onTildar }: { d: Disco; fuera: ReadonlySet<string>; onTildar: (claves: string[], on: boolean) => void }) {
  const [abierto, setAbierto] = useState(false)
  const claves = d.temas.map((t) => t.key), on = claves.filter((k) => !fuera.has(k)).length, nota = peor(d.temas), nombre = d.disco || T.sinDisco
  return (
    <li className={on ? undefined : 'apagado'}>
      <div className="arr-renglon">
        <input type="checkbox" checked={on === claves.length} ref={(el) => { if (el) el.indeterminate = on > 0 && on < claves.length }} aria-label={`${nombre}, ${d.artista || T.sinArtista}`} onChange={() => onTildar(claves, on < claves.length)} />
        <Tapa id={d.temas[0].fileId} name={d.artista || nombre} className="arr-tapa" disco />
        <div className="arr-nombre"><b>{nombre}</b><span className="muted">{d.artista || T.sinArtista}</span></div>
        {nota && <Nota grade={nota} />}
        <span className="muted arr-cuantos">{[on > 0 && T.nTemas(on), on < claves.length && T.sinTildar(claves.length - on)].filter(Boolean).join(' · ')}</span>
        <button type="button" className="link" aria-expanded={abierto} onClick={() => setAbierto(!abierto)}>{abierto ? T.cerrar : T.ver}</button>
      </div>
      {abierto && <div className="ord-filas arr-filas">{d.temas.map((t) => (
        <label key={t.key} className={`ord-fila${fuera.has(t.key) ? ' apagada' : ''}`} title={t.rel ?? undefined}>
          <input type="checkbox" checked={!fuera.has(t.key)} onChange={(e) => onTildar([t.key], e.target.checked)} />
          {t.grade && <Nota grade={t.grade} />}<TemaFicha id={t.fileId} className="ord-tema-fila">{t.title}</TemaFicha><span className="muted ord-antes">{t.quality}</span>
        </label>
      ))}</div>}
    </li>
  )
}

export default function ArreglarMal({ stats, onGo }: { stats: LibraryStats; onGo: (p: PageKey) => void }) {
  const estado = useEstado(stats)
  const [items, setItems] = useState<WantedItem[] | null>(null), [error, setError] = useState<string | null>(null)
  const [fuera, setFuera] = useState<ReadonlySet<string>>(new Set()), [tope, setTope] = useState(DE_A)
  const [desde, setDesde] = useState<NotaDesde | null>(null), [solo, setSolo] = useState(false)
  const leer = useCallback(async () => {
    try { setItems((await window.paila.wanted(await window.paila.wantedCriteria())).filter((i) => i.fileId != null && pasaFiltro(i, 'mejorar'))); setError(null) } catch (e) { setError((e as Error).message) }
  }, [])
  useEffect(() => { void leer(); void window.paila.notaDesde().then(setDesde, () => null); void window.paila.inboxState().then((s) => setSolo(s.auto), () => null) }, [leer])
  useListaAlDia(() => void leer())
  const cambiarDesde = async (d: NotaDesde) => { setDesde(d); await window.paila.setNotaDesde(d); refrescarEstado(true); await leer() }
  const discos = useMemo(() => porDisco(items ?? []), [items])
  const tildados = (items ?? []).filter((i) => !fuera.has(i.key)), van = tildados.filter((i) => !i.noSeManda), sinBuscar = tildados.length - van.length
  const tildar = (claves: string[], on: boolean) => setFuera((s) => { const x = new Set(s); for (const k of claves) if (on) x.delete(k); else x.add(k); return x })
  const sinEscuchar = !!estado && estado.grupos.sonido.n == null
  return (
    <MarcoPuerta parte="mal" onGo={onGo} dice={solo ? T.sMalSolo : undefined} boton={van.length > 0 && !sinEscuchar && <Boton size="lg" onClick={() => void mejorarConNapia(van.map((i) => i.fileId!))}>{T.bMal(van.length)}</Boton>}>
      {error && <Aviso tone="error">{T.error} {error}</Aviso>}
      <div className="arr-escala">
        <div className="ley-notas">{GRADES.map((g) => <span key={g}><Nota grade={g} /> {n(stats.music.byGrade[g] || 0)}</span>)}</div>
        {desde && <NotaDesdeAjuste valor={desde} onCambio={(d) => void cambiarDesde(d)} />}
        <EscalaNotas malas={desde ?? undefined} />
      </div>
      {!sinEscuchar && discos.length > 0 && <p className="arr-pasa">
        {van.length > 0 && <>{T.malQuePasa(van.length)} <Info tip={T.malQuePasaTip} /> </>}
        {(van.length > MUCHOS || fuera.size > 0) && <>{van.length > MUCHOS && T.malMuchos} <button type="button" className="link" onClick={() => tildar((items ?? []).map((i) => i.key), !tildados.length)}>{tildados.length ? T.destildarTodo : T.tildarTodo}</button></>}
        {sinBuscar > 0 && <span className="muted small arr-pasa-no">{T.noSePueden(sinBuscar)}</span>}
      </p>}
      {items == null && !error ? <Cargando>{T.mirando}</Cargando> : sinEscuchar ? <p className="arr-nada">{T.escuchandoMal}</p> : discos.length === 0 ? <p className="arr-nada">{T.vacioMal}</p> : (
        <ul className="arr-lista">
          {discos.slice(0, tope).map((d) => <Renglon key={d.clave} d={d} fuera={fuera} onTildar={tildar} />)}
          {discos.length > tope && <li className="arr-mas"><button type="button" className="link" onClick={() => setTope(tope + DE_A)}>{T.masCarpetas(discos.length - tope)}</button></li>}
        </ul>
      )}
    </MarcoPuerta>
  )
}
