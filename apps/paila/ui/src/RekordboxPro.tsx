// Rekordbox nivel pro (Fase F): traer a Programas de DJ lo que ya hiciste en Rekordbox y Serato (solo leyendo), y las explicaciones (TIPS)
// de lo de DJ, que también usa la pantalla Grilla (GrillaPagina.tsx).
import { useState } from 'react'
import type { DjImportResult } from '@paila/shared/types'
import { textos, num, plural } from '@paila/shared/idioma'
import { Aviso, Boton, Info, Rico } from '@paila/diseno'

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

export const TIPS = textos({
  grilla: {
    es: 'La grilla marca dónde cae cada golpe del tema y cuál es el primero de cada compás (el "1"). Con ella, Rekordbox y las CDJ sincronizan y los loops caen justo. PAILA la guarda en su base: queda hecha aunque no exportes, se ve sobre la onda del reproductor (con la vista de DJ) y viaja sola cada vez que exportás.',
    en: 'The beat grid marks where each beat of the track falls and which one starts each bar (the "1"). With it, Rekordbox and CDJs can sync and loops land right on the beat. PAILA keeps it in its database: it stays done even if you never export, you see it over the player waveform (with the DJ view), and it travels on its own every time you export.',
  },
  cue: {
    es: 'Un cue point es una marca en el tema para saltar ahí: los "hot cues" van en los pads (A, B, C…) y los "memory cues" se ven en la forma de onda.',
    en: 'A cue point is a marker in a track that you can jump to: "hot cues" go on the pads (A, B, C…) and "memory cues" show on the waveform.',
  },
  memory: {
    es: 'Memory cue: una marca que se ve en la forma de onda y se recorre con los botones de memoria de la CDJ.',
    en: 'Memory cue: a marker that shows on the waveform and that you step through with the memory buttons on the CDJ.',
  },
  mytag: {
    es: '"My tag" es una etiqueta tuya de Rekordbox (por ejemplo "Pico" o "Cierre"). En el XML viaja dentro del comentario si en Rekordbox está prendido "Agregar My Tag a los comentarios".',
    en: '"My Tag" is a label of your own in Rekordbox (for example "Peak" or "Closer"). In the XML it travels inside the comment if "Add My Tag to comments" is turned on in Rekordbox.',
  },
  beatthis: {
    es: 'Beat This! es una red neuronal (de la Universidad JKU de Linz) que escucha el tema y marca cada golpe y el primero de cada compás. Acierta más que el método de siempre. Es gratis (licencia MIT) y viene con PAILA (191 MB), así que anda sin que hagas nada.',
    en: 'Beat This! is a neural network (from JKU Linz university) that listens to the track and marks every beat and the first beat of each bar. It is more accurate than the usual method. It is free (MIT license) and comes with PAILA (191 MB), so it works without you doing anything.',
  },
  gpu: {
    es: 'La placa de video (la parte de la compu que dibuja la pantalla) hace las cuentas de Beat This! unas 15 veces más rápido que el procesador.',
    en: 'The graphics card (the part of your computer that draws the screen) does the math for Beat This! about 15 times faster than the processor.',
  },
  degara: {
    es: 'Sin Beat This!, PAILA usa el mismo método que para el BPM de todos los días: es más rápido pero a veces se engancha medio golpe corrido o no acierta el 1 del compás.',
    en: 'Without Beat This!, PAILA uses the same method as for everyday BPM: it is faster, but sometimes it locks on half a beat off or misses the 1 of the bar.',
  },
  serato: {
    es: 'Serato DJ guarda los cue points, los loops y la grilla adentro del archivo (en los tags). PAILA los lee sin tocar nada.',
    en: 'Serato DJ stores cue points, loops and the beat grid inside the file (in the tags). PAILA reads them without touching anything.',
  },
  variable: {
    es: 'Grilla variable: en los temas tocados sin metrónomo (rock en vivo, discos viejos) el tempo se mueve y una grilla fija se corre de a poco. PAILA la arma compás por compás, como el análisis dinámico de Rekordbox.',
    en: 'Variable grid: in tracks played without a metronome (live rock, old records) the tempo drifts and a fixed grid slowly slips. PAILA builds it bar by bar, like the dynamic analysis in Rekordbox.',
  },
  saltear: {
    es: 'Deja sin grilla el tema que se está analizando y sigue con el próximo, sin cancelar la tanda. Sirve para uno que tarda demasiado (un mix entero, por ejemplo). Después lo podés analizar solo, desde su menú.',
    en: 'Leaves the track being analyzed without a grid and goes on with the next one, without cancelling the batch. Useful for one that takes too long (a whole mix, for example). You can analyze it later on its own, from its menu.',
  },
  sets: {
    es: 'Un set es un mix entero: tarda lo que cien temas y casi nunca se pincha encima de otro, así que «Todos» los deja afuera. Si querés la grilla de uno, elegilo en Tu música (Colecciones → Sets y en vivo) y tocá «Analizar grilla».',
    en: 'A set is a whole mix: it takes as long as a hundred tracks and is hardly ever mixed over another one, so "All" leaves them out. If you want the grid of one, select it in Your music (Collections → Sets and live) and press "Analyze grid".',
  },
  rehacer: {
    es: 'Para encontrar los temas que se mueven, PAILA también escucha los que ya tienen grilla de Rekordbox o Serato. Tu grilla no se toca: solo se usa la de PAILA al exportar si marcás esa opción.',
    en: 'To find the tracks that drift, PAILA also listens to the ones that already have a Rekordbox or Serato grid. Your grid is not touched: PAILA\'s is only used when exporting, if you tick that option.',
  },
  desfase: {
    es: 'En muchos MP3, Rekordbox cuenta el tiempo entre 0,025 y 0,05 s distinto que la mayoría de los programas (depende de con qué se hizo el MP3). PAILA lo corrige solo al exportar, así la grilla y los cues no quedan corridos.',
    en: 'In many MP3s, Rekordbox counts time 0.025 to 0.05 s differently from most programs (it depends on what made the MP3). PAILA fixes this on its own when exporting, so the grid and cues don\'t end up shifted.',
  },
})

const T = textos({
  importIntro: {
    es: 'Así, cuando PAILA exporta de nuevo, **no se pierde lo que ya hiciste**: tu grilla, tus cue points {cue}, las estrellas, los colores y los "my tags" {mytag}. PAILA solo lee: la base de Rekordbox no se toca (está cifrada y escribirla podría romperla).',
    en: 'This way, when PAILA exports again, **what you already did is not lost**: your beat grid, your cue points {cue}, the stars, the colors and the "my tags" {mytag}. PAILA only reads: the Rekordbox database is not touched (it is encrypted and writing to it could break it).',
  },
  leyendo: { es: 'Leyendo…', en: 'Reading…' },
  traerXml: { es: 'Traer mi rekordbox.xml…', en: 'Import my rekordbox.xml…' },
  revisando: { es: 'Revisando los archivos…', en: 'Checking the files…' },
  buscarSerato: { es: 'Buscar marcadores de Serato', en: 'Look for Serato markers' },
  comoSacarXml: {
    es: 'En Rekordbox: **Archivo → Exportar colección en formato xml**. Después elegís ese archivo acá.',
    en: 'In Rekordbox: **File → Export Collection in xml format**. Then you choose that file here.',
  },
  resXml: {
    es: (t: number, m: number, porNombre: number) => `De **${num(t)}** temas del XML, **${num(m)}** están en PAILA${porNombre ? ` (${num(porNombre)} encontrados por nombre porque cambiaron de carpeta)` : ''}.`,
    en: (t: number, m: number, porNombre: number) => `Of the **${num(t)}** tracks in the XML, **${num(m)}** are in PAILA${porNombre ? ` (${num(porNombre)} found by name because they moved folders)` : ''}.`,
  },
  resSerato: {
    es: (t: number, m: number) => `Se revisaron **${num(t)}** archivos: **${num(m)}** tienen marcadores de Serato.`,
    en: (t: number, m: number) => `**${num(t)}** files were checked: **${num(m)}** have Serato markers.`,
  },
  resumen: {
    es: (g: number, c: number, s: number, col: number, mt: number) => `Grilla: ${num(g)} · cue points: ${num(c)} · estrellas: ${num(s)} · colores: ${num(col)} · my tags: ${num(mt)}`,
    en: (g: number, c: number, s: number, col: number, mt: number) => `Beat grid: ${num(g)} · cue points: ${num(c)} · stars: ${num(s)} · colors: ${num(col)} · my tags: ${num(mt)}`,
  },
  ojoPorNombre: {
    es: (k: number) => `Ojo: en Rekordbox ${k === 1 ? 'ese tema sigue' : `esos ${num(k)} siguen`} en la carpeta vieja. Al importar el XML nuevo, Rekordbox puede mostrarlos como temas nuevos; los viejos aparecen como "no encontrados" y se arreglan con **Reubicar** (clic derecho) o borrándolos de la colección de Rekordbox.`,
    en: (k: number) => `Heads up: in Rekordbox ${k === 1 ? 'that track is' : `those ${num(k)} are`} still in the old folder. When you import the new XML, Rekordbox may show them as new tracks; the old ones appear as "not found" and you fix them with **Relocate** (right-click) or by deleting them from the Rekordbox collection.`,
  },
  sinPareja: {
    es: (k: number, ej: string) => `${num(k)} ${plural(k, 'tema', 'temas')} de tu Música en Rekordbox no ${plural(k, 'está', 'están')} en PAILA, por ejemplo: ${ej}.`,
    en: (k: number, ej: string) => `${num(k)} ${plural(k, 'track', 'tracks')} from your Music in Rekordbox ${k === 1 ? 'is' : 'are'} not in PAILA, for example: ${ej}.`,
  },
})

/** Traer de Rekordbox (su rekordbox.xml) y de Serato (lo que está en los archivos). Nunca escribe en Rekordbox. */
export function ImportSection() {
  const [res, setRes] = useState<DjImportResult | null>(null)
  const [busy, setBusy] = useState<'rb' | 'serato' | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const run = async (which: 'rb' | 'serato') => {
    setBusy(which); setMsg(null)
    try { const r = which === 'rb' ? await window.paila.rekordboxImport() : await window.paila.seratoImport(); if (r) setRes(r) } catch (e) { setMsg(clean(e)) } finally { setBusy(null) }
  }
  return (
    <>
      <p className="muted small">
        <Rico texto={T.importIntro} partes={{ cue: <Info tip={TIPS.cue} />, mytag: <Info tip={TIPS.mytag} /> }} />
      </p>
      {msg && <Aviso tone="error">{msg}</Aviso>}
      <div className="row">
        <Boton disabled={!!busy} onClick={() => run('rb')}>{busy === 'rb' ? T.leyendo : T.traerXml}</Boton>
        <Boton variant="ghost" disabled={!!busy} onClick={() => run('serato')}>{busy === 'serato' ? T.revisando : T.buscarSerato}</Boton>
        <Info tip={TIPS.serato} />
      </div>
      <p className="muted small"><Rico texto={T.comoSacarXml} /></p>
      {res && (
        <div className="callout">
          <Rico texto={res.source === 'rekordbox' ? T.resXml(res.tracks, res.matched, res.byName) : T.resSerato(res.tracks, res.matched)} />
          <div className="small">{T.resumen(res.grids, res.cues, res.stars, res.colours, res.myTags)}</div>
          {res.byName > 0 && <div className="small"><Rico texto={T.ojoPorNombre(res.byName)} /></div>}
          {res.unmatched.length > 0 && <div className="small muted">{T.sinPareja(res.unmatched.length, res.unmatched.slice(0, 3).map((p) => p.split('/').pop()).join(', '))}</div>}
        </div>
      )}
    </>
  )
}
