// «Ver qué hay en la red» (solo NAPIA; DECISIONES 12/12 L y 13/12): un botón al lado de lo que se va a bajar que le pregunta a
// Soulseek quién lo comparte ahora, sin bajar nada. Cuánta gente se dice con cuatro barras, como la señal del celular («Fácil de
// conseguir» … «No aparece ahora»); el número exacto va solo en la ⓘ (el autor, 13/12). Además dice en qué va a bajar con la
// calidad elegida, o que con esa calidad no alcanza, y cuándo se miró, porque cambia según quién esté conectado.
// La consulta tarda y a veces tiene que esperar (otra consulta, el ritmo que pide Soulseek, una bajada en curso): siempre se ve
// en qué anda y se puede cancelar. La persona no administra ningún cupo (el autor, 13/12): NAPIA reparte sola y, si hace falta,
// dice «en un momento»; el número de búsquedas solo está en una ⓘ. El orden lo lleva el programa (core/sockseek/enlared.ts).
import { useEffect, useState } from 'react'
import { bajaEn, type CalidadRed, type EnLaRed, type FaseRed, type RedApi, type RespuestaRed } from '@paila/shared/buscar'
import type { Calidad } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { Boton } from './Boton'
import { Icon } from './Icono'
import { Info } from './Info'

const T = textos({
  ver: { es: 'Ver qué hay en la red', en: 'See what’s on the network' },
  verTip: {
    es: 'Le pregunta a Soulseek (la red de donde baja NAPIA) quién comparte esto ahora. No baja nada. Tarda entre 3 y 15 segundos.',
    en: 'Asks Soulseek (the network NAPIA downloads from) who is sharing this right now. Nothing is downloaded. It takes 3 to 15 seconds.',
  },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  buscando: { es: (s: number) => `Preguntando en la red… ${s} s`, en: (s: number) => `Asking the network… ${s} s` },
  cola: { es: 'En fila: primero termina la otra consulta.', en: 'Queued: the other look finishes first.' },
  enUnMomento: { es: 'Pregunto en un momento…', en: 'Asking in a moment…' },
  enUnMomentoTip: { es: 'Soulseek frena a quien pregunta muy seguido (deja unas 34 búsquedas cada 4 minutos, entre bajadas y consultas). NAPIA lleva la cuenta y espera sola lo que haga falta: no hay que hacer nada.', en: 'Soulseek slows down whoever asks too often (it allows about 34 searches every 4 minutes, across downloads and looks). NAPIA keeps count and waits as needed: there is nothing for you to do.' },
  esperaBajada: { es: 'Pregunto apenas termine la bajada.', en: 'I’ll ask as soon as the download finishes.' },
  ocupado: { es: 'NAPIA está bajando: mirar ahora cortaría la bajada.', en: 'NAPIA is downloading: looking now would cut the download.' },
  ocupadoTip: { es: 'Soulseek deja entrar una sola vez con cada cuenta: preguntar ahora cortaría la bajada que está andando. Se puede dejar pedido y NAPIA pregunta sola cuando termine.', en: 'Soulseek lets each account in only once: asking now would cut the download in progress. You can leave it requested and NAPIA will ask by itself when it finishes.' },
  cuandoTermine: { es: 'Mirar cuando termine', en: 'Look when it finishes' },
  sinSockseek: { es: 'Falta sockseek, el programa que busca en la red (arriba dice qué hacer).', en: 'sockseek, the program that searches the network, is missing (see above for what to do).' },
  sinCuenta: { es: 'Falta la cuenta de Soulseek: se carga arriba, en «Cuenta de Soulseek».', en: 'The Soulseek account is missing: set it up above, under “Soulseek account”.' },
  sinRespuesta: { es: 'La red no contestó.', en: 'The network did not answer.' },
  sinConexion: { es: 'No hay conexión a internet.', en: 'There is no internet connection.' },
  deNuevo: { es: 'Probar de nuevo', en: 'Try again' },
  otraVez: { es: 'Volver a mirar', en: 'Look again' },
  conseguir: { es: (n: number) => ['No aparece ahora', 'Difícil de conseguir', 'Se consigue, con paciencia', 'Se consigue', 'Fácil de conseguir'][n], en: (n: number) => ['Not showing up right now', 'Hard to get', 'Can be found, with patience', 'Can be found', 'Easy to get'][n] },
  calidad: { es: (c: CalidadRed) => ({ flac24: 'FLAC 24 bits', flac: 'FLAC', mp3320: 'MP3 320', mp3: 'MP3', otro: 'otro formato' })[c], en: (c: CalidadRed) => ({ flac24: '24-bit FLAC', flac: 'FLAC', mp3320: 'MP3 320', mp3: 'MP3', otro: 'another format' })[c] },
  exige: { es: (c: Calidad) => ({ cualquiera: 'La que haya', buena: 'Buena calidad', sinperdida: 'Solo sin pérdida' })[c], en: (c: Calidad) => ({ cualquiera: 'Whatever is there', buena: 'Good quality', sinperdida: 'Lossless only' })[c] },
  baja: { es: (c: string) => `baja en ${c}`, en: (c: string) => `downloads as ${c}` },
  hasta: { es: (c: string) => `hasta ${c}`, en: (c: string) => `up to ${c}` },
  noBaja: { es: (exige: string) => `con «${exige}» no baja`, en: (exige: string) => `won’t download with “${exige}”` },
  noAlcanza: { es: (exige: string, hay: string) => `Con «${exige}» no baja: en la red hay hasta ${hay}. Se cambia en Opciones, más abajo.`, en: (exige: string, hay: string) => `With “${exige}” it won’t download: the network has up to ${hay}. Change it in Options, further down.` },
  nadaTip: { es: 'Soulseek es gente compartiendo: lo que hoy no aparece puede aparecer cuando se conecte quien lo tiene. Igual se puede dejar bajando: NAPIA insiste.', en: 'Soulseek is people sharing: what is missing today may show up when whoever has it connects. You can still leave it downloading: NAPIA keeps trying.' },
  detalle: {
    es: (r: EnLaRed) => `Ahora lo ${r.personas === 1 ? 'comparte' : 'comparten'} ${cant(r.personas, 'persona', 'personas')}; ${r.conLugar} con lugar libre para bajar ya. Cuenta todo lo que coincide con esas palabras (también otras versiones). FLAC es la calidad sin pérdida; MP3 320, la mejor de las comprimidas. Cambia según quién esté conectado.`,
    en: (r: EnLaRed) => `Right now ${cant(r.personas, 'person is', 'people are')} sharing it; ${r.conLugar} with a free slot to download now. It counts everything matching those words (other versions too). FLAC is lossless quality; MP3 320 is the best compressed one. It changes with who is online.`,
  },
  barrasVoz: { es: (n: number) => `${n} de 4`, en: (n: number) => `${n} of 4` },
  hace: { es: (min: number) => (min < 1 ? 'recién' : `hace ${min} min`), en: (min: number) => (min < 1 ? 'just now' : `${min} min ago`) },
})

function Barras({ nivel }: { nivel: number }) {
  return <span className="red-barras" data-nivel={nivel} role="img" aria-label={T.barrasVoz(nivel)}>{[1, 2, 3, 4].map((i) => <i key={i} className={i <= nivel ? 'on' : ''} />)}</span>
}

/** La hora, que avanza sola mientras hay algo que cuenta segundos o minutos en pantalla. */
function useAhora(cada: number | null) {
  const [ahora, setAhora] = useState(() => Date.now())
  useEffect(() => {
    if (!cada) return
    setAhora(Date.now())
    const t = setInterval(() => setAhora(Date.now()), cada)
    return () => clearInterval(t)
  }, [cada])
  return ahora
}

function Resumen({ r, exige, ahora }: { r: EnLaRed; exige?: Calidad; ahora: number }) {
  const mejor = r.calidades[0], baja = exige ? bajaEn(exige, r.calidades) : mejor
  return <>
    <span className="red-junto"><Barras nivel={r.nivel} /><b className="small">{T.conseguir(r.nivel)}</b></span>
    {mejor && baja && <span className="red-junto muted small">{exige ? T.baja(T.calidad(baja)) : T.hasta(T.calidad(mejor))}</span>}
    <span className="red-junto muted small">{T.hace(Math.floor(Math.max(0, ahora - r.cuando) / 60_000))}<Info tip={r.nivel ? T.detalle(r) : T.nadaTip} /></span>
    {mejor && !baja && exige && <span className="red-aviso small">{T.noAlcanza(T.exige(exige), T.calidad(mejor))}</span>}
  </>
}

/** La señal corta de un tema en una lista revisada (NAPIA, «Revisar la lista»): las barras y en qué baja, o que no aparece. */
export function SenalRed({ r, exige }: { r: EnLaRed; exige?: Calidad }) {
  const baja = exige ? bajaEn(exige, r.calidades) : r.calidades[0]
  return <span className="red-junto small" title={r.nivel ? T.detalle(r) : T.nadaTip}>
    <Barras nivel={r.nivel} />
    <span className="muted">{!r.nivel ? T.conseguir(0) : baja ? T.baja(T.calidad(baja)) : T.noBaja(T.exige(exige ?? 'buena'))}</span>
  </span>
}

type Estado = null | { pedido: true; fase: FaseRed | null } | RespuestaRed | { error: 'sinConexion' }

/** El botón y, cuando contesta la red, el resumen. Sin `red` (PAILA), nada. */
export function EnLaRedBoton({ red, texto, exige }: { red?: RedApi; texto: string; exige?: Calidad }) {
  const [e, setE] = useState<Estado>(null)
  const pedido = !!e && 'pedido' in e, fase = pedido ? e.fase : null
  const ahora = useAhora(pedido ? 1000 : e && 'cuando' in e ? 20_000 : null)
  useEffect(() => { setE(null) }, [texto])
  useEffect(() => red?.onFase((t, f) => { if (t.trim().toLowerCase() === texto.trim().toLowerCase()) setE((x) => (x && 'pedido' in x ? { pedido: true, fase: f } : x)) }), [red, texto])
  if (!red) return null
  const mirar = (o: { deNuevo?: boolean; esperarBajada?: boolean } = {}) => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { setE({ error: 'sinConexion' }); return }
    setE({ pedido: true, fase: o.esperarBajada ? { fase: 'bajando' } : null })
    const de = texto
    void red.ver(de, o).then((r) => setE((x) => (de !== texto ? x : 'error' in r && r.error === 'cancelada' ? null : r)), () => setE({ error: 'sinRespuesta' }))
  }
  return (
    <div className="row bv-red" aria-live="polite">
      {e == null && <><Boton size="sm" variant="ghost" onClick={() => mirar()}><Icon name="search" size={14} /> {T.ver}</Boton><Info tip={T.verTip} /></>}
      {pedido && <>
        <span className="red-junto muted small" role="status">
          {(!fase || fase.fase === 'buscando') && <span className="spinner mini" aria-hidden />}
          {!fase ? T.buscando(0) : fase.fase === 'buscando' ? T.buscando(Math.max(0, Math.round((ahora - fase.desde) / 1000))) : fase.fase === 'cola' ? T.cola : 'hasta' in fase ? T.enUnMomento : T.esperaBajada}
          {fase && 'hasta' in fase && <Info tip={T.enUnMomentoTip} />}{fase?.fase === 'bajando' && <Info tip={T.ocupadoTip} />}
        </span>
        <button className="link small" onClick={() => { red.cancelar(texto); setE(null) }}>{T.cancelar}</button>
      </>}
      {e && 'error' in e && (e.error === 'ocupado'
        ? <><span className="red-junto muted small">{T.ocupado}<Info tip={T.ocupadoTip} /></span><Boton size="sm" variant="ghost" onClick={() => mirar({ esperarBajada: true })}>{T.cuandoTermine}</Boton></>
        : e.error !== 'cancelada' && <><span className="muted small">{T[e.error]}</span>{(e.error === 'sinRespuesta' || e.error === 'sinConexion') && <button className="link small" onClick={() => mirar({ deNuevo: true })}>{T.deNuevo}</button>}</>)}
      {e && 'cuando' in e && <><Resumen r={e} exige={exige} ahora={ahora} /><button className="link small" onClick={() => mirar({ deNuevo: true })}>{T.otraVez}</button></>}
    </div>
  )
}
