// Sonido, una sola historia (MASTERPLAN-5, 2.4 y etapa 5): suena mal → buscar mejor con NAPIA → llegó → aplicar, en una pantalla y sin
// cambiar de ventana. Arriba, el estado de NAPIA (NapiaBanda.tsx). Tres partes: lo que suena mal (con una frase humana cada uno), lo que te
// falta y lo que llegó (la Bandeja lo reconoce y lo verifica; lo que es mejor ya está en lo que vas a aplicar). Abajo, como arreglos de
// sonido secundarios, Volumen parejo y Recortar silencios. Antes, «¿Dónde quedó cada tema?» (RastroBajadas.tsx). El detalle sigue en Mejorar calidad y en la Bandeja.
import { artistaYTitulo } from '@paila/shared/nombre-tema'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { ApplyResult, EjemploSonido, QueMandar, ResumenSonido, Visto } from '@paila/shared/types'
import { vistosDe } from './aplicarOpciones'
import { Aviso, Boton, Cabecera, Info } from '@paila/diseno'
import NapiaBanda, { useEstadoNapia } from './NapiaBanda'
import { ConfirmarBoton, Resultado, type ResultadoTanda } from './Confirmar'
import { InboxAddModal } from './InboxPlan'
import RastroBajadas from './RastroBajadas'
import { useAlCambiarCambios } from './hooks/useChanges'
import type { PageKey } from './nav'
import { toast } from './toast'
import { n } from './format'
import { T, sinLlegadas } from './Sonido.textos'
import { TemaFicha } from './ficha'
import { DiscosQueFaltan } from './ListaFaltan'
import type { GrupoQueFalta } from '@paila/shared/faltan'

/**
 * Llama a `hace` cuando PAILA escuchó algo más (o terminó), como mucho cada 8 segundos. En pausa no llama: pedir el resumen a cada rato
 * sin que nada cambie es más de un segundo de cálculo por vuelta en una biblioteca grande (26/12).
 */
function alEscucharMas(hace: () => void): () => void {
  let visto = '', ultima = Date.now(), t: ReturnType<typeof setTimeout> | null = null
  const dejar = window.paila.onScanStatus((s) => {
    const va = `${s.job === 'analysis' && s.running}|${s.probed}`
    if (va === visto) return
    visto = va
    t ??= setTimeout(() => { t = null; ultima = Date.now(); hace() }, Math.max(0, ultima + 8000 - Date.now()))
  })
  return () => { dejar(); if (t) clearTimeout(t) }
}

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export default function Sonido({ sinMusica, rastro, onGo, onStaged, onApply }: { sinMusica?: boolean; rastro?: { id: string; at: number } | null; onGo: (p: PageKey) => void; onStaged: () => void; onApply: (vistos: Visto[]) => Promise<ApplyResult | string> }) {
  const napia = useEstadoNapia()
  const [r, setR] = useState<ResumenSonido | null>(null)
  const [mandando, setMandando] = useState<QueMandar | null>(null)
  const [pasar, setPasar] = useState(false)
  const [res, setRes] = useState<ResultadoTanda | null>(null) // lo que pasó con «Pasar a tu Música» (cuántos entraron, cuáles no y por qué)
  // El resumen también propone (lo que llegó y es mejor), y por eso le avisa a la barra de arriba. La barra, al cambiar, avisa a todas
  // las pantallas: si ese aviso volviera a pedir el resumen y a avisar, no pararía nunca (pasaba: la ventana se trababa cada medio segundo).
  const miAviso = useRef(0)
  const avisar = useCallback(() => { miAviso.current = Date.now(); onStaged() }, [onStaged])
  // los discos que pediste completar: viven acá, en «Te faltan» (P5, 13/12)
  const [discos, setDiscos] = useState<GrupoQueFalta[]>([])
  const cargar = useCallback(async () => {
    try { setR(await window.paila.sonidoResumen()); avisar() } catch (e) { toast(clean(e), 'error') }
    window.paila.faltanGrupos().then(setDiscos, () => setDiscos([]))
  }, [avisar])
  useEffect(() => { void cargar() }, [cargar])
  // mientras PAILA escucha, los números cambian solos (y al terminar dejan de ser «por ahora»)
  const faltaEscuchar = !!r?.porEscuchar
  useEffect(() => (faltaEscuchar ? alEscucharMas(() => { window.paila.sonidoResumen().then(setR, () => {}) }) : undefined), [faltaEscuchar])
  // lo que llega: cada archivo que la Bandeja termina de revisar, y cuando NAPIA cuenta uno más
  useEffect(() => window.paila.onInboxUpdate(() => { void cargar() }), [cargar])
  useEffect(() => { if (napia?.bajados) void cargar() }, [napia?.bajados, cargar])
  // cambió lo de aplicar desde otro lado (se aplicó, se descartó): se pide de nuevo, sin avisar de vuelta; el aviso propio no cuenta
  useAlCambiarCambios(() => { if (Date.now() - miAviso.current < 3000) { miAviso.current = 0; return } window.paila.sonidoResumen().then(setR).catch(() => {}); window.paila.faltanGrupos().then(setDiscos, () => {}) })

  const mandar = async (que: QueMandar) => {
    setMandando(que)
    try {
      const x = await window.paila.mandarANapia(que)
      if (x) toast(T.mandado(x.count) + (x.bandeja ? T.bandeja : ''), 'ok')
    } catch (e) { toast(clean(e), 'error') } finally { setMandando(null) }
  }
  const tildar = async (fileId: number, on: boolean) => { setR(await window.paila.tildarReemplazos([fileId], on)); avisar() }
  const aplicar = async () => {
    // con la lista recién pedida, cada renglón con su huella (aplicarOpciones.ts, vistosDe)
    const x = await onApply(vistosDe((await window.paila.pendingChanges()).filter((c) => c.field === 'reemplazo' && !c.error)))
    if (typeof x !== 'string') void cargar()
  }

  const bajando = !!napia?.corriendo
  const l = r?.llegaron
  return (
    <div className="page son">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} />
      <NapiaBanda e={napia} />

      <section className="son-parte">
        <h3>{T.malTitulo(r && r.suenanMal.n, r?.porEscuchar)}<Info tip={T.malTip} /></h3>
        {!!r?.porEscuchar && !sinMusica && <p className="muted">{T.malFaltan(r.porEscuchar)}</p>}
        {r && !r.suenanMal.n && !r.porEscuchar && <p className="muted">{sinMusica ? T.malSinMusica : T.malNada}</p>}
        {/* el botón va arriba de los ejemplos: en una notebook quedaba fuera de la vista (recorrido del 11/12) */}
        {!!r && r.suenanMal.n - r.noSeMandan.n > 0 && <div className="row">
          <Boton disabled={!!mandando} onClick={() => mandar('calidad')} title={T.mandarTip}>{mandando === 'calidad' ? T.mandando : T.mandarMal(r.suenanMal.n - r.noSeMandan.n)}</Boton>
          {bajando && <span className="small muted">{T.seSuma}</span>}
        </div>}
        <Ejemplos xs={r?.suenanMal.ejemplos ?? []} mas={(r?.suenanMal.n ?? 0) - (r?.suenanMal.ejemplos.length ?? 0)} onVer={() => onGo('wishlist')} />
        {!!r?.noSeMandan.n && (
          <details className="son-otros">
            <summary>{T.noSeMandan(r.noSeMandan.n)}<Info tip={T.noSeMandanTip} /></summary>
            {r.noSeMandan.grupos.map((g) => (
              <div key={g.motivo}>
                <p className="small"><b>{g.motivo}</b> · {n(g.temas.length)}</p>
                <ul className="son-lista">{g.temas.slice(0, 30).map((x) => <li key={x.key}><b className="ellipsis">{artistaYTitulo(x.artist, x.title, ' — ')}</b></li>)}</ul>
                {g.temas.length > 30 && <p className="muted small">{T.masAfuera(g.temas.length - 30)}</p>}
              </div>
            ))}
            <Boton variant="ghost" disabled={!!mandando} onClick={() => mandar('calidadAfuera')}>{mandando === 'calidadAfuera' ? T.mandando : T.mandarIgual(r.noSeMandan.n)}</Boton>
          </details>
        )}
      </section>

      <section className="son-parte">
        <h3>{T.faltanTitulo(r && r.faltan.n)}<Info tip={T.faltanTip} /></h3>
        {r && !r.faltan.n && <p className="muted">{T.faltanNada}</p>}
        {!!r?.faltan.van && <div className="row">
          <Boton variant="ghost" disabled={!!mandando} onClick={() => mandar('faltan')} title={T.mandarTip}>{mandando === 'faltan' ? T.mandando : T.mandarFaltan(r.faltan.van)}</Boton>
        </div>}
        <Ejemplos xs={r?.faltan.ejemplos ?? []} mas={(r?.faltan.n ?? 0) - (r?.faltan.ejemplos.length ?? 0)} onVer={() => onGo('requests')} />
        <DiscosQueFaltan grupos={discos} />
      </section>

      <section className="son-parte">
        <h3>{T.llegaronTitulo}<Info tip={T.llegaronTip} /></h3>
        {r && !r.bandeja && <p className="muted">{sinLlegadas(r.napiaBaja)}</p>}
        {l && r?.bandeja && !l.mejores.length && !l.nuevos && !l.otros.length && <p className="muted">{l.revisando ? T.revisando(l.revisando) : T.nadaTodavia}</p>}
        {l && l.mejores.length > 0 && (
          <div className="son-llegaron">
            <p className="small">{T.mejoresTexto(l.enLista)}<Info tip={T.mejoresTip} /></p>
            <ul className="son-lista">
              {l.mejores.map((m) => (
                <li key={m.path}>
                  <label><input type="checkbox" checked={m.decision !== 'apagado'} onChange={(e) => tildar(m.fileId!, e.target.checked)} />
                    <TemaFicha id={m.fileId} className="ellipsis" title={m.rel ?? undefined}><b>{m.rel?.split('/').pop()}</b></TemaFicha></label>
                  <span className="muted small ellipsis">{m.frase}</span>
                </li>
              ))}
            </ul>
            {l.enLista > 0 && <ConfirmarBoton variant="aplicar" pregunta={T.aplicarPreg(l.enLista)} deshacer="historial" si={T.siAplicar} onSi={aplicar}>{T.aplicar(l.enLista)}</ConfirmarBoton>}
          </div>
        )}
        {l && l.revisando > 0 && (l.mejores.length > 0 || l.otros.length > 0) && <p className="small muted">{T.revisando(l.revisando)}</p>}
        {res && <Resultado r={res} onCerrar={() => setRes(null)} />}
        {l && l.nuevos > 0 && <div className="row"><span>{T.nuevos(l.nuevos)}{(l.pasan ?? 0) > l.nuevos && ` ${T.conSuDisco(l.pasan!)}`}</span><Boton variant="ghost" onClick={() => setPasar(true)}>{T.pasar} ({n(l.pasan ?? l.nuevos)})</Boton></div>}
        {l && l.otros.length > 0 && (
          <details className="son-otros">
            <summary>{[l.noSirven && T.noSirven(l.noSirven), l.mirar && T.paraMirar(l.mirar), l.conError && T.conError(l.conError)].filter(Boolean).join(' · ') || T.otros(l.otrosN)}</summary>
            <ul className="son-lista">{l.otros.map((o) => <li key={o.path}><b className="ellipsis">{o.name}</b><span className="muted small ellipsis">{o.frase}</span></li>)}</ul>
            {l.otrosN > l.otros.length && <p className="muted small">{T.otrosMas(l.otrosN - l.otros.length)}</p>}
            <button className="link" onClick={() => onGo('inbox')}>{T.verBandeja}</button>
          </details>
        )}
      </section>

      <RastroBajadas pedido={rastro} />

      <section className="son-parte son-arreglos">
        <h3>{T.arreglosTitulo}<Info tip={T.arreglosTip} /></h3>
        <div className="son-tarjetas">
          <button className="son-tarjeta" onClick={() => onGo('volumen')}><b>{T.volumen}</b><span className="muted small">{T.volumenTexto}</span></button>
          <button className="son-tarjeta" onClick={() => onGo('silencios')}><b>{T.silencios}</b><span className="muted small">{T.silenciosTexto}</span></button>
        </div>
      </section>
      {r && !r.suenanMal.n && !r.porEscuchar && !r.faltan.n && !l?.mejores.length && <Aviso tone="ok">{T.todoBien}</Aviso>}
      {pasar && <InboxAddModal onClose={() => setPasar(false)} onDone={(x) => { setPasar(false); setRes(x); void cargar() }} />}
    </div>
  )
}

/** Unos ejemplos, cada uno con su frase, y "Ver los N" para la lista entera. */
function Ejemplos({ xs, mas, onVer }: { xs: EjemploSonido[]; mas: number; onVer: () => void }) {
  if (!xs.length) return null
  return (
    <>
      <ul className="son-lista">{xs.map((x) => <li key={x.key}><b className="ellipsis">{artistaYTitulo(x.artist, x.title, ' — ')}</b><span className="muted small ellipsis">{x.frase}</span></li>)}</ul>
      {mas > 0 && <button className="link small" onClick={onVer}>{T.verTodos(n(xs.length + mas))}</button>}
    </>
  )
}
