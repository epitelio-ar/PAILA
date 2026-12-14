// NAPIA: «Revisar la lista» (G10, boceto aprobado el 13/12). Un botón optativo en la lista: pregunta en la red por cada tema, uno
// atrás del otro (la fila y el ritmo que pide Soulseek los lleva core/sockseek/enlared.ts), y cada renglón se llena con su señal.
// Al terminar, un resumen: cuántos se consiguen fácil, cuántos cuesta y cuántos no aparecen ahora. No saca ni cambia temas: solo
// informa. Lo revisado vale 10 minutos y «Bajar» lo usa (core/sockseek/mirado.ts): esos temas arrancan sin volver a buscar.
// La ⓘ del botón dice cuánto va a tardar con esa lista (en toda lista, sin umbral: decisión del 13/12). Se puede cancelar.
import { useEffect, useRef, useState } from 'react'
import { Barra, Boton, Info } from '@paila/diseno'
import type { EnLaRed, RespuestaRed } from '@paila/shared/buscar'
import type { Calidad } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { n } from './textos'

/** Lo que tarda cada tema, de punta a punta, con el ritmo de Soulseek (unas 34 búsquedas cada 4 minutos): medido el 13/12. */
const POR_TEMA_S = 7.5

const T = textos({
  revisar: { es: 'Revisar la lista', en: 'Check the list' },
  revisarTip: {
    es: (cuanto: string) => `Pregunta en la red por cada tema, sin bajar nada, y dice cuáles se consiguen fácil y cuáles no. Con esta lista tarda ${cuanto}. Es optativo: «Bajar» anda igual sin revisar. Lo revisado sirve 10 minutos: si bajás en ese rato, esos temas arrancan sin volver a buscar.`,
    en: (cuanto: string) => `Asks the network about each track, without downloading anything, and tells you which are easy to get and which aren’t. With this list it takes ${cuanto}. It’s optional: “Download” works the same without checking. What you check is good for 10 minutes: if you download within that time, those tracks start without searching again.`,
  },
  cuanto: {
    es: (min: number) => (min < 1 ? 'menos de un minuto' : min === 1 ? 'un minuto' : `unos ${min} minutos`),
    en: (min: number) => (min < 1 ? 'less than a minute' : min === 1 ? 'one minute' : `about ${min} minutes`),
  },
  revisando: { es: (i: string, de: string) => `Revisando ${i} de ${de}…`, en: (i: string, de: string) => `Checking ${i} of ${de}…` },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  otraVez: { es: 'Revisar de nuevo', en: 'Check again' },
  faciles: { es: (x: number) => cant(x, 'fácil', 'fáciles'), en: (x: number) => cant(x, 'easy', 'easy') },
  dificiles: { es: (x: number) => cant(x, 'difícil', 'difíciles'), en: (x: number) => cant(x, 'hard', 'hard') },
  noAparecen: { es: (x: number) => `${n(x)} no ${x === 1 ? 'aparece' : 'aparecen'} ahora`, en: (x: number) => `${n(x)} not showing up now` },
  sinRespuesta: { es: (x: number) => `${n(x)} sin respuesta`, en: (x: number) => `${n(x)} with no answer` },
  resumenTip: {
    es: 'Fácil: lo comparten varias personas. Difícil: una o dos. Lo que no aparece ahora se baja igual: NAPIA insiste, y puede aparecer cuando se conecte quien lo tiene. La lista no cambia: esto solo informa.',
    en: 'Easy: several people share it. Hard: one or two. What isn’t showing up now still gets downloaded: NAPIA keeps trying, and it may show up when whoever has it connects. The list doesn’t change: this only informs.',
  },
  cortada: { es: (i: string, de: string) => `Se revisaron ${i} de ${de}.`, en: (i: string, de: string) => `${i} of ${de} were checked.` },
  noSe: {
    es: 'No se puede preguntar en la red ahora: falta sockseek o la cuenta de Soulseek (arriba dice qué hacer).',
    en: 'The network can’t be asked right now: sockseek or the Soulseek account is missing (see above for what to do).',
  },
  faltan: { es: (temas: string) => `No aparecen ahora: ${temas}.`, en: (temas: string) => `Not showing up now: ${temas}.` },
})

type Tema = { artist: string; title: string }
const texto = (t: Tema) => (t.artist ? `${t.artist} - ${t.title}` : t.title)

export interface Revision {
  /** Por tema: lo que dijo la red (null: todavía no, o no contestó). `null` entero: no se revisó. */
  res: (EnLaRed | null)[] | null
  hechos: number
  andando: boolean
  noSe: boolean
  revisar: () => void
  cancelar: () => void
}

/** Revisa la lista de a un tema; se corta sola si la lista se va de la pantalla. */
export function useRevision(temas: Tema[]): Revision {
  const [res, setRes] = useState<(EnLaRed | null)[] | null>(null)
  const [hechos, setHechos] = useState(0)
  const [andando, setAndando] = useState(false)
  const [noSe, setNoSe] = useState(false)
  const corte = useRef({ cortado: false, texto: '' })
  const cancelar = () => { corte.current.cortado = true; if (corte.current.texto) void window.napia.cancelarRed(corte.current.texto) }
  useEffect(() => cancelar, [])
  const revisar = () => {
    const c = (corte.current = { cortado: false, texto: '' })
    setRes(temas.map(() => null)); setHechos(0); setNoSe(false); setAndando(true)
    void (async () => {
      for (let k = 0; k < temas.length && !c.cortado; k++) {
        c.texto = texto(temas[k])
        const r: RespuestaRed = await window.napia.enLaRed(c.texto, { esperarBajada: true }).catch(() => ({ error: 'sinRespuesta' as const }))
        if (c.cortado) break
        if ('error' in r && (r.error === 'sinSockseek' || r.error === 'sinCuenta')) { setNoSe(true); break }
        if (!('error' in r)) setRes((x) => x && x.map((v, j) => (j === k ? r : v)))
        setHechos(k + 1)
      }
      c.texto = ''
      setAndando(false)
    })()
  }
  return { res, hechos, andando, noSe, revisar, cancelar }
}

/** El botón, con la ⓘ que dice cuánto tarda con esa lista (`ghost`: en la fila de una tanda, como los otros botones). */
export function RevisarBoton({ rev, cuantos, ghost }: { rev: Revision; cuantos: number; ghost?: boolean }) {
  if (rev.andando) return null
  return <span className="row" style={{ gap: 'var(--sp-1)' }}>
    <Boton size="sm" variant={ghost ? 'ghost' : undefined} onClick={rev.revisar}>{rev.res ? T.otraVez : T.revisar}</Boton>
    <Info tip={T.revisarTip(T.cuanto(Math.round((cuantos * POR_TEMA_S) / 60)))} />
  </span>
}

/** Mientras revisa, la barra y Cancelar; al terminar, el resumen (y los que no aparecen, si son pocos). */
export function RevisarEstado({ rev, temas }: { rev: Revision; temas: Tema[] }) {
  if (rev.noSe) return <p className="small muted">{T.noSe}</p>
  if (!rev.res) return null
  const total = temas.length
  if (rev.andando) return <div className="revisar-andando">
    <span className="small">{T.revisando(n(Math.min(rev.hechos + 1, total)), n(total))}</span>
    <Barra value={(rev.hechos * 100) / Math.max(1, total)} style={{ flex: 1 }} />
    <Boton size="sm" variant="ghost" onClick={rev.cancelar}>{T.cancelar}</Boton>
  </div>
  const vistos = rev.res.slice(0, rev.hechos)
  const faciles = vistos.filter((r) => r && r.nivel >= 3).length, dificiles = vistos.filter((r) => r && r.nivel >= 1 && r.nivel <= 2).length
  const no = vistos.filter((r) => r && r.nivel === 0).length, mudos = vistos.filter((r) => !r).length
  const faltan = temas.filter((_, i) => i < rev.hechos && rev.res![i]?.nivel === 0).map(texto)
  return <div className="revisar-resumen small">
    <span>
      <b>{[T.faciles(faciles), T.dificiles(dificiles), T.noAparecen(no), ...(mudos ? [T.sinRespuesta(mudos)] : [])].join(' · ')}</b>
      <Info tip={T.resumenTip} />
      {rev.hechos < total && <span className="muted"> {T.cortada(n(rev.hechos), n(total))}</span>}
    </span>
    {faltan.length > 0 && faltan.length <= 5 && <span className="muted">{T.faltan(faltan.map((t) => `«${t}»`).join(', '))}</span>}
  </div>
}

/** Lo que se exige al bajar, con la nota mínima (como en «Ver qué hay en la red»). */
export function useExige(): Calidad {
  const [exige, setExige] = useState<Calidad>('buena')
  useEffect(() => { void window.napia.options().then((o) => setExige(o.notaMinima === 'A' || o.notaMinima === 'A+' ? 'sinperdida' : o.notaMinima === 'B' && o.calidad === 'cualquiera' ? 'buena' : o.calidad)).catch(() => {}) }, [])
  return exige
}
