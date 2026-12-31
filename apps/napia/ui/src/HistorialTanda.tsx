// Una tanda del Historial de NAPIA (rediseño del 14/12, el autor: «el historial me abruma»): un renglón plegado con la fecha, la
// lista y «bajados N · no se consiguieron M»; adentro, lo bajado compacto (tema · artista · formato) con abrir la carpeta y pasarlo a
// tu música (la Bandeja de PAILA), y lo que no se consiguió agrupado por motivo, cada grupo con «Buscar de otra forma». Los detalles
// (cuánto tardó, lo que ya estaba, los reemplazados, el motivo exacto de cada tema) van en la ⓘ o al pasar el mouse.
import type { EntradaHistorial, EstadoFalta } from '@paila/shared/napia'
import { eraNoMusica, escucharTip, fraseDeAntes, fraseEscuchar, noConseguidosDe } from '@paila/shared/napia-en-curso'
import { comoTermino } from '@paila/shared/napia-fin'
import { Boton, Info, Pildora } from '@paila/diseno'
import { cant, fechaHora, num, textos } from '@paila/shared/idioma'
import type { ParaReintentar } from './Reintentar'
import { n } from './textos'

const T = textos({
  bajados: { es: (x: number) => cant(x, 'bajado', 'bajados'), en: (x: number) => `${num(x)} downloaded` },
  sinRevisar: { es: (x: number) => `${num(x)} sin revisar`, en: (x: number) => `${num(x)} unchecked` },
  noConseguidos: { es: (x: number) => `${num(x)} ${x === 1 ? 'no se consiguió' : 'no se consiguieron'}`, en: (x: number) => `${num(x)} couldn't be obtained` },
  otraBusqueda: { es: 'Otra búsqueda', en: 'Another search' },
  cortada: { es: 'Parada', en: 'Stopped' },
  seFreno: { es: 'Se frenó', en: 'Paused' },
  sinTerminar: { es: (x: number) => `${cant(x, 'quedó', 'quedaron')} sin buscar`, en: (x: number) => `${x} not searched` },
  sinTerminarTip: { es: 'La lista no llegó al final: la paraste vos o se frenó sola (se cortó internet, Soulseek no dejó entrar). Lo que llegó hasta ahí está.', en: "The list didn't get to the end: you stopped it or it stopped on its own. What arrived up to then is there." },
  detalle: {
    es: (d: { tardo: string; ya: number; enPaila: number; reemp: number; sinRevisar: number }) => `Tardó ${d.tardo}.${d.sinRevisar ? ` ${cant(d.sinRevisar, 'llegó sin poder revisarse', 'llegaron sin poder revisarse')}: miralos en PAILA.` : ''}${d.ya ? ` ${cant(d.ya, 'ya estaba bajado', 'ya estaban bajados')} de antes.` : ''}${d.enPaila ? ` ${cant(d.enPaila, 'ya lo tenías', 'ya los tenías')} en PAILA.` : ''}${d.reemp ? ` ${cant(d.reemp, 'llegó trucho y se reemplazó', 'llegaron truchos y se reemplazaron')} por otra fuente.` : ''}`,
    en: (d: { tardo: string; ya: number; enPaila: number; reemp: number; sinRevisar: number }) => `Took ${d.tardo}.${d.sinRevisar ? ` ${d.sinRevisar} arrived but couldn't be checked: look at them in PAILA.` : ''}${d.ya ? ` ${d.ya} already downloaded before.` : ''}${d.enPaila ? ` ${d.enPaila} already in PAILA.` : ''}${d.reemp ? ` ${d.reemp} arrived bogus and were replaced from another source.` : ''}`,
  },
  menosMinuto: { es: 'menos de un minuto', en: 'less than a minute' },
  minutos: { es: (m: string) => `${m} min`, en: (m: string) => `${m} min` },
  horas: { es: (h: string) => `${h} h`, en: (h: string) => `${h} h` },
  llegaron: { es: 'Lo que llegó', en: 'What arrived' },
  abrirCarpeta: { es: 'Abrir la carpeta', en: 'Open folder' },
  pasar: { es: 'Pasar a tu música', en: 'Move to your music' },
  pasarTip: { es: 'Abre la Bandeja de PAILA con lo que llegó a esta carpeta: desde ahí lo revisás y lo pasás a tu música', en: "Opens PAILA's Inbox with what arrived in this folder: from there you check it and move it to your music" },
  armar: { es: 'Armar la playlist', en: 'Make the playlist' },
  armarTip: { es: 'La arma en PAILA con todo lo que llegó. Antes te muestra cómo queda.', en: "Makes it in PAILA with everything that arrived. It shows you how it looks first." },
  seguir: { es: 'Seguir', en: 'Continue' },
  seguirTip: { es: 'Retoma la lista donde quedó: lo que ya llegó no se baja de nuevo.', en: "Picks the list up where it stopped: what already arrived isn't downloaded again." },
  rastro: { es: 'Dónde quedó', en: 'Where it ended up' },
  rastroTip: { es: 'Abre la Bandeja de PAILA: dónde quedó cada tema que llegó con esta lista (en tu Música, en la papelera, si reemplazó a uno tuyo).', en: "Opens PAILA's Inbox: where each track that arrived with this list ended up." },
  sacar: { es: 'Sacar del historial', en: 'Remove from history' },
  sacarTip: { es: 'La saca del historial. No borra ningún tema.', en: "Removes it from the history. It doesn't delete any track." },
  noEncontrado: { es: (x: number) => cant(x, 'no lo tenía nadie', 'no los tenía nadie'), en: (x: number) => `${x} nobody had` },
  otraVersion: { es: (x: number) => cant(x, 'solo apareció en otra versión', 'solo aparecieron en otra versión'), en: (x: number) => `${x} only in another version` },
  fallo: { es: (x: number) => cant(x, 'no se pudo bajar', 'no se pudieron bajar'), en: (x: number) => `${x} couldn't be downloaded` },
  soloFalsa: { es: (x: number) => cant(x, 'solo llegó trucho', 'solo llegaron truchos'), en: (x: number) => `${x} only arrived bogus` },
  noEsMusica: { es: (x: number) => cant(x, 'solo llegó en archivos que no eran música', 'solo llegaron en archivos que no eran música'), en: (x: number) => `${x} only arrived as files that weren't music` },
  sinMejor: { es: (x: number) => cant(x, 'no había uno mejor que el tuyo', 'no había mejores que los tuyos'), en: (x: number) => `${x} no better than yours` },
  buscarEstos: { es: 'Buscar de otra forma…', en: 'Search another way…' },
  buscarEstosTip: { es: 'Te propone búsquedas concretas para cada uno (sin paréntesis, solo el primer artista, palabras clave) o la escribís vos', en: 'Suggests concrete searches for each one (without brackets, only the first artist, keywords) or you type your own' },
  ymas: { es: (c: string) => `y ${c} más`, en: (c: string) => `and ${c} more` },
})

export type Filtro = 'todo' | 'bajados' | 'faltan'
type Motivo = 'noEncontrado' | 'otraVersion' | 'fallo' | 'soloFalsa' | 'noEsMusica' | 'sinMejor'
const MOTIVOS: Motivo[] = ['noEncontrado', 'otraVersion', 'fallo', 'soloFalsa', 'noEsMusica', 'sinMejor']
type Faltan = EntradaHistorial['faltan']

/**
 * El motivo de un tema que no se consiguió (lo que solo apareció en otra versión quedó en «descartados»). Lo que solo llegó en
 * archivos que no eran música o en otra versión va aparte de lo trucho: se guarda con el mismo estado y con su `motivo`. Las entradas de
 * antes del 25/12 no lo traen y se reconocen por el detalle (la otra versión se guardaba como «no encontrado»: E211).
 */
export const motivoDe = (t: { estado: EstadoFalta; detalle: string | null; motivo?: string }): Motivo =>
  t.motivo === 'otraVersion' || (t.estado === 'noEncontrado' && /descartados/.test(t.detalle ?? '')) ? 'otraVersion' : t.estado === 'soloFalsa' && (t.motivo === 'noEsMusica' || eraNoMusica(t.detalle)) ? 'noEsMusica' : t.estado
/** Lo que no se consiguió, agrupado por motivo y en el orden de MOTIVOS (sin grupos vacíos). */
export function porMotivo(faltan: Faltan): { motivo: Motivo; temas: Faltan }[] {
  return MOTIVOS.map((motivo) => ({ motivo, temas: faltan.filter((t) => motivoDe(t) === motivo) })).filter((g) => g.temas.length)
}
/** MP3, FLAC… del nombre del archivo. */
export const formato = (p: string | null) => p?.match(/\.([a-z0-9]{2,4})$/i)?.[1].toUpperCase() ?? ''

const cuando = (iso: string) => fechaHora(iso, { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })
const tardo = (a: string, b: string) => { const m = Math.round((Date.parse(b) - Date.parse(a)) / 60_000); return m < 1 ? T.menosMinuto : m < 120 ? T.minutos(n(m)) : T.horas(num(m / 60, { maximumFractionDigits: 1 })) }
const MAX = 60

interface Props {
  e: EntradaHistorial
  abierta: boolean
  filtro: Filtro
  /** Lo escrito en la búsqueda (ya en minúscula): solo los temas que lo tienen. */
  busca: string
  seguir: boolean
  /** Con el filtro «No conseguidos»: los que siguen faltando, cada tema una sola vez (napia-cuantos.ts). Sin filtro se ve todo lo que pasó. */
  pendientes: Faltan
  /** Los que ya estaban en la carpeta sin que nadie lo dijera, y no figuran en otra entrada: van con lo que llegó. */
  deAntes: EntradaHistorial['llegaron']
  onCambio: (h: EntradaHistorial[]) => void
  onVerEnPaila: (folder: string) => void
  onReintentar: (p: ParaReintentar) => void
  onSeguir: (tandaId: string) => void
  onVerRastro: (id: string) => void
  /** Pide su playlist (sin nada: es de otra entrada, o no hay con qué). */
  onArmar?: () => void
}

const tiene = (busca: string, t: { artist: string; title: string }) => !busca || `${t.artist} ${t.title}`.toLowerCase().includes(busca)

/** Lo que hay que saber de un tema sin pasar el mouse: que quedó otra copia sin mirar porque estaba en uso. */
const Avisos = ({ temas }: { temas: { title: string; aviso?: string }[] }) => <>{temas.filter((t) => t.aviso).slice(0, MAX).map((t, i) => <p key={i} className="small"><b>{t.title}</b>: {t.aviso}</p>)}</>

export function HistorialTanda({ e, abierta, filtro, busca, seguir, pendientes, deAntes, ...p }: Props) {
  const fin = comoTermino(e)
  const nombreCoincide = !!busca && e.lista.toLowerCase().includes(busca)
  const llegaron = filtro === 'faltan' ? [] : [...e.llegaron, ...deAntes].filter((t) => nombreCoincide || tiene(busca, t))
  const faltan = filtro === 'bajados' ? [] : (filtro === 'faltan' ? pendientes : e.faltan).filter((t) => nombreCoincide || tiene(busca, t))
  const escuchar = (e.paraEscuchar ?? []).filter((t) => filtro === 'todo' && (nombreCoincide || tiene(busca, t))), nEscuchar = e.paraEscuchar?.length ?? 0
  const noConseguidos = noConseguidosDe(e), bajados = e.bajados + deAntes.length
  const tip = T.detalle({ tardo: tardo(e.inicio, e.fin), ya: Math.max(0, e.yaEstaban - deAntes.length), enPaila: e.yaEnPaila, reemp: e.reemplazados ?? 0, sinRevisar: e.sinRevisar ?? 0 }) + (e.problema ? ` ${e.problema}` : '')
  return (
    <details className="hist-tanda" open={abierta}>
      <summary className="hist-cab">
        <span className="hist-fecha muted small num">{cuando(e.inicio)}</span>
        <b className="hist-nombre dos-renglones" title={e.lista}>{e.lista}</b>
        {e.reintento && <Pildora>{T.otraBusqueda}</Pildora>}
        {e.cortada && <Pildora>{T.cortada}</Pildora>}
        {!e.cortada && (e.problema || fin.como === 'frenada') && <Pildora tone="error">{T.seFreno}</Pildora>}
        {fin.como !== 'terminada' && fin.sinTerminar > 0 && <Pildora tone="atencion" title={T.sinTerminarTip}>{T.sinTerminar(fin.sinTerminar)}</Pildora>}
        <span className="hist-cifras small push-right">{(bajados > 0 || (noConseguidos === 0 && !nEscuchar)) && <span className="hist-ok">{T.bajados(bajados)}{deAntes.length > 0 && ` ${fraseDeAntes(deAntes.length, bajados, !!e.porCorte)}`}{!!e.sinRevisar && ` (${T.sinRevisar(e.sinRevisar)})`}</span>}{nEscuchar > 0 && <>{bajados > 0 && ' · '}<span title={escucharTip()}>{fraseEscuchar(nEscuchar)}</span></>}{(bajados > 0 || nEscuchar > 0) && noConseguidos > 0 && ' · '}{noConseguidos > 0 && <span className="hist-mal">{T.noConseguidos(noConseguidos)}</span>}</span>
        <Info tip={tip} />
      </summary>
      <div className="hist-cuerpo">
        <div className="row hist-acciones">
          {e.carpeta && <Boton size="sm" variant="ghost" onClick={() => window.napia.openFolder(e.carpeta!)} title={e.carpeta}>{T.abrirCarpeta}</Boton>}
          {e.carpeta && (bajados > 0 || nEscuchar > 0) && <Boton size="sm" onClick={() => p.onVerEnPaila(e.carpeta!)} title={T.pasarTip}>{T.pasar}</Boton>}
          {p.onArmar && <Boton size="sm" variant="ghost" onClick={p.onArmar} title={T.armarTip}>{T.armar}</Boton>}
          {seguir && e.tandaId && <Boton size="sm" onClick={() => p.onSeguir(e.tandaId)} title={T.seguirTip}>{T.seguir}</Boton>}
          {e.llegaron.some((t) => t.path) && <Boton size="sm" variant="ghost" onClick={() => p.onVerRastro(e.id)} title={T.rastroTip}>{T.rastro}</Boton>}
          <button className="link push-right muted small" onClick={async () => p.onCambio(await window.napia.sacarDelHistorial(e.id))} title={T.sacarTip}>{T.sacar}</button>
        </div>
        {llegaron.length > 0 && (
          <ul className="hist-temas">
            {llegaron.slice(0, MAX).map((t, i) => (
              <li key={i} title={t.path ?? undefined}><span className="dos-renglones">{t.title}</span><span className="muted dos-renglones">{t.artist}</span><span className="muted small">{formato(t.path)}</span></li>
            ))}
            {llegaron.length > MAX && <li className="muted small">{T.ymas(n(llegaron.length - MAX))}</li>}
          </ul>
        )}
        {escuchar.length > 0 && <>
          <p className="small"><b>{fraseEscuchar(escuchar.length)}</b><Info tip={escucharTip()} /></p>
          <ul className="hist-temas">
            {escuchar.slice(0, MAX).map((t, i) => (
              <li key={i} title={t.detalle ?? undefined}><span className="dos-renglones">{t.title}</span><span className="muted dos-renglones">{t.artist}</span><span className="muted small">{formato(t.path)}</span></li>
            ))}
            {escuchar.length > MAX && <li className="muted small">{T.ymas(n(escuchar.length - MAX))}</li>}
          </ul>
          <Avisos temas={escuchar} />
        </>}
        {porMotivo(faltan).map((g) => (
          <details key={g.motivo} className="hist-motivo">
            <summary><b className="hist-mal">{T[g.motivo](g.temas.length)}</b>
              <Boton size="sm" variant="ghost" title={T.buscarEstosTip} onClick={(x) => { x.preventDefault(); p.onReintentar({ nombre: e.lista, de: e.de ?? e.tandaId, faltan: g.temas }) }}>{T.buscarEstos}</Boton></summary>
            <ul className="hist-temas">
              {g.temas.slice(0, MAX).map((t, i) => <li key={i} title={t.detalle ?? undefined}><span className="dos-renglones">{t.title}</span><span className="muted dos-renglones">{t.artist}</span><span /></li>)}
              {g.temas.length > MAX && <li className="muted small">{T.ymas(n(g.temas.length - MAX))}</li>}
            </ul>
            <Avisos temas={g.temas} />
          </details>
        ))}
      </div>
    </details>
  )
}
