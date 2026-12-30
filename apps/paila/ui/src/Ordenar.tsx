// Ordenar, la revisión única (MASTERPLAN-5, 2.2 y etapa 3): al entrar, PAILA arma sola la lista de lo que propone (sin botones de
// buscar) y la muestra en grupos con lo seguro tildado, lo dudoso arriba ("Para decidir vos") y un solo Aplicar, que escribe en el
// orden que no rompe nada (core/aplicar.ts). Dos preguntas, una sola vez: cómo van las carpetas (OrdenarCarpetas.tsx) y si busca
// en internet (OrdenarInternet.tsx); con el sí, lo que encuentra se suma solo. Las pantallas de cada parte (Duplicados, Arreglar
// nombres, Organizar…) siguen para ver el detalle o usar una sola.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ApplyOptions, ApplyResult, EleccionRevision, OrganizeOptions, RevisionOrdenar, Visto } from '@paila/shared/types'
import { Aviso, Boton, Cabecera, Info, Rico, Cargando } from '@paila/diseno'
import type { PageKey } from './nav'
import { T } from './Ordenar.textos'
import { T as TG } from './OrdenarGrupos.textos'
import { useAlCambiarCambios } from './hooks/useChanges'
import { useEstado } from './hooks/useEstado'
import { ConfirmarBoton } from './Confirmar'
import { AvisoListas, DiscosEsperan, NoToman } from './ArreglarAvisos'
import { aLaPapeleraDeOrdenar, elegidosEnOrdenar, pedidoDeOrdenar, tildadas, trasAplicarOrdenar } from './ordenarAplicar'
import { toast } from './toast'
import { EditorCarpetas, PreguntaCarpetas } from './OrdenarCarpetas'
import { GruposOrdenar } from './OrdenarGrupos'
import { ComoQueda } from './OrdenarArbol'
import { ParaDecidir } from './OrdenarDecidir'
import { BarraInternet, PreguntaInternet } from './OrdenarInternet'
import { DiscosIncompletos } from './OrdenarDiscos'

const limpio = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
/** La regla en palabras: "Artista / Año - Disco / N.º - Título". */
const enPalabras = (o: OrganizeOptions) => [o.dest, o.rule].filter(Boolean).join('/')
  .replace(/%artista%/g, TG.artist).replace(/%(album|álbum)%/g, TG.album).replace(/%(año|anio)%/g, TG.year)
  .replace(/%(genero|género)%/g, TG.genre).replace(/%n%/g, TG.track).replace(/%(titulo|título)%/g, TG.title).replace(/\//g, ' / ')

/** El tilde se ve al toque; las carpetas, que dependen de lo tildado, llegan cuando PAILA termina la cuenta. */
function conTildes(r: RevisionOrdenar, claves: string[], on: boolean): RevisionOrdenar {
  const k = new Set(claves)
  const grupos = Object.fromEntries(Object.entries(r.grupos).map(([g, fs]) => [g, fs.map((f) => (k.has(f.clave) ? { ...f, on } : f))])) as RevisionOrdenar['grupos']
  return { ...r, grupos, listos: Object.values(grupos).reduce((n, fs) => n + fs.filter((f) => f.on && !f.error).length, 0) }
}

/** Qué se puede deshacer de lo que hace Aplicar. `borra`: con «Borrar definitivo» tildado, nada de ese Aplicar. */
export const SeDeshace = ({ borra }: { borra: boolean }) => <>{borra ? T.nadaSeTocaBorra : T.nadaSeToca} <Info tip={borra ? T.deshacerBorraTip : T.deshacerTip} /></>

export default function Ordenar({ onApply, onStaged, onGo, onPlay }: {
  /** El Aplicar de siempre (la barra de arriba): aplica lo tildado, en orden, como una tanda. */
  onApply: (vistos: Visto[], opts?: ApplyOptions) => Promise<ApplyResult | string>
  /** Avisa que cambió lo que está para aplicar (la barra de arriba se pone al día). */
  onStaged: () => void
  onGo: (p: PageKey) => void
  onPlay: (id: number) => void
}) {
  const [rev, setRev] = useState<RevisionOrdenar | null>(null)
  const [fase, setFase] = useState<'revision' | 'carpetas' | 'editor'>('revision')
  const [borrar, setBorrar] = useState(false) // «Borrar definitivo» lo que va a la papelera (el autor, 05/12)
  const [armando, setArmando] = useState(true)
  const [aplicando, setAplicando] = useState(false)
  const [vista, setVista] = useState<'lista' | 'arbol'>('lista')
  const [msg, setMsg] = useState<string | null>(null)
  const manda = useMemo(() => (rev ? tildadas(rev) : []), [rev]), [vuelta, setVuelta] = useState(0) // lo que aplica el botón, para avisar qué listas .m3u se rompen
  // eligió la forma de las carpetas: la cuenta de adónde va cada tema lleva unos segundos (se avisa, no queda la pregunta quieta)
  const [eligiendo, setEligiendo] = useState(false)
  const ocupado = useRef(false)
  // la lista que acaba de llegar ya está al día: el aviso que dispara la barra de arriba no la vuelve a pedir
  const alDia = useRef(false)
  // la ventana pasa una función nueva en cada dibujo: se guarda aparte para no volver a armar la lista cada vez
  const avisar = useRef(onStaged); avisar.current = onStaged

  // lo que se toca mientras PAILA arma (la lista guardada ya se ve) espera a que termine: si no, armar lo pisaba con la cuenta de antes
  const armado = useRef<Promise<void> | null>(null)
  const correr = useCallback(async (f: () => Promise<RevisionOrdenar>) => {
    setMsg(null)
    try { setRev(await f()); alDia.current = true; avisar.current() } catch (e) { setMsg(limpio(e)) }
  }, [])
  const tras = (f: () => Promise<RevisionOrdenar>) => (armado.current ?? Promise.resolve()).then(() => correr(f))
  const armar = useCallback(() => (armado.current = (async () => {
    ocupado.current = true; setArmando(true)
    await correr(() => window.paila.armarRevision())
    setArmando(false); ocupado.current = false
  })()), [correr])
  // al entrar: lo guardado se ve enseguida y armar (unos segundos la primera vez) lo pone al día (banco de velocidad del 14/12: 6,7 s
  // con la ruedita, también la segunda vez)
  useEffect(() => {
    void window.paila.revision().then((r) => setRev((x) => x ?? r), () => {})
    void armar()
  }, [armar])
  // si algo cambió por otro lado (otra pantalla, deshacer en el Historial), la lista se pone al día. Releer NO avisa a la barra de
  // arriba: avisarle vuelve a disparar este mismo aviso, y quedaban releyendo sin fin (la app no contestaba, 13/11).
  // también cuando internet sumó algo o las carpetas se rearmaron de fondo: la app relee la lista de arriba en cualquier pantalla
  // (hooks/useChanges.ts, 'ordenar:listo') y avisa acá
  useAlCambiarCambios(() => {
    if (alDia.current) { alDia.current = false; return }
    if (!ocupado.current) void window.paila.revision().then(setRev, () => {})
  })
  // si con la pantalla abierta aparecen copias nuevas, se arma de nuevo: el número de la columna subía y la lista no (26/12). Una vez por número
  const copias = useEstado()?.grupos?.repetidos?.n ?? 0, probado = useRef(0)
  useEffect(() => { if (rev && !armando && !aplicando && copias > rev.grupos.rep.length && probado.current !== copias) { probado.current = copias; void armar() } }, [copias, rev, armando, aplicando, armar])
  const tildar = (claves: string[], on: boolean) => { setRev((r) => r && conTildes(r, claves, on)); return tras(() => window.paila.tildarRevision(claves, on)) }
  const decidir = (clave: string, e: EleccionRevision) => tras(() => window.paila.decidirRevision(clave, e))
  const carpetas = async (o: OrganizeOptions | null) => {
    setFase('revision'); setEligiendo(true)
    await tras(() => window.paila.carpetasRevision(o))
    setEligiendo(false)
  }
  const internet = (si: boolean) => tras(() => window.paila.internetRevision(si))
  // lo que este botón manda a la papelera y, de eso, los que se van sin dejar otra copia igual (core/revision.ts): con «Borrar
  // definitivo» no vuelven más (E154). Cuenta lo mismo que se aplica: lo tildado y sin falla (ordenarAplicar.ts)
  const { aPapelera, sinCopia } = rev ? aLaPapeleraDeOrdenar(rev) : { aPapelera: 0, sinCopia: 0 }
  const aplicar = async () => {
    ocupado.current = true; setAplicando(true)
    // solo lo de esta pantalla, que es lo que cuenta el botón: el volumen, los recortes y las copias mejores siguen en la barra de arriba
    let r: ApplyResult | string | null = null
    try { r = rev ? await onApply(...pedidoDeOrdenar(rev, borrar)) : null } finally { setAplicando(false); ocupado.current = false; setBorrar(false) }
    await armar(); setVuelta((v) => v + 1)
    // después de armar (que limpia el mensaje): lo que no se pudo, con su motivo, queda marcado en la lista. Y los mismos carteles
    // que la barra de arriba: cuánto se borró para siempre, o que no se borró nada si cancelaste con la casilla tildada
    const dice = trasAplicarOrdenar(r)
    if (dice.msg) setMsg(dice.msg)
    for (const c of dice.carteles) toast(c.texto, c.tipo)
  }

  const cabecera = <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} ayuda={<Rico texto={T.ayuda} />} />
  if (!rev) return <div className="page">{cabecera}{msg ? <Aviso>{T.error} {msg}</Aviso> : <Cargando>{T.preparando}</Cargando>}</div>
  if (eligiendo) return <div className="page">{cabecera}<Cargando>{T.calculando}</Cargando></div>
  if (fase === 'editor') return <div className="page"><EditorCarpetas regla={rev.regla} onUsar={carpetas} onVolver={() => setFase('carpetas')} /></div>
  if (fase === 'carpetas' || rev.carpetas === null) {
    return <div className="page">{cabecera}<PreguntaCarpetas regla={rev.regla} hoy={rev.formaHoy} onElegir={carpetas} onEditor={() => setFase('editor')} onVolver={rev.carpetas !== null ? () => setFase('revision') : undefined} /></div>
  }
  if (rev.internet.elegido === null) return <div className="page">{cabecera}<PreguntaInternet onElegir={internet} /></div>

  const hay = rev.listos > 0 || rev.decidir.length > 0 || Object.values(rev.grupos).some((g) => g.length > 0)
  // lo que propone PAILA y, aparte, lo que elegiste vos en otra pantalla; el botón aplica las dos cosas (rev.listos)
  const elegidos = elegidosEnOrdenar(rev), propone = rev.listos - elegidos
  const aDecidir = rev.decidirN ? Object.values(rev.decidirN).reduce((a, k) => a + k, 0) : rev.decidir.length
  const cuenta = propone === 0 ? (elegidos > 0 ? T.soloElegidos(elegidos) : aDecidir ? T.soloDecidir(aDecidir) : rev.internet.buscando ? T.porAhoraNada : T.nadaTildado)
    : (rev.internet.buscando ? T.proponePorAhora(propone) : T.propone(propone)) + (elegidos > 0 ? T.masElegidos(elegidos) : '')
  return (
    <div className="page ord">
      {cabecera}
      <div className="ord-carpetas muted small">
        {rev.carpetas === 'regla' ? T.carpetasCon(enPalabras(rev.regla)) : T.carpetasNoTocar}
        <button className="link" onClick={() => setFase('carpetas')}>{T.cambiar}</button>
      </div>
      {msg && <Aviso>{T.error} {msg}</Aviso>}
      {(rev.nuevos ?? 0) > 0 && <p className="ord-nuevos small">{T.nuevos(rev.nuevos ?? 0)}</p>}
      <div className="ord-barra">
        <div className="ord-barra-texto">
          {armando && !hay ? <span className="ord-armando">{T.preparando}</span> : hay ? <b><Rico texto={cuenta} /></b> : <b>{T.todoAlDia}</b>}
          <span className="muted small">{armando && hay ? T.reArmando : <SeDeshace borra={borrar && aPapelera > 0} />}</span>
        </div>
        {rev.grupos.mov.length > 0 && (
          <span className="row ord-vistas">
            <Boton size="sm" variant="ghost" selected={vista === 'lista'} onClick={() => setVista('lista')}>{T.queVaAPasar}</Boton>
            <Boton size="sm" variant="ghost" selected={vista === 'arbol'} onClick={() => setVista('arbol')}>{T.comoQueda}</Boton>
          </span>
        )}
        {/* una opción, no una alarma: en rojo solo el «Ojo» y recién al tildarla (repaso de Aplicar, 22/12; antes gritaba siempre) */}
        {rev.listos > 0 && aPapelera > 0 && <label className="small borrar-def ord-borrar" title={T.borrarDefTip}><input type="checkbox" checked={borrar} onChange={(e) => setBorrar(e.target.checked)} /> {T.borrarDef(aPapelera)}{borrar && sinCopia > 0 && <b className="danger-text">{T.borrarSinCopia(sinCopia)}</b>}</label>}
        {rev.listos > 0 && <span className="ord-aplicar">{borrar && aPapelera > 0 && !aplicando
          // borrar de verdad no se deshace: antes pregunta, igual que la barra de arriba
          ? <ConfirmarBoton deshacer="borrado" disabled={armando} onSi={() => void aplicar()} pregunta={T.borrarPreg(aPapelera)}>{T.aplicar(rev.listos)}</ConfirmarBoton>
          : <Boton variant="aplicar" size="lg" loading={aplicando} disabled={armando} onClick={aplicar}>{aplicando ? T.aplicando : T.aplicar(rev.listos)}</Boton>}</span>}
      </div>
      <BarraInternet elegido={rev.internet.elegido} buscando={rev.internet.buscando} onPrender={() => void internet(true)} />
      <AvisoListas filas={manda} vuelta={vuelta} />
      <DiscosEsperan discos={rev.esperan?.discos ?? []} rev={rev} parte={null} onGo={onGo} />
      <NoToman cuales={rev.noHeredan} />
      {vista === 'arbol' && rev.grupos.mov.length > 0 ? <ComoQueda rev={rev} /> : (
        <>
          <ParaDecidir cartas={rev.decidir} cuantas={rev.decidirN} onDecidir={decidir} onPlay={onPlay} />
          <GruposOrdenar rev={rev} onTildar={tildar} onCambiarCarpetas={() => setFase('carpetas')}
            discos={<DiscosIncompletos firma={`${rev.grupos.mov.length}|${rev.grupos.mov.filter((f) => f.on).length}|${rev.grupos.nom.filter((f) => f.on).length}`} onGo={onGo} />} />
        </>
      )}
    </div>
  )
}
