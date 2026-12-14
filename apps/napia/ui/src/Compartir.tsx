// NAPIA, «Compartir en Soulseek» (decisión del autor para la 1.1, 13/12/2026; textos aprobados por el autor): Soulseek
// funciona porque cada persona comparte algo. De fábrica no se comparte nada hasta que la persona elige una carpeta; solo audio,
// solo para leer, con límites que se pueden cambiar. Nunca una carpeta de trabajo de PAILA ni una de datos (lo decide
// core/sockseek/compartir.ts; la máquina, apps/napia/electron/compartir.ts). Se comparte mientras NAPIA está conectada; si cerrás la ventana, sigue en la bandeja de Windows.
import { useEffect, useState } from 'react'
import { Aviso, Boton, Campo, Casilla, Info } from '@paila/diseno'
import type { EstadoCompartir } from '@paila/shared/napia'
import { cant, textos } from '@paila/shared/idioma'
import { CompartidoVista } from './CompartidoVista'

const T = textos({
  titulo: { es: 'Compartir en Soulseek', en: 'Share on Soulseek' },
  cuerpo: {
    es: 'Soulseek funciona porque cada persona comparte algo. Elegí una carpeta con música que puedas compartir: las demás personas van a poder buscar en ella y bajarse sus temas, nada más. NAPIA no comparte nada hasta que elijas una.',
    en: 'Soulseek works because everyone shares something. Choose a folder with music you can share: other people will be able to search it and download its tracks, nothing else. NAPIA shares nothing until you choose one.',
  },
  elegir: { es: 'Elegir carpeta', en: 'Choose folder' },
  carpetaTip: {
    es: 'Solo se comparten los archivos de audio de esa carpeta y sus subcarpetas, en modo solo lectura: nadie puede borrar ni cambiar nada. Compartí solo música que puedas compartir legalmente.',
    en: 'Only the audio files in that folder and its subfolders are shared, read-only: nobody can delete or change anything. Share only music you can legally share.',
  },
  compartiendo: { es: (c: string, temas: string) => `Compartiendo «${c}» (${temas})`, en: (c: string, temas: string) => `Sharing “${c}” (${temas})` },
  temas: { es: (x: number) => cant(x, 'tema', 'temas'), en: (x: number) => cant(x, 'track', 'tracks') },
  contando: { es: 'contando…', en: 'counting…' },
  cambiar: { es: 'Cambiar', en: 'Change' },
  dejar: { es: 'Dejar de compartir', en: 'Stop sharing' },
  subidas: { es: 'Subidas a la vez', en: 'Uploads at once' },
  velocidad: { es: 'Velocidad máxima de subida (KB/s)', en: 'Maximum upload speed (KB/s)' },
  limitesTip: {
    es: 'Para que compartir no te frene las bajadas ni internet. Lo podés cambiar cuando quieras.',
    en: 'So that sharing doesn’t slow down your downloads or your internet. You can change it whenever you want.',
  },
  pausar: { es: 'Pausar las subidas mientras NAPIA baja', en: 'Pause uploads while NAPIA downloads' },
  pausarDetalle: { es: 'Para conexiones lentas: lo que se está subiendo espera y sigue cuando termina la bajada.', en: 'For slow connections: whatever is uploading waits and resumes when the download finishes.' },
  noExiste: { es: 'Esa carpeta ya no está (¿un disco desenchufado?): no se comparte nada hasta que vuelva o elijas otra.', en: 'That folder is gone (an unplugged drive?): nothing is shared until it’s back or you choose another.' },
  raiz: { es: 'Un disco entero no: elegí una carpeta adentro.', en: 'Not a whole drive: choose a folder inside it.' },
  trabajo: { es: 'Esa carpeta es de trabajo de PAILA: no se comparte nunca. Elegí otra.', en: 'That is a PAILA work folder: it is never shared. Choose another.' },
  datos: { es: 'Ahí están los datos de NAPIA o de PAILA (la cuenta, la base): no se comparten. Elegí otra.', en: 'NAPIA’s or PAILA’s data is there (the account, the database): it isn’t shared. Choose another.' },
  viejo: { es: 'Este sockseek no sabe compartir: volvé a instalar PAILA para tener el de NAPIA.', en: 'This sockseek can’t share: reinstall PAILA to get NAPIA’s.' },
  semana: { es: (x: number) => x ? `Esta semana compartiste ${cant(x, 'tema', 'temas')}` : 'Esta semana todavía nadie se bajó nada de tu carpeta', en: (x: number) => x ? `This week you shared ${cant(x, 'track', 'tracks')}` : 'Nobody has downloaded anything from your folder this week yet' },
  semanaTip: {
    es: 'Cuenta los temas que otras personas terminaron de bajarse de tu carpeta en los últimos 7 días. NAPIA anota solo la fecha, el tema y el tamaño, nunca quién se lo bajó.',
    en: 'Counts the tracks other people finished downloading from your folder in the last 7 days. NAPIA only notes the date, the track and the size, never who downloaded it.',
  },
  cuando: {
    es: 'Se comparte mientras NAPIA está conectada a Soulseek. Si cerrás la ventana, NAPIA sigue compartiendo en segundo plano, con un ícono en la bandeja de Windows (Abrir, Dejar de compartir, Salir); no baja nada.',
    en: 'It’s shared while NAPIA is connected to Soulseek. If you close the window, NAPIA keeps sharing in the background, with an icon in the Windows tray (Open, Stop sharing, Quit); it doesn’t download anything.',
  },
  alPrender: { es: 'Compartir también al prender la compu', en: 'Also share when the computer starts' },
  alPrenderDetalle: { es: 'NAPIA arranca sola, sin ventana, en la bandeja de Windows.', en: 'NAPIA starts by itself, without a window, in the Windows tray.' },
  alPrenderTip: {
    es: 'Con esto prendido, cuando Windows arranca NAPIA se abre oculta (solo el ícono de la bandeja) y se conecta a Soulseek para compartir la carpeta elegida. No baja nada. Podés apagarlo cuando quieras, o dejar de compartir desde el ícono.',
    en: 'When on, as Windows starts NAPIA opens hidden (just the tray icon) and connects to Soulseek to share the folder you chose. It doesn’t download anything. You can turn it off whenever you want, or stop sharing from the icon.',
  },
})

export function Compartir({ disabled }: { disabled?: boolean }) {
  const [e, setE] = useState<EstadoCompartir | null>(null)
  useEffect(() => { void window.napia.compartir().then(setE).catch(() => {}) }, [])
  if (!e) return null
  const nombre = e.carpeta ? e.carpeta.split(/[\\/]/).filter(Boolean).pop() ?? e.carpeta : ''
  const ajustar = (c: Parameters<typeof window.napia.ajustarCompartir>[0]) => void window.napia.ajustarCompartir(c).then(setE)
  return (
    <section className="compartir" style={{ marginTop: 'var(--sp-4)' }}>
      <h3 className="small" style={{ margin: 0 }}>{T.titulo}</h3>
      {!e.carpeta
        ? <>
          <p className="small muted" style={{ margin: 'var(--sp-1) 0 var(--sp-2)' }}>{T.cuerpo}</p>
          <span className="row" style={{ gap: 'var(--sp-1)' }}><Boton size="sm" disabled={disabled || !e.puede} onClick={() => void window.napia.elegirCompartir().then(setE)}>{T.elegir}</Boton><Info tip={T.carpetaTip} /></span>
        </>
        : <>
          <p className="small" style={{ margin: 'var(--sp-1) 0 var(--sp-2)' }} title={e.carpeta}>
            <b>{T.compartiendo(nombre, e.temas == null ? T.contando : T.temas(e.temas))}</b> <Info tip={T.carpetaTip} />
          </p>
          <span className="row" style={{ gap: 'var(--sp-2)' }}>
            <Boton size="sm" variant="ghost" disabled={disabled} onClick={() => void window.napia.elegirCompartir().then(setE)}>{T.cambiar}</Boton>
            <Boton size="sm" variant="ghost" disabled={disabled} onClick={() => void window.napia.dejarDeCompartir().then(setE)}>{T.dejar}</Boton>
          </span>
          <div className="row" style={{ gap: 'var(--sp-4)', marginTop: 'var(--sp-2)', flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <Campo label={T.subidas} info={T.limitesTip}>
              <input type="number" min={1} max={10} value={e.subidas} disabled={disabled} onChange={(x) => ajustar({ subidas: Number(x.target.value) })} style={{ width: 80 }} />
            </Campo>
            <Campo label={T.velocidad} info={T.limitesTip}>
              <input type="number" min={50} max={100000} step={50} value={e.velocidadKib} disabled={disabled} onChange={(x) => ajustar({ velocidadKib: Number(x.target.value) })} style={{ width: 100 }} />
            </Campo>
          </div>
          <div style={{ marginTop: 'var(--sp-2)' }}><Casilla checked={e.pausarAlBajar} disabled={disabled} onChange={(v) => ajustar({ pausarAlBajar: v })} label={T.pausar} detail={T.pausarDetalle} /></div>
          <div style={{ marginTop: 'var(--sp-2)' }}><Casilla checked={e.alPrender} disabled={disabled} onChange={(v) => ajustar({ alPrender: v })} label={T.alPrender} detail={T.alPrenderDetalle} info={T.alPrenderTip} /></div>
          <p className="small muted" style={{ margin: 'var(--sp-2) 0 0' }}>{T.semana(e.semana)} <Info tip={T.semanaTip} /></p>
          <p className="small muted" style={{ margin: 'var(--sp-1) 0 0' }}>{T.cuando}</p>
          <CompartidoVista />
        </>}
      {!e.puede && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T.viejo}</Aviso>}
      {e.carpeta && !e.existe && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T.noExiste}</Aviso>}
      {e.problema && <Aviso tone="atencion" style={{ marginTop: 'var(--sp-2)' }}>{T[e.problema]}</Aviso>}
    </section>
  )
}
