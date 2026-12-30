// Pantalla Espacio: mapa de cuánto ocupa cada carpeta, formato y nota de calidad, para decidir qué liberar.
import { porQueFalsoSinPerdida } from '@paila/shared/frases-calidad'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ocultosTildados, tildadosPrimero, useTope } from './ListaLarga'
import { MiniTapa, etiquetaResto, vaTildado } from './espacioRestos'
import type { AhorroRepetidos, JunkReport, OrganizeBatch, PendingChange, SavingsReport, ShrinkResult, SpaceNode } from '@paila/shared/types'
import { bytes, n, SIN_SEGUNDOS } from './format'
import { squarify } from './treemap'
import { JobPanel, useJob } from './jobs'
import { Aviso, Boton, SERIE, Cabecera, Rico, Info, Cargando, Pestanas } from '@paila/diseno'
import { textos, cant, fechaHora, fecha } from '@paila/shared/idioma'
import { ConfirmarBoton, Resultado, type ResultadoTanda } from './Confirmar'
import { noVolvieron } from './noVuelven'
import { AvisoRekordbox } from './AvisoRekordbox'
import { conTeclado } from './conTeclado'
import { ConvertirFormatos } from './ConvertirFormatos'
import { abrirFicha } from './ficha'
import { rutasEnLista } from './aplicarOpciones'
import EspacioPaila from './EspacioPaila'
import type { PageKey } from './nav'

type Pestana = 'mapa' | 'limpieza' | 'ahorro' | 'formatos'
let abrirEn: Pestana | null = null
/** Que Espacio se abra en esa pestaña la próxima vez (el renglón Espacio de «Cómo está tu colección» lleva a Formatos difíciles o a Cuánto puedo ahorrar). */
export function espacioEn(p: Pestana) { abrirEn = p }

const T = textos({ sinNota: { es: 'sin nota', en: 'no grade' },
  nota: { es: (g: string) => `nota ${g}`, en: (g: string) => `grade ${g}` },
  toda: { es: 'Todo', en: 'All' }, // todos los archivos, como «Todo» en Tu música (en Pendrive y celular, «Toda tu música» es solo la Música)
  enchico: { es: (b: string, k: string) => ` · ${b} en ${k} ${k === '1' ? 'archivo' : 'archivos'}`, en: (b: string, k: string) => ` · ${b} in ${k} ${k === '1' ? 'file' : 'files'}` },
  archivos: { es: (k: number) => cant(k, 'archivo', 'archivos'), en: (k: number) => cant(k, 'file', 'files') },
  unidadArchivos: { es: 'archivos', en: 'files' },
  leyenda: { es: '· En carpetas el color es el promedio por tamaño: rojo = mucha mala calidad.', en: '· For folders the color is the average by size: red = a lot of poor quality.' },
  titulo: { es: 'Espacio', en: 'Space' },
  sub: { es: 'Qué ocupa el disco, pintado por calidad.', en: 'What fills your disk, painted by quality.' },
  tMapa: { es: 'Mapa', en: 'Map' },
  tLimpieza: { es: 'Lo que no es música', en: "What isn't music" },
  tAhorro: { es: 'Cuánto puedo ahorrar', en: 'How much I can save' },
  tFormatos: { es: 'Formatos difíciles', en: 'Awkward formats' },
  formatosIntro: { es: 'WMA, OGG, Opus y WebM: casi ningún programa ni equipo los lee.', en: 'WMA, OGG, Opus and WebM: hardly any program or player can read them.' },
  mapaIntro: { es: 'Cada rectángulo es una carpeta o un archivo y su tamaño es lo que ocupa. Hacé clic en una carpeta para entrar y en un archivo para verlo en «Tu música». El color muestra la **calidad**: las manchas rojas son donde está el espacio mal usado.', en: 'Each rectangle is a folder or a file, and its size is how much room it takes. Click a folder to go in, and a file to see it in “Your music”. The color shows the **quality**: red patches are where space is poorly used.' },
  pintar: { es: 'Pintar por ', en: 'Paint by ' },
  pintarNota: { es: 'Nota de calidad', en: 'Quality grade' },
  pintarFormato: { es: 'Formato', en: 'Format' },
  limpiezaIntro: { es: 'Busca en tu Música lo que **no es música**: videos, comprimidos, archivos temporales, imágenes sueltas. Lo que elijas se suma a lo que vas a aplicar y, con **Aplicar**, va a la **papelera** de PAILA: se puede restaurar hasta que la vacíes, salvo que elijas borrar definitivo. No mira los sample packs, inéditos ni sets, y las tapas llamadas cover o folder se dejan donde hay música.', en: "Looks in your Music for what **isn't music**: videos, compressed files, temporary files, loose images. What you pick is added to what you are going to apply and, with **Apply**, it goes to PAILA's **trash**: you can restore it until you empty it, unless you choose to delete for good. It skips sample packs, unreleased tracks and sets, and covers named cover or folder are left alone wherever there is music." },
  buscando: { es: 'Buscando…', en: 'Searching…' },
  buscarDeNuevo: { es: 'Buscar de nuevo', en: 'Search again' },
  buscar: { es: 'Buscar archivos que no son música', en: "Search for files that aren't music" },
  nada: { es: 'No encontré nada. Tu Música está limpia.', en: 'I found nothing. Your Music is clean.' },
  porTipo: { es: (k: string, v: string, b: string) => `**${k}**: ${v} ${v === '1' ? 'archivo' : 'archivos'}, ${b}`, en: (k: string, v: string, b: string) => `**${k}**: ${v} ${v === '1' ? 'file' : 'files'}, ${b}` },
  vacias: { es: (k: string) => (k === '1' ? 'Además hay 1 carpeta vacía: no tiene ningún archivo.' : `Además hay ${k} carpetas vacías: no tienen ningún archivo.`), en: (k: string) => (k === '1' ? 'There is also 1 empty folder: it has no files at all.' : `There are also ${k} empty folders: they have no files at all.`) },
  sacarVacias: { es: (k: string) => `Sacar ${k} ${k === '1' ? 'carpeta vacía' : 'carpetas vacías'}`, en: (k: string) => `Remove ${k} empty ${k === '1' ? 'folder' : 'folders'}` },
  sacarPreg: { es: (k: string) => `¿Sacar ${k} ${k === '1' ? 'carpeta vacía' : 'carpetas vacías'}?`, en: (k: string) => `Remove ${k} empty ${k === '1' ? 'folder' : 'folders'}?` },
  sacarAviso: { es: 'Solo las que no tienen ningún archivo, de la más adentro a la de afuera; nunca en sample packs, inéditos, sets ni lo excluido. Se deshace desde el Historial: las vuelve a crear.', en: 'Only the ones with no files at all, from the innermost out; never in sample packs, unreleased tracks, sets or anything excluded. You can undo it from the History: it creates them again.' },
  verVacias: { es: 'Ver cuáles', en: 'See which' },
  ocultarVacias: { es: 'Ocultar', en: 'Hide' },
  sacadas: { es: (k: string) => (k === '1' ? 'Se sacó 1 carpeta vacía.' : `Se sacaron ${k} carpetas vacías.`), en: (k: string) => (k === '1' ? '1 empty folder was removed.' : `${k} empty folders were removed.`) },
  sumar: { es: (k: string, b: string) => `Sumar ${k} ${k === '1' ? 'archivo' : 'archivos'} (${b}) a lo que vas a aplicar`, en: (k: string, b: string) => `Add ${k} ${k === '1' ? 'file' : 'files'} (${b}) to what you are going to apply` },
  sacarDeLista: { es: 'Sacar de lo que vas a aplicar', en: 'Remove from what you are going to apply' },
  sumarTip: { es: 'No toca ningún archivo: va a lo que vas a aplicar y pasa a la papelera con «Aplicar», junto con todo lo demás', en: 'It doesn\'t touch any file: it goes to what you are going to apply and to the trash with "Apply", along with everything else' },
  yaSumados: { es: (k: string) => `${k === '1' ? 'Ese archivo ya está' : `Esos ${k} archivos ya están`} en lo que vas a aplicar: pasa${k === '1' ? '' : 'n'} a la papelera con **Aplicar**.`, en: (k: string) => `${k === '1' ? 'That file is' : `Those ${k} files are`} already in what you are going to apply: ${k === '1' ? 'it goes' : 'they go'} to the trash with **Apply**.` },
  enLista: { es: ' · para aplicar', en: ' · to apply' },
  // está en la lista de arriba pero falló al aplicar: Aplicar no lo incluye (va aparte, con «Probar de nuevo»)
  enListaFallo: { es: ' · no se pudo (mirá arriba)', en: " · couldn't be done (see the top)" },
  fallaron: { es: (k: string) => (k === '1' ? 'Hay 1 archivo que no se pudo mandar a la papelera: está arriba, con el motivo y «Probar de nuevo».' : `Hay ${k} archivos que no se pudieron mandar a la papelera: están arriba, con el motivo y «Probar de nuevo».`), en: (k: string) => (k === '1' ? "There is 1 file that couldn't be sent to the trash: it is at the top, with the reason and \"Try again\"." : `There are ${k} files that couldn't be sent to the trash: they are at the top, with the reason and "Try again".`) },
  sumados: { es: (k: string) => (k === '1' ? 'Se sumó 1 archivo a lo que vas a aplicar.' : `Se sumaron ${k} archivos a lo que vas a aplicar.`), en: (k: string) => (k === '1' ? '1 file was added to what you are going to apply.' : `${k} files were added to what you are going to apply.`) },
  anteriores: { es: 'Limpiezas anteriores', en: 'Previous clean-ups' },
  restaurados: { es: ' · restaurados', en: ' · restored' },
  yaNoSePuede: { es: (d: string) => ` · ya no se pueden restaurar: se vació la papelera el ${d}`, en: (d: string) => ` · can no longer be restored: the trash was emptied on ${d}` },
  restaurar: { es: 'Restaurar', en: 'Restore' },
  restaurarPreg: { es: (k: number) => `¿Restaurar ${cant(k, 'archivo', 'archivos')} a donde estaban?`, en: (k: number) => `Put ${cant(k, 'file', 'files')} back where they were?` },
  ahorroIntro: { es: 'Cuánto espacio se puede liberar **sin perder calidad**.', en: 'How much space can be freed **without losing quality**.' },
  wavFlac: { es: 'WAV y AIFF → FLAC', en: 'WAV and AIFF → FLAC' },
  wavFlacSub: { es: ' mismo audio, alrededor de 45 % menos de espacio', en: ' same audio, about 45% less space' },
  wavLinea: { es: (k: string, b: string, a: string) => `${k} ${k === '1' ? 'archivo' : 'archivos'} (${b}) → ahorro estimado **${a}**`, en: (k: string, b: string, a: string) => `${k} ${k === '1' ? 'file' : 'files'} (${b}) → estimated saving **${a}**` },
  wavExplica: { es: 'Cada conversión se **verifica** comparando el audio bit a bit con el original; si no coincide, no se reemplaza. Conserva tags y tapa. El WAV original va a la Papelera (Reemplazos), así que se puede deshacer; por eso el espacio se libera recién cuando **vaciás la papelera**. Los sample packs y los inéditos no se convierten.', en: 'Each conversion is **verified** by comparing the audio bit by bit with the original; if it does not match, it is not replaced. Tags and cover are kept. The original WAV goes to the Trash (Replacements), so it can be undone; that is why the space is only freed once you **empty the trash**. Sample packs and unreleased tracks are never converted.' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  convertirPreg: { es: (k: string) => `¿Convertir ${k} ${k === '1' ? 'archivo' : 'archivos'} a FLAC?`, en: (k: string) => `Convert ${k} ${k === '1' ? 'file' : 'files'} to FLAC?` },
  convertirAviso: { es: 'Puede tardar un buen rato. El análisis se pausa solo mientras tanto.', en: 'It can take quite a while. The analysis pauses by itself meanwhile.' },
  convertirBtn: { es: 'Convertir a FLAC…', en: 'Convert to FLAC…' },
  listoConv: { es: (k: string) => `Listo: ${k} ${k === '1' ? 'convertido' : 'convertidos'}.`, en: (k: string) => `Done: ${k} converted.` },
  originales: { es: 'Los originales quedaron en la Papelera: **liberás {b} cuando la vacíes**.', en: 'The originals were left in the Trash: **you free up {b} once you empty it**.' },
  dupIdent: { es: 'Duplicados', en: 'Duplicates' },
  dupIdentSub: { es: ' las copias idénticas y las que elegiste vos', en: ' identical copies and the ones you chose' },
  dupCopias: { es: 'Copias de más: {g} → sobran **{b}**. Resolvelo desde **Duplicados**.', en: 'Extra copies: {g} → they take up **{b}**. Sort it out in **Duplicates**.' },
  dupDecidir: { es: (k: number) => ` Aparte, ${cant(k, 'grupo', 'grupos')} para decidir vos.`, en: (k: number) => ` Plus ${cant(k, 'group', 'groups')} for you to decide.` },
  dupLeer: { es: 'Sale de los duplicados que PAILA ya buscó. Si todavía no los buscó, los busca ahora (puede tardar un minuto).', en: "It comes from the duplicates PAILA has already looked for. If it hasn't yet, it looks for them now (it can take a minute)." },
  calcDeNuevo: { es: 'Calcular de nuevo', en: 'Calculate again' },
  calcular: { es: 'Calcular', en: 'Calculate' },
  falsos: { es: 'Parecen falsos sin pérdida', en: 'Look like fake lossless' },
  falsosSub: { es: ' dicen ser sin pérdida, pero adentro parece haber un audio comprimido', en: ' they claim to be lossless, but the audio inside seems to be compressed' },
  falsosLinea: { es: 'Archivos: {k} ({b}). Seguros: {s}. Si pasaras esos a MP3 320, que alcanza de sobra para lo que tienen, se liberarían **{a}** sin perder nada audible.', en: 'Files: {k} ({b}). Certain: {s}. If you turned those into MP3 320, which is more than enough for what they have, you would free up **{a}** without losing anything you can hear.' },
  falsosFaltan: { es: (k: number) => ` Es por ahora: PAILA todavía no escuchó ${cant(k, 'tema', 'temas')}.`, en: (k: number) => ` This is so far: PAILA hasn't listened to ${cant(k, 'track', 'tracks')} yet.` },
  falsosDuda: { es: ' Los demás solo lo parecen: escuchalos antes de decidir.', en: ' The rest only look like it: listen to them before deciding.' },
  falsosNota: { es: 'Esto es solo un cálculo: PAILA no los convierte sola. Mirá "Parecen falsos sin pérdida" en «Cómo está tu colección», al pie de Arreglar, para decidir caso por caso.', en: 'This is only an estimate: PAILA does not convert them by itself. Look at "Look like fake lossless" in "How your collection is doing", at the bottom of Fix (the Sound row) to decide case by case.' },
  restauraron: { es: (k: string) => (k === '1' ? 'Se restauró 1 archivo.' : `Se restauraron ${k} archivos.`), en: (k: string) => (k === '1' ? '1 file was restored.' : `${k} files were restored.`) },
})

const clean = (e: unknown) => (e as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
// Los mismos colores fijos de las notas que usan la tabla, el Inicio y los gráficos (tokens de @paila/diseno).
const GRADE_COLOR: Record<string, string> = { 'A+': 'var(--nota-ap)', A: 'var(--nota-a)', B: 'var(--nota-b)', C: 'var(--nota-c)', D: 'var(--nota-d)', F: 'var(--nota-f)', '-': 'var(--borde-fuerte)' }
const SCORE: Record<string, number> = { 'A+': 100, A: 100, B: 85, C: 65, D: 35, F: 0 }
const FMT_HUE = SERIE

function colorFor(nd: SpaceNode, mode: 'nota' | 'formato', formats: string[]): string {
  if (mode === 'formato') {
    const top = Object.entries(nd.f).sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    return FMT_HUE[Math.max(0, formats.indexOf(top)) % FMT_HUE.length]
  }
  const entries = Object.entries(nd.g)
  if (!nd.ch && entries.length === 1) return GRADE_COLOR[entries[0][0]] ?? GRADE_COLOR['-']
  // carpeta: el color de la nota que corresponde al puntaje medio (por tamaño) de lo que tiene nota; gris si nada tiene nota
  let w = 0, s = 0
  for (const [g, b] of entries) if (SCORE[g] !== undefined) { w += b; s += SCORE[g] * b }
  if (!w) return GRADE_COLOR['-']
  const media = s / w
  return GRADE_COLOR[media >= 95 ? 'A' : media >= 78 ? 'B' : media >= 55 ? 'C' : media >= 25 ? 'D' : 'F']
}

function Treemap({ root, mode }: { root: SpaceNode; mode: 'nota' | 'formato' }) {
  const [path, setPath] = useState<number[]>([])
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 460 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const medir = () => setSize({ w: el.clientWidth, h: 460 }), ro = new ResizeObserver(medir)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const trail = useMemo(() => { const out = [root]; for (const i of path) { const nx = out[out.length - 1].ch?.[i]; if (!nx) break; out.push(nx) } return out }, [root, path])
  const cur = trail[trail.length - 1]
  const formats = useMemo(() => Object.entries(root.f).sort((a, b) => b[1] - a[1]).map(([k]) => k), [root])
  const rects = useMemo(() => squarify((cur.ch ?? []).map((c, i) => ({ item: { c, i }, value: c.b })), 0, 0, size.w, size.h), [cur, size])

  return (
    <div>
      <div className="small" style={{ marginBottom: 6 }}>
        {trail.map((t, i) => <span key={i}><button className="link" onClick={() => setPath(path.slice(0, i))}>{i === 0 ? T.toda : t.n}</button>{i < trail.length - 1 && ' › '}</span>)}
        <span className="muted">{T.enchico(bytes(cur.b), n(cur.c))}</span>
      </div>
      <div ref={box} className="treemap" style={{ height: size.h }}>
        {rects.map(({ item: { c, i }, x, y, w, h }) => (
          <div key={i} className={`tm-cell${colorFor(c, mode, formats) === GRADE_COLOR['-'] ? ' tm-sin-nota' : ''}`} style={{ left: x, top: y, width: Math.max(0, w - 2), height: Math.max(0, h - 2), background: colorFor(c, mode, formats) }}
            title={`${c.n}\n${bytes(c.b)} · ${T.archivos(c.c)}${mode === 'nota' ? '\n' + Object.entries(c.g).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([g, b]) => `${g === '-' ? T.sinNota : T.nota(g)}: ${bytes(b)}`).join(' · ') : ''}`}
            onClick={() => (c.ch ? setPath([...path, i]) : c.id != null && abrirFicha(c.id))} {...conTeclado(() => (c.ch ? setPath([...path, i]) : c.id != null && abrirFicha(c.id)))} aria-label={c.n}>
            {w > 70 && h > 22 && <span className="tm-label">{c.n}{w > 110 && h > 40 && <small>{bytes(c.b)}</small>}</span>}
          </div>
        ))}
      </div>
      <div className="tm-legend small muted">
        {mode === 'nota'
          ? Object.entries(GRADE_COLOR).map(([g, c]) => <span key={g}><i style={{ background: c }} />{g === '-' ? T.sinNota : g}</span>)
          : formats.slice(0, 8).map((f, k) => <span key={f}><i style={{ background: FMT_HUE[k % FMT_HUE.length] }} />{f.toUpperCase()}</span>)}
        <span>{T.leyenda}</span>
      </div>
    </div>
  )
}

/** `pending`: lo que vas a aplicar (la lista de arriba); `onStaged`: se sumó o se sacó algo de ahí. */
export default function Space({ onChanged, pending = [], onStaged, onGo }: { onChanged: () => void; pending?: PendingChange[]; onStaged?: () => void; onGo?: (p: PageKey) => void }) {
  const [tab, setTab] = useState<Pestana>(() => { const p = abrirEn ?? 'mapa'; abrirEn = null; return p })
  const [tree, setTree] = useState<SpaceNode | null>(null)
  const [mode, setMode] = useState<'nota' | 'formato'>('nota')
  const [junk, setJunk] = useState<JunkReport | null>(null)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [sav, setSav] = useState<SavingsReport | null>(null)
  const [dups, setDups] = useState<AhorroRepetidos | null>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [res, setRes] = useState<ResultadoTanda | null>(null)
  const shrinkJob = useJob('shrink')
  const [shrink, setShrink] = useState<ShrinkResult | null>(null)
  const [batches, setBatches] = useState<OrganizeBatch[]>([])
  const [verVacias, setVerVacias] = useState(false)

  useEffect(() => { window.paila.spaceTree().then(setTree).catch((e) => setMsg(clean(e))) }, [])
  useEffect(() => { if (tab === 'ahorro' && !sav) window.paila.spaceSavings().then(setSav) }, [tab, sav])
  useEffect(() => { if (tab === 'limpieza') window.paila.organizeBatches().then((b) => setBatches(b.filter((x) => x.files === 0))) }, [tab, junk])

  // lo que ya está en la lista de arriba, sumado antes (sin los restos de Organizar que quedaron sin tildar: acá también se ven así)
  // `elegidas`: de eso, lo que la barra de arriba va a aplicar (lo que falló está en la lista, pero aparte): «ya está…» cuenta eso
  const { enLista, elegidas } = useMemo(() => rutasEnLista(pending, 'limpieza'), [pending])
  const enListaRef = useRef(enLista); enListaRef.current = enLista
  const scanJunk = async () => {
    setBusy(true); setMsg(null); setRes(null)
    try {
      const j = await window.paila.spaceJunk(); setJunk(j)
      // tildado: lo que ya sumaste; si no sumaste nada, la basura (como antes)
      const ya = j.files.map((f) => `${f.rootId}|${f.rel}`).filter((k) => enListaRef.current.has(k))
      setPicked(new Set(ya.length ? ya : j.files.filter(vaTildado).map((f) => `${f.rootId}|${f.rel}`)))
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  // se aplicó o se descartó algo de lo sumado: se busca de nuevo. Lo que sacaste vos al sumar no cuenta: `visto` ya lo sabe
  const visto = useRef(enLista)
  useEffect(() => { const antes = visto.current; visto.current = enLista; if (junk && [...antes].some((k) => !enLista.has(k))) void scanJunk() }, [enLista]) // eslint-disable-line react-hooks/exhaustive-deps
  // sumar no toca ningún archivo: lo tildado queda en la lista de arriba (lo destildado sale) y se aplica con «Aplicar»
  const sumarJunk = async () => {
    setBusy(true)
    try {
      // con lo que se mostró acá: los restos de Organizar que no están en esta lista siguen en la de arriba (revisión del 13/12, m5)
      const r = await window.paila.sumarLimpieza([...picked].map((k) => ({ rootId: Number(k.split('|')[0]), rel: k.slice(k.indexOf('|') + 1) })), (junk?.files ?? []).map((f) => `${f.rootId}|${f.rel}`))
      visto.current = rutasEnLista(r.pendientes, 'limpieza').enLista
      setRes(r.failed.length ? { hechos: T.sumados(n(picked.size - r.failed.length)), fallados: r.failed } : null)
      onStaged?.()
    } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }
  const removeEmpty = async () => {
    if (!junk) return
    setBusy(true)
    try {
      const r = await window.paila.spaceEmpty(junk.emptyDirs)
      const hecho: ResultadoTanda = { hechos: T.sacadas(n(r.removed)), fallados: r.failed, deshacer: 'historial' }
      await scanJunk(); setRes(hecho)
    } catch (e) { setMsg(clean(e)); setBusy(false) }
  }
  const undo = async (b: OrganizeBatch) => {
    try { const r = await window.paila.organizeUndo(b.batchId); setMsg(null); setRes({ hechos: T.restauraron(n(r.extras)) + noVolvieron(r), fallados: r.failed }); setBatches((await window.paila.organizeBatches()).filter((x) => x.files === 0)) } catch (e) { setMsg(clean(e)) }
  }
  const doShrink = async () => {
    setBusy(true); setShrink(null); setMsg(null)
    try { const r = await window.paila.spaceShrink(); setShrink(r); onChanged(); setSav(await window.paila.spaceSavings()) } catch (e) { setMsg(clean(e)) } finally { setBusy(false) }
  }

  const { tope, Mas } = useTope()
  const basuraPrimero = useMemo(() => tildadosPrimero([...(junk?.files ?? [])].sort((a, b) => b.size - a.size), vaTildado), [junk])
  const pickedBytes = (junk?.files ?? []).filter((f) => picked.has(`${f.rootId}|${f.rel}`)).reduce((s, f) => s + f.size, 0)
  // lo tildado es lo mismo que ya está en la lista: no hay nada para sumar
  const mismos = picked.size === enLista.size && [...picked].every((k) => enLista.has(k))

  return (
    <div className="page">
      <Cabecera nivel={2} titulo={T.titulo} sub={T.sub} />
      {onGo && <EspacioPaila onGo={onGo} />}
      <Pestanas items={(['mapa', 'limpieza', 'ahorro', 'formatos'] as const).map((t) => ({ key: t, label: t === 'mapa' ? T.tMapa : t === 'limpieza' ? T.tLimpieza : t === 'ahorro' ? T.tAhorro : T.tFormatos }))} value={tab} onChange={setTab} />
      {msg && <Aviso>{msg}</Aviso>}
      {res && <Resultado r={res} />}

      {tab === 'mapa' && (<>
        <div className="row"><label className="small">{T.pintar}<select value={mode} onChange={(e) => setMode(e.target.value as 'nota' | 'formato')}><option value="nota">{T.pintarNota}</option><option value="formato">{T.pintarFormato}</option></select></label> <Info tip={T.mapaIntro.replace(/\*\*/g, '')} /></div>
        {!tree ? <Cargando /> : <Treemap root={tree} mode={mode} />}
      </>)}

      {tab === 'limpieza' && (<>
        <p className="muted"><Rico texto={T.limpiezaIntro} /></p>
        <div className="row"><Boton disabled={busy} onClick={scanJunk}>{busy && !junk ? T.buscando : junk ? T.buscarDeNuevo : T.buscar}</Boton></div>
        {junk && (<>
          <div className="callout">
            {Object.entries(junk.byKind).length === 0 ? T.nada : Object.entries(junk.byKind).sort((a, b) => b[1].bytes - a[1].bytes).map(([k, v]) => <div key={k}>• <Rico texto={T.porTipo(etiquetaResto(k), n(v.count), bytes(v.bytes))} /></div>)}
            {junk.emptyDirs.length > 0 && <div className="muted small">{T.vacias(n(junk.emptyDirs.length))} <Boton size="sm" variant="ghost" onClick={() => setVerVacias((v) => !v)}>{verVacias ? T.ocultarVacias : T.verVacias}</Boton></div>}
          </div>
          {junk.emptyDirs.length > 0 && (<>
            <div className="row"><ConfirmarBoton variant="ghost" disabled={busy} onSi={removeEmpty} deshacer="historial" pregunta={T.sacarPreg(n(junk.emptyDirs.length))} aviso={<span className="small">{T.sacarAviso}</span>}>{T.sacarVacias(n(junk.emptyDirs.length))}</ConfirmarBoton></div>
            {verVacias && <div className="listbox" style={{ maxHeight: 240 }}>{junk.emptyDirs.slice(0, 400).map((d) => <div key={`${d.rootId}|${d.rel}`} className="listbox-row"><span>{d.rel}/</span></div>)}</div>}
          </>)}
          {junk.files.length > 0 && (<>
            <div className="actionbar">
              {mismos && enLista.size ? <span className="small">{elegidas.size > 0 && <Rico texto={T.yaSumados(n(elegidas.size))} />}{enLista.size > elegidas.size && <> {T.fallaron(n(enLista.size - elegidas.size))}</>}</span>
                : picked.size ? <Boton disabled={busy} onClick={sumarJunk} title={T.sumarTip}>{T.sumar(n(picked.size), bytes(pickedBytes))}</Boton>
                : enLista.size ? <Boton variant="ghost" disabled={busy} onClick={sumarJunk} title={T.sumarTip}>{T.sacarDeLista}</Boton>
                : <Boton disabled>{T.sumar('0', bytes(0))}</Boton>}
            </div>
            <div className="listbox" style={{ maxHeight: 420 }}>
              {/* lo que entra tildado (la basura), primero: lo que el botón manda a la papelera se ve */}
              {basuraPrimero.slice(0, tope).map((f) => {
                const k = `${f.rootId}|${f.rel}`
                return (
                  <label key={k} className="listbox-row"><span title={f.why}><input type="checkbox" checked={picked.has(k)} onChange={(e) => setPicked((s) => { const t = new Set(s); e.target.checked ? t.add(k) : t.delete(k); return t })} /> {f.rel} <span className="muted small">({etiquetaResto(f.kind)}){elegidas.has(k) ? T.enLista : enLista.has(k) ? T.enListaFallo : ''}</span>{f.kind === 'tapaSola' && <> <MiniTapa f={f} /></>}</span><span className="muted">{bytes(f.size)}</span></label>
                )
              })}
              <Mas total={basuraPrimero.length} tildados={ocultosTildados(basuraPrimero, tope, (f) => picked.has(`${f.rootId}|${f.rel}`))} />
            </div>
          </>)}
        </>)}
        {batches.length > 0 && (<><h4>{T.anteriores}</h4>{batches.map((b) => (
          <div key={b.batchId} className="box"><div className="box-head"><b>{fechaHora(b.createdAt, SIN_SEGUNDOS)}</b><span className="muted small"> {T.archivos(b.extras)}{b.undone ? T.restaurados : b.purgedAt ? T.yaNoSePuede(fecha(b.purgedAt)) : ''}</span>{!b.undone && !b.purgedAt && <span className="push-right"><ConfirmarBoton size="sm" variant="ghost" onSi={() => undo(b)} deshacer="atras" pregunta={T.restaurarPreg(b.extras)}>{T.restaurar}</ConfirmarBoton></span>}</div></div>
        ))}</>)}
      </>)}

      {tab === 'ahorro' && (<>
        <p className="muted"><Rico texto={T.ahorroIntro} /></p>
        {!sav ? <Cargando /> : (<>
          <div className="box">
            <div className="box-head"><b>{T.wavFlac}</b><span className="muted small">{T.wavFlacSub}</span></div>
            <div className="box-row" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}>
              <span><Rico texto={T.wavLinea(n(sav.wavAiff.count), bytes(sav.wavAiff.bytes), bytes(sav.wavAiff.saving))} /></span>
              {/* el botón va arriba de la explicación: en una notebook quedaba fuera de la vista (recorrido del 11/12) */}
              {shrinkJob?.running ? null : (
                <div><ConfirmarBoton disabled={busy || !!shrinkJob?.running || !sav.wavAiff.count} onSi={doShrink} deshacer="historial" pregunta={T.convertirPreg(n(sav.wavAiff.count))} aviso={<><AvisoRekordbox n={sav.wavAiff.inRekordbox} que="formato" /><span className="small">{T.convertirAviso}</span></>}>{T.convertirBtn}</ConfirmarBoton></div>
              )}
              <span className="muted small"><Rico texto={T.wavExplica} /></span>
              <AvisoRekordbox n={sav.wavAiff.inRekordbox} que="formato" />
              {shrinkJob && <JobPanel job={shrinkJob} unit={T.unidadArchivos} onDismiss={() => window.paila.dismissJob('shrink')}>{shrinkJob.running && <Boton variant="ghost" size="sm" disabled={shrinkJob.cancelling} onClick={() => window.paila.cancelJob('shrink')}>{T.cancelar}</Boton>}</JobPanel>}
              {shrink && <Resultado r={{ hechos: T.listoConv(n(shrink.converted)), fallados: shrink.failed, deshacer: 'historial', extra: shrink.converted > 0 ? <div><Rico texto={T.originales} partes={{ b: bytes(shrink.savedBytes) }} /></div> : undefined }} />}
            </div>
          </div>

          <div className="box">
            <div className="box-head"><b>{T.dupIdent}</b><span className="muted small">{T.dupIdentSub}</span></div>
            <div className="box-row" style={{ gridTemplateColumns: '1fr auto', cursor: 'default' }}>
              <span>{dups ? <><Rico texto={T.dupCopias} partes={{ g: n(dups.copias), b: bytes(dups.bytes) }} />{dups.aDecidir > 0 && T.dupDecidir(dups.aDecidir)}</> : T.dupLeer}</span>
              <Boton variant="ghost" size="sm" disabled={busy} onClick={async () => { setBusy(true); try { setDups(await window.paila.spaceDuplicateSavings()) } finally { setBusy(false) } }}>{dups ? T.calcDeNuevo : T.calcular}</Boton>
            </div>
          </div>

          <div className="box">
            <div className="box-head"><b>{T.falsos}</b> <Info tip={porQueFalsoSinPerdida()} /><span className="muted small">{T.falsosSub}</span></div>
            <div className="box-row" style={{ gridTemplateColumns: '1fr', cursor: 'default' }}>
              <span><Rico texto={T.falsosLinea} partes={{ k: n(sav.fakeLossless.count), b: bytes(sav.fakeLossless.bytes), s: n(sav.fakeLossless.seguros), a: bytes(sav.fakeLossless.saving) }} />{sav.fakeLossless.seguros < sav.fakeLossless.count && T.falsosDuda}{sav.fakeLossless.porEscuchar > 0 && T.falsosFaltan(sav.fakeLossless.porEscuchar)}</span>
              <span className="muted small">{T.falsosNota}</span>
            </div>
          </div>
        </>)}
      </>)}

      {tab === 'formatos' && (<>
        <p className="muted">{T.formatosIntro}</p>
        <ConvertirFormatos onPlaylistsChanged={onChanged} />
      </>)}
    </div>
  )
}
