// El estado de NAPIA, siempre arriba en Sonido (DECISIONES 02/11; MASTERPLAN-5, 2.4): qué está bajando, cuánto falta, qué llegó trucho y
// lo último que pasó, sin cambiar de ventana. Lo dice el enlace de NAPIA (ipc/sonido.ts, cada 3 s). Solo si a NAPIA le falta algo que se
// hace allá (la cuenta de Soulseek, la carpeta), ofrece abrirla: es la única ida, y una sola vez.
import { artistaYTitulo } from '@paila/shared/nombre-tema'
import { useEffect, useState } from 'react'
import type { EstadoNapia } from '@paila/shared/types'
import { Aviso, Barra, Boton, Info, Pildora } from '@paila/diseno'
import { fraseDeAntes, fraseEscuchar } from '@paila/shared/napia-en-curso'
import { cant, textos } from '@paila/shared/idioma'
import { n } from './format'
import { BotonEscanear } from './escanear'
import { avisarError } from './toast'

const T = textos({
  sinNada: { es: 'NAPIA no está bajando nada.', en: 'NAPIA is not downloading anything.' },
  napiaTip: {
    es: 'NAPIA es la compañera de PAILA que baja de Soulseek lo que le pedís. Desde acá le mandás lo que suena mal o te falta y la dejás bajando: no hace falta ir a su ventana. Lo que llega lo revisa la Bandeja.',
    en: "NAPIA is PAILA's companion that downloads from Soulseek what you ask for. From here you send it what sounds bad or is missing and leave it downloading: no need to go to its window. What arrives is checked by the Inbox.",
  },
  bajando: { es: (l: string) => `NAPIA está bajando «${l}»`, en: (l: string) => `NAPIA is downloading «${l}»` },
  avance: { es: (h: string, t: string) => `${h} de ${t}`, en: (h: string, t: string) => `${h} of ${t}` },
  llegaron: { es: (k: number) => cant(k, 'llegó', 'llegaron'), en: (k: number) => `${n(k)} arrived` },
  // temas con al menos una copia que no sirvió (cuentaCalidad, en core/sockseek/control-partes.ts): algunos ya se reemplazaron y de otros
  // no hay más copias, así que no dice que eran todos truchos ni que se sigue buscando (E211)
  truchos: { es: (k: number) => `${n(k)} con una copia que no servía`, en: (k: number) => `${n(k)} with a copy that was no good` },
  truchosTip: {
    es: 'Temas de los que una copia no servía: trucha (un MP3 inflado, o un falso sin pérdida, como un FLAC hecho de un MP3), otra versión que la pedida, o un archivo que no era música. NAPIA no la usa y prueba con otra, de otra persona.',
    en: "Tracks where one copy was no good: bogus (an inflated MP3, or a fake lossless, like a FLAC made from an MP3), another version than the one requested, or a file that wasn't music. NAPIA doesn't use it and tries another one, from someone else.",
  },
  noEstan: { es: (k: number) => cant(k, 'no está', 'no están'), en: (k: number) => `${n(k)} not found` },
  faltan: { es: (k: number) => `faltan ${n(k)}`, en: (k: number) => `${n(k)} to go` },
  // la carpeta entera de un disco: lo que ya bajó y NAPIA todavía no revisó (no cuenta como llegado; sin esto la banda parecía frenada)
  sinRevisar: { es: (k: number) => (k === 1 ? '1 bajado, falta revisarlo' : `${n(k)} bajados, falta revisarlos`), en: (k: number) => `${n(k)} downloaded, not checked yet` },
  sinRevisarTip: {
    es: 'NAPIA está bajando el disco entero de una sola persona. Estos temas ya bajaron; cuando termina de bajar la carpeta, revisa la calidad de cada uno y recién ahí cuentan como llegados.',
    en: 'NAPIA is downloading the whole album from one person. These tracks are already downloaded; when the folder finishes, it checks the quality of each one and only then do they count as arrived.',
  },
  enEspera: { es: (k: number) => `y ${cant(k, 'lista espera', 'listas esperan')} después`, en: (k: number) => `and ${cant(k, 'list waits', 'lists wait')} after` },
  termino: {
    es: (l: string, b: number, f: number, e = 0, a = '') => `NAPIA terminó «${l}»: ${[b || !e ? (b ? cant(b, 'tema llegó', 'temas llegaron') + a : 'no llegó ninguno') : '', e ? fraseEscuchar(e) : ''].filter(Boolean).join(', ')}${f ? `, ${cant(f, 'no se consiguió', 'no se consiguieron')} (siguen en la lista)` : ''}.`,
    en: (l: string, b: number, f: number, e = 0, a = '') => `NAPIA finished «${l}»: ${[b || !e ? (b ? `${n(b)} arrived${a}` : 'nothing arrived') : '', e ? fraseEscuchar(e) : ''].filter(Boolean).join(', ')}${f ? `, ${n(f)} couldn't be obtained (still on the list)` : ''}.`,
  },
  cortada: { es: (l: string) => `NAPIA paró «${l}»: lo que falta sigue esperando.`, en: (l: string) => `NAPIA stopped «${l}»: what's left keeps waiting.` },
  falta: {
    es: (q: string) => `Para bajar, NAPIA necesita ${q}. Se hace una sola vez, en NAPIA.`,
    en: (q: string) => `To download, NAPIA needs ${q}. It's done only once, in NAPIA.`,
  },
  fSockseek: { es: 'sockseek (el programa que baja de Soulseek)', en: 'sockseek (the program that downloads from Soulseek)' },
  fCuenta: { es: 'tu cuenta de Soulseek', en: 'your Soulseek account' },
  fCarpeta: { es: 'que confirmes dónde guardar lo que baja', en: 'you to confirm where to save what it downloads' },
  abrir: { es: 'Abrir NAPIA', en: 'Open NAPIA' },
  ver: { es: 'Ver en NAPIA', en: 'See in NAPIA' },
  verLlegoTip: { es: 'Ver en la Bandeja lo que llegó de esta lista', en: 'See in the Inbox what arrived from this list' },
  // dónde quedó lo que llegó (core/llegada.ts): en la Bandeja, sumándose a Tu música o en su carpeta. El clic lleva ahí
  enBandeja: { es: ' Está en la Bandeja.', en: " It's in the Inbox." },
  enMusica: { es: ' PAILA lo está sumando a Tu música.', en: ' PAILA is adding it to Your music.' },
  yaEnMusica: { es: ' Ya está en Tu música.', en: " It's in Your music now." },
  discoAfuera: { es: ' Quedó en un disco de tu música que ahora no está conectado: aparece en Tu música cuando lo conectes.', en: " It's on a drive of your music that isn't connected now: it shows up in Your music when you connect it." },
  bandejaAfuera: { es: ' Quedó en la Bandeja, en un disco que ahora no está conectado: lo ves ahí cuando lo conectes.', en: " It's in the Inbox, on a drive that isn't connected now: you'll see it there when you connect it." },
  discoAfueraTip: { es: 'Ver Tu música: lo que llegó aparece ahí cuando conectes el disco', en: 'See Your music: what arrived shows up there once you connect the drive' },
  faltaEscanear: { es: ' Todavía no está en Tu música: escaneá para que aparezca.', en: " It isn't in Your music yet: scan to see it there." },
  enCarpeta: { es: (c: string) => ` Quedó en ${c}.`, en: (c: string) => ` It's in ${c}.` },
  verMusicaTip: { es: 'Ver Tu música: lo que llegó aparece ahí cuando PAILA termina de escanear', en: 'See Your music: what arrived shows up there when PAILA finishes scanning' },
  verMusicaYaTip: { es: 'Ver Tu música: lo que llegó ya está ahí', en: 'See Your music: what arrived is already there' },
  verMusicaFaltaTip: { es: 'Ver Tu música: lo que llegó aparece ahí después de tocar Escanear', en: 'See Your music: what arrived shows up there after you press Scan' },
  verCarpetaTip: { es: 'Abrir la carpeta donde quedó lo que llegó', en: 'Open the folder where what arrived ended up' },
  verTip: { es: 'Trae NAPIA adelante, por si querés ver cada tema o parar la bajada', en: 'Brings NAPIA to the front, in case you want to see each track or stop the download' },
})

const QUE: Record<NonNullable<EstadoNapia['falta']>, string> = { get sockseek() { return T.fSockseek }, get cuenta() { return T.fCuenta }, get carpeta() { return T.fCarpeta } }

/** El estado de NAPIA, al día (lo comparten la banda y la pantalla Sonido). */
export function useEstadoNapia() {
  const [e, setE] = useState<EstadoNapia | null>(null)
  useEffect(() => { void window.paila.napiaEstado().then(setE); return window.paila.onNapiaEstado(setE) }, [])
  return e
}

export default function NapiaBanda({ e }: { e: EstadoNapia | null }) {
  const ver = () => void window.paila.verNapia().catch(avisarError)
  if (e?.abierta && e.falta) {
    return <Aviso tone="atencion" className="son-banda">{T.falta(QUE[e.falta])} <Boton size="sm" onClick={ver}>{T.abrir}</Boton></Aviso>
  }
  // Soulseek no contesta, o algo frena a NAPIA: también se dice acá (el autor, 05/12: "si Soulseek no anda, hay que avisarlo")
  if (e?.abierta && e.problema) {
    return <Aviso tone="error" className="son-banda">{e.problema} <Boton size="sm" onClick={ver}>{T.abrir}</Boton></Aviso>
  }
  if (e?.corriendo) {
    const pct = e.total ? Math.round((e.hechos / e.total) * 100) : null, sinRevisar = e.sinRevisar ?? 0
    return (
      <div className="son-banda son-bajando" role="status">
        <div className="son-banda-fila">
          <b>{T.bajando(e.lista ?? 'NAPIA')}</b><Info tip={T.napiaTip} />
          <span className="muted small">{T.avance(n(e.hechos), n(e.total))}{sinRevisar > 0 && <span title={T.sinRevisarTip}> · {T.sinRevisar(sinRevisar)}</span>} · {T.faltan(Math.max(0, e.total - e.hechos - sinRevisar))}{e.enEspera ? ` · ${T.enEspera(e.enEspera)}` : ''}</span>
          <span className="push-right"><Boton size="sm" variant="ghost" onClick={ver} title={T.verTip}>{T.ver}</Boton></span>
        </div>
        <Barra value={pct} />
        <div className="son-banda-fila small">
          <Pildora tone="ok">{T.llegaron(e.bajados)}</Pildora>
          {e.truchos > 0 && <Pildora tone="atencion" title={T.truchosTip}>{T.truchos(e.truchos)}</Pildora>}
          {e.noEncontrados > 0 && <Pildora>{T.noEstan(e.noEncontrados)}</Pildora>}
        </div>
        {e.ultimos.length > 0 && (
          <ul className="son-ultimos small">
            {e.ultimos.slice(0, 3).map((u) => <li key={`${u.artist}|${u.title}`} className={`son-u-${u.estado}`}><b>{artistaYTitulo(u.artist, u.title, ' — ')}</b> <span className="muted">{u.frase}</span></li>)}
          </ul>
        )}
      </div>
    )
  }
  // tocarlo lleva a lo que llegó (el autor, 14/12: lo tocaba y no pasaba nada): la Bandeja con esa carpeta, Tu música si la carpeta
  // de NAPIA está adentro y nadie la vigila, o la carpeta misma si quedó afuera
  if (e?.fin) {
    const fin = e.fin, donde = fin.donde ?? 'bandeja', carpeta = fin.carpeta ?? fin.carpetaNapia ?? ''
    const verLlego = () => { if (donde !== 'afuera') window.dispatchEvent(new CustomEvent('paila:ir-bandeja', { detail: donde === 'musica' ? '?' : fin.carpeta ?? '' })); else if (carpeta) void window.paila.inboxReveal(carpeta).catch(avisarError) }
    const quedo = !(fin.bajados || fin.paraEscuchar) || !fin.donde ? '' : donde === 'bandeja' ? (fin.discoAfuera ? T.bandejaAfuera : T.enBandeja) : donde === 'musica' ? (fin.sumando === false ? T.yaEnMusica : fin.discoAfuera ? T.discoAfuera : fin.faltaEscanear ? T.faltaEscanear : T.enMusica) : carpeta ? T.enCarpeta(carpeta) : ''
    return (
      <div className="son-banda son-quieta small" role="status">
        <span>
          <button className="link" onClick={verLlego} title={donde === 'bandeja' ? T.verLlegoTip : donde === 'musica' ? (fin.sumando === false ? T.verMusicaYaTip : fin.discoAfuera ? T.discoAfueraTip : fin.faltaEscanear ? T.verMusicaFaltaTip : T.verMusicaTip) : T.verCarpetaTip}>{(fin.cortada ? T.cortada(fin.lista) : T.termino(fin.lista, fin.bajados, fin.noConseguidos, fin.paraEscuchar, fin.deAntes ? ` ${fraseDeAntes(fin.deAntes, fin.bajados, !!fin.porCorte)}` : '')) + quedo}</button>
          <Info tip={T.napiaTip} />
          {donde === 'musica' && fin.faltaEscanear && !fin.discoAfuera && fin.sumando !== false && <> <BotonEscanear /></>}
        </span>
      </div>
    )
  }
  return <div className="son-banda son-quieta small muted" role="status"><span>{T.sinNada}<Info tip={T.napiaTip} /></span></div>
}

/** La banda sola, con su estado (para Mejorar calidad y la Bandeja, que también son de Sonido). Con NAPIA quieta no se dibuja: «NAPIA
 * no está bajando nada» ya está en Sonido de un vistazo, y en una notebook esa caja dejaba Mejorar calidad sin ningún tema a la vista
 * (pasada de diseño, 13/12). Lo que importa (bajando, terminó, le falta algo, un problema) se sigue viendo. */
export function NapiaArriba() {
  const e = useEstadoNapia()
  const quieta = !e || (!e.corriendo && !e.fin && !(e.abierta && (e.falta || e.problema)))
  return quieta ? null : <NapiaBanda e={e} />
}
