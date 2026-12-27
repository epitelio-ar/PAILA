// Ordenar y los discos incompletos (V64): una línea discreta en «A su carpeta» cuando Ordenar va a juntar temas de un disco al que le
// faltan otros según su lista oficial (MusicBrainz, Deezer; core/ordenar-discos.ts). Se ofrece, no se pide: «Ver cuáles» abre la
// lista y cada disco se anota para conseguir (va a Sonido → «Te faltan» y desde ahí a NAPIA) o se descarta con «No me interesa». Los discos
// que todavía no se miraron se buscan con «Fijarme» (solo el artista y el nombre del disco). Ordenar sigue igual, anotes o no.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { DiscosAlOrdenar } from '@paila/shared/types'
import { Boton, Info, Rico } from '@paila/diseno'
import { cant, num, textos } from '@paila/shared/idioma'
import { useJob } from './jobs'
import { avisarError, toast } from './toast'
import type { PageKey } from './nav'

const T = textos({
  faltan: {
    es: (d: number, t: number) => `A **${cant(d, 'disco', 'discos')}** que vas a ordenar ${d === 1 ? 'le faltan' : 'les faltan'} temas (${cant(t, 'tema', 'temas')} en total).`,
    en: (d: number, t: number) => `**${cant(d, 'album', 'albums')}** you’re organizing ${d === 1 ? 'is' : 'are'} missing tracks (${cant(t, 'track', 'tracks')} in all).`,
  },
  sinMirar: {
    es: (d: number) => `¿Están completos ${d === 1 ? 'el disco' : `los ${num(d)} discos`} que vas a ordenar?`,
    en: (d: number) => `Are the ${d === 1 ? 'album' : `${num(d)} albums`} you’re organizing complete?`,
  },
  masSinMirar: { es: (d: number) => `${cant(d, 'disco', 'discos')} sin mirar.`, en: (d: number) => `${cant(d, 'album', 'albums')} not checked yet.` },
  tip: {
    es: 'Cuando «Ordenar todo» junta en su carpeta temas del mismo disco, PAILA compara con la lista oficial del disco (MusicBrainz, Deezer) para ver si te faltan temas. Si querés, los anota para conseguirlos: aparecen en Sonido de un vistazo, en «Te faltan», y desde ahí se los mandás a NAPIA. PAILA no baja música. No hace falta contestar: todo sigue igual.',
    en: 'When "Organize everything" puts tracks from the same album together in its folder, PAILA compares them with the album’s official track list (MusicBrainz, Deezer) to see whether you’re missing any. If you like, it notes them down so you can get them: they show up in Sound at a glance, under «You’re missing», and from there you send them to NAPIA. PAILA doesn’t download music. You don’t need to answer: everything works the same.',
  },
  verCuales: { es: 'Ver cuáles', en: 'See which' },
  ocultar: { es: 'Ocultar', en: 'Hide' },
  // antes «Fijarme»: como botón no decía qué hacía (pasada de diseño, 13/12)
  fijarme: { es: (d: number): string => (d === 1 ? 'Buscar qué le falta' : 'Buscar qué les falta'), en: (d: number): string => (d === 1 ? 'Look up what’s missing' : 'Look up what they’re missing') },
  fijarmeTip: { es: 'Busca la lista de temas de esos discos en internet. Solo se manda el artista y el nombre del disco.', en: 'Looks up the track list of those albums online. Only the artist and the album name are sent.' },
  buscando: { es: (x: number, y: number) => `Buscando la lista de temas de los discos: ${num(x)} de ${num(y)}…`, en: (x: number, y: number) => `Looking up the albums’ track lists: ${num(x)} of ${num(y)}…` },
  tenes: { es: (t: number, de: number) => `tenés ${num(t)} de ${num(de)}`, en: (t: number, de: number) => `you have ${num(t)} of ${num(de)}` },
  anotar: { es: (k: number) => (k === 1 ? 'Anotar el que falta' : `Anotar los ${num(k)} que faltan`), en: (k: number) => (k === 1 ? 'Note down the missing one' : `Note down the ${num(k)} missing`) },
  anotarTodo: { es: (k: number) => `Anotar los ${num(k)} temas que faltan`, en: (k: number) => `Note down the ${num(k)} missing tracks` },
  anotarTip: { es: 'Los anota para conseguirlos, con el motivo «falta del disco». No baja nada ni toca tus archivos.', en: 'Notes them down so you can get them, with the reason «missing from the album». It doesn’t download anything or touch your files.' },
  noMeInteresa: { es: 'No me interesa', en: 'Not interested' },
  noMeInteresaTip: { es: 'Ese disco no se vuelve a ofrecer (tampoco en Discos completos).', en: 'That album won’t be offered again (nor in Complete albums).' },
  yMas: { es: (k: number) => `y ${cant(k, 'disco', 'discos')} más`, en: (k: number) => `and ${cant(k, 'more album', 'more albums')}` },
  anotados: {
    es: (k: number) => `${cant(k, 'tema anotado', 'temas anotados')} para conseguir. Están en Sonido de un vistazo, en «Te faltan»: desde ahí se los mandás a NAPIA.`,
    en: (k: number) => `${cant(k, 'track', 'tracks')} noted down to get. They’re in Sound at a glance, under «You’re missing»: from there you send them to NAPIA.`,
  },
  yaEstaban: { es: 'Esos temas ya estaban anotados para conseguir.', en: 'Those tracks were already noted down to get.' },
  verLista: { es: 'Ver los discos para completar', en: 'See the albums to complete' },
})

/** `firma`: cambia cuando cambia lo que se mueve (la línea se vuelve a leer). */
export function DiscosIncompletos({ firma, onGo }: { firma: string; onGo: (p: PageKey) => void }) {
  const [d, setD] = useState<DiscosAlOrdenar | null>(null)
  const [abierto, setAbierto] = useState(false)
  const [anotados, setAnotados] = useState(0)
  const job = useJob('albums')
  const leer = useCallback(() => { window.paila.discosAlOrdenar().then(setD, () => {}) }, [])
  useEffect(() => { leer() }, [leer, firma])
  // terminó de buscar (desde acá o desde Discos completos): lo encontrado se ve al toque
  const corria = useRef(false)
  useEffect(() => { if (corria.current && !job?.running) leer(); corria.current = !!job?.running }, [job?.running, leer])

  const anotar = async (keys?: string[]) => {
    try {
      const k = await window.paila.anotarDiscosAlOrdenar(keys)
      toast(k ? T.anotados(k) : T.yaEstaban)
      setAnotados((a) => a + k)
      leer()
    } catch (e) { avisarError(e) }
  }
  const noMeInteresa = (key: string) => { window.paila.noCompletarDisco(key).then(leer, avisarError) }
  const fijarme = () => { window.paila.buscarDiscosAlOrdenar().catch(avisarError) }

  if (job?.running && d?.sinBuscar) return <div className="ord-discos muted small" role="status">{T.buscando(job.done, job.total || d.sinBuscar)}</div>
  const inc = d?.incompletos ?? []
  if (!d || (!inc.length && !d.sinBuscar)) {
    return anotados ? <div className="ord-discos small"><button className="link" onClick={() => onGo('sonido')}>{T.verLista}</button></div> : null
  }
  const fijar = d.sinBuscar > 0 && <button className="link" onClick={fijarme} title={T.fijarmeTip}>{T.fijarme(d.sinBuscar)}</button>
  return (
    <div className="ord-discos small">
      <div className="ord-discos-linea">
        {inc.length > 0
          ? <><span><Rico texto={T.faltan(inc.length + d.masIncompletos, d.faltanTotal)} /></span>
            <button className="link" onClick={() => setAbierto(!abierto)} aria-expanded={abierto}>{abierto ? T.ocultar : T.verCuales}</button>
            {d.sinBuscar > 0 && <span className="muted">{T.masSinMirar(d.sinBuscar)} {fijar}</span>}</>
          : <><span className="muted">{T.sinMirar(d.sinBuscar)}</span>{fijar}</>}
        <Info tip={T.tip} />
        {anotados > 0 && <button className="link" onClick={() => onGo('sonido')}>{T.verLista}</button>}
      </div>
      {abierto && inc.length > 0 && (
        <div className="ord-discos-lista">
          {inc.map((x) => (
            <div key={x.key} className="ord-disco" title={x.faltan.join(' · ')}>
              <span className="ord-disco-nombre"><b>{x.artista}</b> — {x.disco} <span className="muted">· {T.tenes(x.tenes, x.total)}</span></span>
              <Boton size="sm" variant="ghost" onClick={() => void anotar([x.key])} title={T.anotarTip}>{T.anotar(x.faltan.length)}</Boton>
              <button className="link muted" onClick={() => noMeInteresa(x.key)} title={T.noMeInteresaTip}>{T.noMeInteresa}</button>
            </div>
          ))}
          {d.masIncompletos > 0 && <div className="muted">{T.yMas(d.masIncompletos)}</div>}
          {inc.length + d.masIncompletos > 1 && <div><Boton size="sm" variant="ghost" onClick={() => void anotar()} title={T.anotarTip}>{T.anotarTodo(d.faltanTotal)}</Boton></div>}
        </div>
      )}
    </div>
  )
}
