// Un disco que llegó, abierto (D231): se elige tema por tema. Lo que te faltaba viene tildado y pasa a tu música; lo que ya tenés viene sin
// tildar, con la nota de los dos, y al tildarlo se reemplaza el tuyo. El botón dice los dos números. Nada se toca acá: la vista previa es
// InboxPlan.tsx (si solo pasan) o BandejaElegidos.tsx (si alguno se reemplaza). Las casillas de los nuevos son las mismas de la Bandeja.
import { useEffect, useRef, useState } from 'react'
import { parteDe, tuyoAlLado } from '@paila/shared/llegadas'
import { Boton, Cabecera } from '@paila/diseno'
import { deQuien, tituloDisco, type DiscoNuevo } from './bandejaDiscos'
import { AlLado, Avisos, Caja, LasDos, MenuFila, Play, Renglon, Tilde, formatoDe, nombreLlegado, type Acciones } from './BandejaFilas'
import { Errores } from './BandejaResto'
import type { Escucha } from './escuchaBandeja'
import { Icon } from './icons'
import { useTope } from './ListaLarga'
import { T } from './BandejaDisco.textos'
import { T as TB } from './Inbox.textos'

export default function BandejaDisco({ d, e, a, fuera, onFuera, onVolver, onIr }: {
  d: DiscoNuevo; e: Escucha; a: Acciones; fuera: Set<string>; onFuera: (paths: string[], sacar: boolean) => void
  onVolver: () => void; onIr: (pasar: string[], cambiar: string[]) => void
}) {
  const [elegidos, setElegidos] = useState<Set<string>>(new Set())
  const vuelta = useRef<HTMLButtonElement>(null), salir = useRef(onVolver); salir.current = onVolver
  // se abre arriba y con el teclado en «Volver»; Esc vuelve, si no hay nada abierto encima
  useEffect(() => {
    vuelta.current?.focus(); vuelta.current?.closest('.page')?.scrollTo?.(0, 0)
    const tecla = (x: KeyboardEvent) => { if (x.key === 'Escape' && !x.defaultPrevented && !document.querySelector('.modal-back, .menu-tema, .player-pop, .pl-menu, aside.detail')) salir.current() }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  const { tope, Mas } = useTope(200)
  // uno que parece una copia exacta no trae el tema tuyo: se muestra con los demás, con su porqué y sin casilla (no hay cuál reemplazar)
  const errores = d.otros.filter((r) => parteDe(r) === 'error'), tuyos = d.otros.filter((r) => parteDe(r) !== 'error')
  const pasan = d.nuevos.filter((r) => !fuera.has(r.path)).map((r) => r.path), cambian = tuyos.filter((r) => r.match && elegidos.has(r.path)).map((r) => r.path)
  const artista = deQuien(d.temas), todosTuyos = tuyos.length === d.otros.length && tuyos.every((r) => r.decision === 'no-sirve' || r.decision === 'reemplazar')
  const sub = tuyos.length && todosTuyos ? T.subTenes(d.temas.length, d.nuevos.length, tuyos.length) : T.sub(d.temas.length - errores.length, d.nuevos.length)
  const sonando = d.nuevos.some((r) => r.path === e.suena?.path)
  const elegir = (p: string) => setElegidos((s) => { const o = new Set(s); if (o.has(p)) o.delete(p); else o.add(p); return o })
  return (
    <>
      <button ref={vuelta} type="button" className="link bj-volver" onClick={onVolver}><Icon name="chevron" size={13} className="vuelta" /> {T.volver}</button>
      {/* queda arriba al bajar: el número del botón se ve mientras se tilda */}
      <div className="bj-fija"><Cabecera nivel={2} titulo={tituloDisco(d)} acciones={<>
        <Boton variant="ghost" title={T.escucharTip} onClick={() => e.tocarSeguido(d.nuevos.map((r) => r.path))}>{sonando ? T.pausa : T.escuchar}</Boton>
        <Boton disabled={!(pasan.length + cambian.length)} title={T.botonTip} onClick={() => onIr(pasan, cambian)}>{T.boton(pasan.length, cambian.length)}</Boton>
      </>} /></div>
      <p className="cabecera-sub muted">{artista ? `${artista} · ${sub}` : sub.charAt(0).toUpperCase() + sub.slice(1)}</p>
      {d.porRevisar > 0 && <p className="muted small bj-nota-disco">{T.comparando(d.porRevisar)}</p>}
      <Caja titulo={T.nuevos(!d.otros.length)} cuantos={d.nuevos.length} nota={T.vienenTildados}>
        {d.nuevos.slice(0, tope).map((r) => {
          const t = nombreLlegado(r).title, va = !fuera.has(r.path)
          return (
            <div key={r.path} className="bj-fila">
              <Tilde si={va} nombre={TB.elegir(t)} onTocar={() => onFuera([r.path], va)} />
              <Play e={e} path={r.path} nombre={t} />
              <Renglon r={r} sinArtista={artista} mas={<AlLado x={tuyoAlLado(r)} />} />
              <span className="bj-dato muted">{r.decision === 'falta' && `${T.teFaltaba} · `}{formatoDe(r)}</span>
              <MenuFila r={r} a={a} sin={{ pasar: true }} />
            </div>
          )
        })}
        <Mas total={d.nuevos.length} />
      </Caja>
      {tuyos.length > 0 && (
        <Caja titulo={todosTuyos ? T.yaTenes : T.seParecen} cuantos={tuyos.length} nota={T.tildaLosQue}>
          {tuyos.slice(0, tope).map((r) => {
            const t = nombreLlegado(r).title
            return (
              <div key={r.path} className="bj-fila">
                {r.match ? <Tilde si={elegidos.has(r.path)} nombre={T.reemplazarEste(t)} onTocar={() => elegir(r.path)} /> : <span className="bj-sin-tilde" />}
                <Play e={e} path={r.path} tuyo={r.match?.fileId} nombre={t} />
                <Renglon r={r} sinArtista={artista} mas={r.match ? <Avisos r={r} /> : ` · ${r.why}`} />
                <LasDos r={r} />
                <MenuFila r={r} a={a} />
              </div>
            )
          })}
          <Mas total={tuyos.length} tildados={tuyos.slice(tope).filter((r) => elegidos.has(r.path)).length} />
        </Caja>
      )}
      <Errores rs={errores} a={a} />
    </>
  )
}
