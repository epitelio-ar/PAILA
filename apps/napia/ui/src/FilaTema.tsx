// Un tema de la lista que baja (Bajando, NAPIA): la tapa, el nombre, el artista y, a la derecha, en qué anda con palabras de todos los días
// («Bajando 72 %», «Probando con otra persona», «Revisando cómo suena», «Llegó» con su nota). Lo que terminó mal dice por qué abajo del
// nombre y trae su salida. Los íconos chicos (verlo en PAILA, sacarlo de la lista) están siempre: también con el teclado o el dedo.
import type { ReactNode } from 'react'
import { Barra, Icon, Nota, TapaDeDisco, type TonoPildora } from '@paila/diseno'
import type { TrackProgress } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { faltaPasar } from '@paila/shared/napia-en-curso'
import { filaCalidad } from './Calidad'
import { subAnuncio } from './Fuentes'
import { enCola, grupoDe, truchoEsperando } from './grupos'
import { estadoDeTema, n } from './textos'

const T = textos({
  preparando: { es: 'Preparando…', en: 'Getting ready…' },
  bajando: { es: 'Bajando', en: 'Downloading' },
  otraPersona: { es: 'Probando con otra persona', en: 'Trying someone else' },
  revisando: { es: 'Revisando cómo suena', en: 'Checking how it sounds' },
  cola: { es: 'En la cola de quien lo tiene', en: 'In the queue of whoever has it' },
  llego: { es: 'Llegó', en: 'Arrived' },
  porCiento: { es: (p: string) => `${p} %`, en: (p: string) => `${p}%` },
  // bajó con la carpeta entera de un disco y falta mirarlo: no «llegó» (E177)
  sinRevisar: { es: 'Bajado, falta revisar', en: 'Downloaded, not checked' },
  sinRevisarSub: { es: 'Se revisa y pasa a la lista cuando termina de bajar la carpeta', en: 'It is checked and moved to the list when the folder finishes downloading' },
  // bajó y sirve, pero el archivo todavía no está en la carpeta de la lista (E211)
  sinPasar: { es: 'Bajado, falta pasarlo', en: 'Downloaded, not moved yet' },
  sinPasarSub: {
    es: 'No se pudo pasar a tu carpeta: el archivo está en uso, o el disco está lleno o desconectado. NAPIA sigue probando.',
    en: "It couldn't be moved to your folder: the file is in use, or the disk is full or disconnected. NAPIA keeps trying.",
  },
  loElegiste: { es: 'la elegiste vos', en: 'you picked it' },
  enEspera: { es: 'En espera', en: 'Waiting' },
  cualTeSirve: { es: 'Lo tienen, pero no como lo pediste. ¿Cuál te sirve?', en: 'People have it, but not the way you asked for it. Which one works for you?' },
  noComo: { es: 'Lo tienen, pero no como lo pediste', en: 'People have it, but not the way you asked for it' },
  sacar: { es: 'Sacar de la lista', en: 'Take off the list' },
  sacarTip: { es: 'No se busca más en esta lista (lo que ya bajó queda).', en: "It isn't searched for anymore in this list (what already arrived stays)." },
})

export const noComoLoPediste = (): string => T.noComo

interface Vista { tono: TonoPildora; dice: ReactNode; sub: string | null; avance?: number | null }
/** Cómo se lee un tema: a la derecha y abajo del nombre. */
export function vistaDe(t: TrackProgress, preparando = false): Vista {
  const k = filaCalidad(t), e = estadoDeTema(t), g = grupoDe(t), c = t.calidad
  if (t.faltaRevisar && c?.estado !== 'revisando' && c?.estado !== 'otraFuente') return { tono: 'info', dice: T.sinRevisar, sub: T.sinRevisarSub }
  if (faltaPasar(t)) return { tono: 'atencion', dice: T.sinPasar, sub: T.sinPasarSub }
  if (c?.estado === 'revisando') return { tono: 'neutro', dice: T.revisando, sub: c.intentos ? k!.sub : null }
  if (c?.estado === 'otraFuente') return { tono: 'neutro', dice: T.otraPersona, sub: k!.sub, avance: c.avance ?? undefined }
  if (g === 'elegir') return { tono: 'atencion', dice: null, sub: t.elegido ? t.detail ?? k?.sub ?? T.noComo : T.noComo }
  // elegido, y espera que termine la lista que baja (Bajada.tsx)
  if (t.elegido && t.state === 'cancelado' && t.detail) return { tono: 'neutro', dice: T.enEspera, sub: t.detail }
  if (g === 'listo') {
    // «Nota A · Se escucha bien…» ya lo dice la nota de la derecha; sí se dice si es mejor que la tuya o no se pudo revisar
    const sub = c?.estado === 'buena' && !c.tuya ? t.format?.toUpperCase() ?? null : k?.sub || t.format?.toUpperCase() || null
    return { tono: 'ok', dice: <><Icon name="check" size={15} />{t.state === 'yaEstaba' ? e.label : T.llego}{c?.nota && <Nota grade={c.nota} />}</>, sub: [t.detail ?? sub, t.elegido && T.loElegiste].filter(Boolean).join(' · ') || null }
  }
  if (enCola(t)) return { tono: 'neutro', dice: T.cola, sub: t.detail }
  if (t.state === 'bajando') return { tono: 'neutro', dice: T.bajando, sub: t.detail ?? (subAnuncio(t) || null), avance: t.percent ?? 0 }
  if (preparando && t.state === 'espera') return { tono: 'neutro', dice: T.preparando, sub: t.detail }
  return { tono: k?.tone ?? e.tone, dice: k?.label ?? e.label, sub: t.detail ?? (k?.sub || e.sub || null) }
}

/** ¿Se puede sacar con la X? Lo que todavía no empezó a llegar: espera, se busca, espera su turno en la cola de alguien, o llegó trucho y espera otra fuente. */
export const sacable = (t: TrackProgress) => !t.sacado && (t.state === 'espera' || t.state === 'buscando' || (t.state === 'bajando' && !t.bytes) || truchoEsperando(t))

interface Props {
  t: TrackProgress
  tapa: string | null
  preparando?: boolean
  /** Lo que se puede hacer con el tema (elegir cuál, buscarlo de otra forma, verlo en PAILA). */
  accion?: ReactNode
  onSacar?: () => void
  /** Abajo del renglón: las versiones para elegir. */
  children?: ReactNode
}

export default function FilaTema({ t, tapa, preparando, accion, onSacar, children }: Props) {
  const v = vistaDe(t, preparando)
  return (
    <div className={`fila-tema ft-${v.tono}${children ? ' abierta' : ''}`}>
      <div className="fila-tema-renglon">
        <TapaDeDisco src={tapa} nombre={t.artist || t.title} lado={38} />
        <span className="fila-tema-que"><b className="ellipsis" title={t.title}>{t.title}</b><span className="muted fila-tema-sub">{[t.artist, children && !t.elegido ? T.cualTeSirve : v.sub].filter(Boolean).join(' · ')}</span></span>
        {v.dice && <span className="fila-tema-dice">{v.dice}</span>}
        {v.avance !== undefined && <span className="fila-tema-va"><Barra value={v.avance} /><span className="num">{T.porCiento(n(Math.round(v.avance ?? 0)))}</span></span>}
        {accion}
        {onSacar && sacable(t) && <button type="button" className="fila-tema-icono" onClick={onSacar} title={`${T.sacar}: ${T.sacarTip}`} aria-label={T.sacar}><Icon name="close" size={14} /></button>}
      </div>
      {children}
    </div>
  )
}
