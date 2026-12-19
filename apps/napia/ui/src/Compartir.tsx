// NAPIA, sección Compartir (decisión del autor para la 1.1, 13/12/2026; sección propia desde el 14/12): Soulseek funciona porque
// cada persona comparte algo. De fábrica no se comparte nada hasta que la persona elige una carpeta; solo audio, solo para leer.
// Arriba el estado («Compartiendo «Biblioteca» · 3.149 temas · ahora suben 2»), la carpeta con Cambiar y Dejar de compartir (con
// confirmación); después «Cuánto compartir» en palabras (nivelCompartir.ts) y qué compartís y a quién. Nunca una carpeta de
// trabajo de PAILA ni una de datos (core/sockseek/compartir.ts; la máquina, apps/napia/electron/compartir.ts). Se comparte
// mientras NAPIA está conectada; si cerrás la ventana, sigue en la bandeja de Windows. «Al prender la compu» está en Ajustes.
import { useEffect, useState } from 'react'
import { Aviso, Boton, Caja, Campo, Casilla, Info } from '@paila/diseno'
import type { EstadoCompartir, VistaCompartido } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { CompartidoVista } from './CompartidoVista'
import { NIVELES, SIN_TOPE, nivelDe, velocidadEnPalabras, type Nivel } from './nivelCompartir'
import { n } from './textos'

const T = textos({
  titulo: { es: 'Compartir en Soulseek', en: 'Share on Soulseek' },
  cuerpo: {
    es: 'Soulseek funciona porque cada persona comparte algo. Elegí una carpeta con música que puedas compartir: las demás personas van a poder buscar en ella y bajarse sus temas, nada más. NAPIA no comparte nada hasta que elijas una.',
    en: 'Soulseek works because everyone shares something. Choose a folder with music you can share: other people will be able to search it and download its tracks, nothing else. NAPIA shares nothing until you choose one.',
  },
  noComparte: { es: 'Todavía no compartís nada', en: "You're not sharing anything yet" },
  elegir: { es: 'Elegir carpeta para compartir', en: 'Choose a folder to share' },
  carpetaTip: {
    es: 'Solo se comparten los archivos de audio de esa carpeta y sus subcarpetas, en modo solo lectura: nadie puede borrar ni cambiar nada. Compartí solo música que puedas compartir legalmente.',
    en: 'Only the audio files in that folder and its subfolders are shared, read-only: nobody can delete or change anything. Share only music you can legally share.',
  },
  compartiendo: { es: (c: string) => `Compartiendo «${c}»`, en: (c: string) => `Sharing “${c}”` },
  temas: { es: (x: number) => cant(x, 'tema', 'temas'), en: (x: number) => cant(x, 'track', 'tracks') },
  contando: { es: 'contando temas…', en: 'counting tracks…' },
  suben: { es: (x: string) => `ahora ${x === '1' ? 'sube' : 'suben'} ${x}`, en: (x: string) => `${x} uploading now` },
  nadieAhora: { es: 'nadie baja ahora', en: 'nobody downloading now' },
  cambiar: { es: 'Cambiar carpeta', en: 'Change folder' },
  dejar: { es: 'Dejar de compartir', en: 'Stop sharing' },
  seguro: { es: (c: string) => `¿Dejar de compartir «${c}»? Nadie va a poder bajarse nada de tu carpeta. No se borra nada; podés volver a compartirla cuando quieras.`, en: (c: string) => `Stop sharing “${c}”? Nobody will be able to download anything from your folder. Nothing is deleted; you can share it again whenever you want.` },
  siDejar: { es: 'Sí, dejar de compartir', en: 'Yes, stop sharing' },
  noDejar: { es: 'No', en: 'No' },
  mientrasBaja: { es: 'Se aplica cuando termine la bajada: lo que cambies queda guardado al toque y no corta lo que está bajando.', en: "It's applied when the download finishes: what you change is saved right away and doesn't cut what's downloading." },
  cuanto: { es: 'Cuánto compartir', en: 'How much to share' },
  cuantoTip: {
    es: 'Cuántas personas se bajan cosas tuyas a la vez y hasta qué velocidad. Más ayuda a la red y te da mejor fama en Soulseek; en una conexión lenta, mucho puede frenarte internet.',
    en: 'How many people download from you at once and up to what speed. More helps the network and gives you a better reputation on Soulseek; on a slow connection, a lot can slow your internet down.',
  },
  hoy: { es: (q: string) => `Hoy: ${q}`, en: (q: string) => `Now: ${q}` },
  alto: { es: (q: string) => `${q}, un poco más alto`, en: (q: string) => `${q}, a bit higher` },
  bajo: { es: (q: string) => `${q}, un poco más bajo`, en: (q: string) => `${q}, a bit lower` },
  poco: { es: 'Poco', en: 'Little' },
  pocoDetalle: { es: (v: string) => `1 persona a la vez, hasta ${v}: casi no se nota en tu internet.`, en: (v: string) => `1 person at a time, up to ${v}: you'll barely notice it on your internet.` },
  normal: { es: 'Normal', en: 'Normal' },
  normalDetalle: { es: (v: string) => `2 a la vez, hasta ${v}. Lo de fábrica.`, en: (v: string) => `2 at a time, up to ${v}. The default.` },
  mucho: { es: 'Mucho', en: 'A lot' },
  muchoDetalle: { es: '4 a la vez, sin tope de velocidad: ayuda más a la red; en una conexión lenta puede frenarte internet.', en: '4 at a time, no speed limit: helps the network more; on a slow connection it can slow your internet down.' },
  medida: { es: 'A medida', en: 'Custom' },
  medidaDetalle: { es: 'Elegís los dos números vos.', en: 'You choose both numbers.' },
  sinTope: { es: 'sin tope', en: 'no limit' },
  subidas: { es: 'Personas a la vez', en: 'People at once' },
  subidasTip: { es: 'Cuántas personas se pueden bajar algo tuyo al mismo tiempo (de 1 a 10). Las demás esperan en fila.', en: 'How many people can download from you at the same time (1 to 10). The rest wait in line.' },
  velocidad: { es: 'Velocidad máxima de subida (KB/s)', en: 'Maximum upload speed (KB/s)' },
  velocidadTip: {
    es: 'Entre todas las personas. 1.000 KB/s es más o menos 1 MB por segundo: un tema de 10 MB tarda unos 10 segundos. NAPIA no midió cuánto sube tu conexión: si al compartir te anda lenta internet, bajá este número.',
    en: "Across everyone. 1,000 KB/s is roughly 1 MB per second: a 10 MB track takes about 10 seconds. NAPIA hasn't measured your connection's upload: if your internet gets slow while sharing, lower this number.",
  },
  pausar: { es: 'Pausar las subidas mientras NAPIA baja', en: 'Pause uploads while NAPIA downloads' },
  pausarDetalle: { es: 'Para conexiones lentas: lo que se está subiendo espera y sigue cuando termina la bajada.', en: 'For slow connections: whatever is uploading waits and resumes when the download finishes.' },
  noExiste: { es: 'Esa carpeta ya no está (¿un disco desenchufado?): no se comparte nada hasta que vuelva o elijas otra.', en: 'That folder is gone (an unplugged drive?): nothing is shared until it’s back or you choose another.' },
  raiz: { es: 'Un disco entero no: elegí una carpeta adentro.', en: 'Not a whole drive: choose a folder inside it.' },
  trabajo: { es: 'Esa carpeta es de trabajo de PAILA: no se comparte nunca. Elegí otra.', en: 'That is a PAILA work folder: it is never shared. Choose another.' },
  datos: { es: 'Ahí están los datos de NAPIA o de PAILA (la cuenta, la base): no se comparten. Elegí otra.', en: 'NAPIA’s or PAILA’s data is there (the account, the database): it isn’t shared. Choose another.' },
  viejo: { es: 'Este sockseek no sabe compartir: volvé a instalar PAILA para tener el de NAPIA.', en: 'This sockseek can’t share: reinstall PAILA to get NAPIA’s.' },
  semana: { es: (x: number) => x ? `Esta semana compartiste ${cant(x, 'tema', 'temas')}` : 'Esta semana todavía nadie se bajó nada de tu carpeta', en: (x: number) => x ? `This week you shared ${cant(x, 'track', 'tracks')}` : 'Nobody has downloaded anything from your folder this week yet' },
  fuera: {
    es: (n: number) => `Nunca se comparten: la papelera y los respaldos de PAILA, proyectos de Ableton, notas de voz${n ? ` y ${cant(n, 'carpeta privada', 'carpetas privadas')} de PAILA` : ''}.`,
    en: (n: number) => `Never shared: PAILA's trash and backups, Ableton projects, voice notes${n ? ` and ${cant(n, 'private folder', 'private folders')} from PAILA` : ''}.`,
  },
  fueraTip: {
    es: 'Las carpetas privadas son las que en PAILA marcaste como Inéditos, Producción (samples, stems) o Excluir. Si cambiás eso en PAILA, vale desde la próxima vez que NAPIA se conecte.',
    en: 'Private folders are the ones you marked in PAILA as Unreleased, Production (samples, stems) or Exclude. If you change that in PAILA, it applies from the next time NAPIA connects.',
  },
  semanaTip: {
    es: 'Cuenta los temas que otras personas terminaron de bajarse de tu carpeta en los últimos 7 días. NAPIA anota solo la fecha, el tema y el tamaño, nunca quién se lo bajó.',
    en: 'Counts the tracks other people finished downloading from your folder in the last 7 days. NAPIA only notes the date, the track and the size, never who downloaded it.',
  },
  cuando: {
    es: 'Se comparte mientras NAPIA está conectada a Soulseek. Si cerrás la ventana, NAPIA sigue compartiendo en segundo plano, con un ícono en la bandeja de Windows (Abrir, Dejar de compartir, Salir); no baja nada.',
    en: 'It’s shared while NAPIA is connected to Soulseek. If you close the window, NAPIA keeps sharing in the background, with an icon in the Windows tray (Open, Stop sharing, Quit); it doesn’t download anything.',
  },
})

type Opcion = Nivel | 'medida'
const nombreNivel = (k: Nivel) => (k === 'poco' ? T.poco : k === 'normal' ? T.normal : T.mucho)

/** `bajando`: NAPIA está bajando; se puede cambiar igual (se guarda al toque y el servidor de sockseek lo toma al terminar, compartir.ts). */
export function Compartir({ bajando, onCambio }: { bajando?: boolean; onCambio?: (e: EstadoCompartir) => void }) {
  const [e, setE] = useState<EstadoCompartir | null>(null)
  const [v, setV] = useState<VistaCompartido | null>(null)
  const [seguro, setSeguro] = useState(false)
  const [aMedida, setAMedida] = useState(false)
  const poner = (x: EstadoCompartir) => { setE(x); onCambio?.(x) }
  const cargarVista = () => void window.napia.vistaCompartido().then(setV).catch(() => {})
  useEffect(() => { void window.napia.compartir().then(poner).catch(() => {}); cargarVista() }, [])
  if (!e) return null
  const nombre = e.carpeta ? e.carpeta.split(/[\\/]/).filter(Boolean).pop() ?? e.carpeta : ''
  const ajustar = (c: Parameters<typeof window.napia.ajustarCompartir>[0]) => void window.napia.ajustarCompartir(c).then(poner)
  const ahora = nivelDe(e.subidas, e.velocidadKib)
  const elegida: Opcion = aMedida || ahora.medida ? 'medida' : ahora.nivel
  const enPalabras = ahora.medida ? (ahora.lado === 'alto' ? T.alto : T.bajo)(nombreNivel(ahora.nivel)) : nombreNivel(ahora.nivel)
  const detalle = (k: Nivel) => k === 'poco' ? T.pocoDetalle(velocidadEnPalabras(NIVELES.poco.velocidadKib, T.sinTope)) : k === 'normal' ? T.normalDetalle(velocidadEnPalabras(NIVELES.normal.velocidadKib, T.sinTope)) : T.muchoDetalle
  return (
    <div className="napia-seccion napia-compartir">
      <h2 className="napia-seccion-titulo">{T.titulo}<Info tip={T.cuerpo} /></h2>
      <Caja pad className="compartir-estado">
        {!e.carpeta ? <>
          <b>{T.noComparte}</b>
          <p className="small muted" style={{ margin: 'var(--sp-1) 0 var(--sp-3)' }}>{T.cuerpo}</p>
          <span className="row" style={{ gap: 'var(--sp-1)' }}><Boton disabled={!e.puede} onClick={() => void window.napia.elegirCompartir().then(poner)}>{T.elegir}</Boton><Info tip={T.carpetaTip} /></span>
        </> : <>
          <div className="compartir-linea" title={e.carpeta}>
            <span className="compartir-punto" aria-hidden />
            <b>{T.compartiendo(nombre)}</b>
            <span className="muted">· {e.temas == null ? T.contando : T.temas(e.temas)} · {v?.ahora?.some((a) => !a.esperando) ? T.suben(n(v.ahora.filter((a) => !a.esperando).length)) : T.nadieAhora}</span>
            <Info tip={T.carpetaTip} />
          </div>
          {seguro
            ? <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T.seguro(nombre)}
              <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
                <Boton size="sm" variant="danger" onClick={() => { setSeguro(false); void window.napia.dejarDeCompartir().then(poner) }}>{T.siDejar}</Boton>
                <Boton size="sm" variant="ghost" onClick={() => setSeguro(false)}>{T.noDejar}</Boton>
              </div></Aviso>
            : <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
              <Boton size="sm" onClick={() => void window.napia.elegirCompartir().then(poner)}>{T.cambiar}</Boton>
              <Boton size="sm" variant="danger" onClick={() => setSeguro(true)}>{T.dejar}</Boton>
            </div>}
        </>}
        {!e.puede && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T.viejo}</Aviso>}
        {e.carpeta && !e.existe && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T.noExiste}</Aviso>}
        {e.problema && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T[e.problema]}</Aviso>}
      </Caja>
      {bajando && <Aviso>{T.mientrasBaja}</Aviso>}

      {e.carpeta && <>
        <div className="campo-label napia-sub">{T.cuanto}<Info tip={T.cuantoTip} /> <span className="muted small">{T.hoy(enPalabras)}</span></div>
        <div className="calidades">
          {(['poco', 'normal', 'mucho'] as Nivel[]).map((k) => (
            <Casilla key={k} tipo="radio" checked={elegida === k} label={nombreNivel(k)} detail={detalle(k)}
              onChange={() => { setAMedida(false); ajustar({ subidas: NIVELES[k].subidas, velocidadKib: NIVELES[k].velocidadKib }) }} />
          ))}
          <Casilla tipo="radio" checked={elegida === 'medida'} label={T.medida} detail={T.medidaDetalle} onChange={() => setAMedida(true)} />
        </div>
        {elegida === 'medida' && (
          <div className="row" style={{ gap: 'var(--sp-4)', marginTop: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Campo label={T.subidas} info={T.subidasTip}>
              <input type="number" min={1} max={10} value={e.subidas} onChange={(x) => ajustar({ subidas: Number(x.target.value) })} style={{ width: 80 }} />
            </Campo>
            <Campo label={T.velocidad} info={T.velocidadTip}>
              <input type="number" min={50} max={SIN_TOPE} step={50} value={e.velocidadKib} onChange={(x) => ajustar({ velocidadKib: Number(x.target.value) })} style={{ width: 110 }} />
            </Campo>
          </div>
        )}
        <div style={{ marginTop: 'var(--sp-3)' }}><Casilla checked={e.pausarAlBajar} onChange={(x) => ajustar({ pausarAlBajar: x })} label={T.pausar} detail={T.pausarDetalle} /></div>
        <p className="small muted" style={{ margin: 'var(--sp-3) 0 0' }}>{T.semana(e.semana)} <Info tip={T.semanaTip} /></p>
        <p className="small muted" style={{ margin: 'var(--sp-2) 0 0' }}>{T.fuera(e.privadas)} <Info tip={T.fueraTip} /></p>
        <CompartidoVista v={v} onActualizar={cargarVista} />
        <p className="small muted" style={{ margin: 'var(--sp-3) 0 0' }}>{T.cuando}</p>
      </>}
    </div>
  )
}
