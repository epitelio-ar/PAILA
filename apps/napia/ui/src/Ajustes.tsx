// NAPIA, sección Ajustes (14/12): todo lo que se configura una vez, en un solo lugar y en el orden en que importa. Dónde se guarda
// lo que baje y con qué calidad (Opciones.tsx), cuánto puede usar de tu internet (Velocidad.tsx), la cuenta de Soulseek (la ventana
// Cuenta.tsx, y «¿Ya tenés cuenta?» si NAPIA armó una sola), «Al prender la compu» y, en Avanzado, comparar por el sonido
// (ClaveAcoustid.tsx: NAPIA usa sola las claves de PAILA; solo pide una si no hay ninguna). Nada de esto ocupa las otras secciones.
// Al final, «Hecho con»: el crédito a sockseek y Soulseek.NET, con qué está hecha NAPIA (el autor, 15/12; electron/creditos.ts).
import { Boton, Casilla, Info, Pildora } from '@paila/diseno'
import type { Destino, EstadoCompartir, NapiaOptions, SockseekInfo } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { esMac } from '@paila/shared/teclas'
import { TIP } from './textos'
import { CalidadYOpciones, DondeSeGuarda } from './Opciones'
import { Velocidad } from './Velocidad'
import { ClaveAcoustid } from './ClaveAcoustid'
import Preparar from './Preparar'

const T = textos({
  titulo: { es: 'Ajustes', en: 'Settings' },
  mientrasBaja: { es: 'Mientras NAPIA baja, casi nada de esto se puede cambiar: esperá a que termine.', en: "While NAPIA downloads, almost none of this can be changed: wait until it finishes." },
  internet: { es: 'Tu internet', en: 'Your internet' },
  cuenta: { es: 'Cuenta de Soulseek', en: 'Soulseek account' },
  cuentaTip: { es: 'Con qué cuenta entra NAPIA a Soulseek, y cambiarla (por ejemplo, una distinta de la de SoulseekQt)', en: "Which account NAPIA uses to sign in to Soulseek, and change it (for example, a different one from SoulseekQt's)" },
  verCuenta: { es: 'Ver o cambiar la cuenta…', en: 'See or change the account…' },
  modificado: { es: 'sockseek modificado para NAPIA', en: 'sockseek modified for NAPIA' },
  prender: { es: 'Al prender la compu', en: 'When the computer starts' },
  alPrender: { es: 'Compartir también al prender la compu', en: 'Also share when the computer starts' },
  alPrenderDetalle: { es: 'NAPIA arranca sola, sin ventana, en la bandeja de Windows.', en: 'NAPIA starts by itself, without a window, in the Windows tray.' },
  alPrenderMac: { es: 'En Mac todavía no se puede: NAPIA comparte desde que la abrís.', en: 'Not available on Mac yet: NAPIA shares once you open it.' },
  alPrenderTip: {
    es: 'Con esto prendido, cuando Windows arranca NAPIA se abre oculta (solo el ícono de la bandeja) y se conecta a Soulseek para compartir la carpeta elegida. No baja nada. Podés apagarlo cuando quieras, o dejar de compartir desde el ícono.',
    en: 'When on, as Windows starts NAPIA opens hidden (just the tray icon) and connects to Soulseek to share the folder you chose. It doesn’t download anything. You can turn it off whenever you want, or stop sharing from the icon.',
  },
  sinCompartir: { es: 'Primero elegí qué compartir, en la sección Compartir: sin una carpeta compartida, NAPIA no tiene nada que hacer al prender la compu.', en: 'First choose what to share, in the Share section: without a shared folder, NAPIA has nothing to do when the computer starts.' },
  irCompartir: { es: 'Ir a Compartir', en: 'Go to Share' },
  avanzado: { es: 'Avanzado', en: 'Advanced' },
  hechoCon: { es: 'Hecho con', en: 'Made with' },
  creditos: {
    es: 'NAPIA busca y baja por Soulseek con sockseek, de fiso64, y la librería Soulseek.NET, de jpdillingham. Usa una versión modificada de los dos, armada para NAPIA: no la mantienen ni la avalan sus autores. Gracias a los dos.',
    en: 'NAPIA searches and downloads on Soulseek with sockseek, by fiso64, and the Soulseek.NET library, by jpdillingham. It uses a modified version of both, built for NAPIA: their authors don’t maintain or endorse it. Thanks to both.',
  },
  verSockseek: { es: 'sockseek (GitHub)', en: 'sockseek (GitHub)' },
  verSoulseekNet: { es: 'Soulseek.NET (GitHub)', en: 'Soulseek.NET (GitHub)' },
})

interface Props {
  info: SockseekInfo | null
  onInfo: (i: SockseekInfo) => void
  onCuenta: () => void
  destino: Destino | null
  onDestino: (d: Destino) => void
  options: NapiaOptions | null
  onOptions: (o: NapiaOptions) => void
  compartir: EstadoCompartir | null
  onCompartir: (e: EstadoCompartir) => void
  onIr: (s: 'compartir') => void
  running: boolean
}

export default function Ajustes({ info, onInfo, onCuenta, destino, onDestino, options, onOptions, compartir, onCompartir, onIr, running }: Props) {
  return (
    <div className="napia-seccion napia-ajustes">
      <h2 className="napia-seccion-titulo">{T.titulo}</h2>
      {running && <p className="small muted" style={{ margin: '0 0 var(--sp-3)' }}>{T.mientrasBaja}</p>}
      <DondeSeGuarda destino={destino} onDestino={onDestino} disabled={running} />
      <CalidadYOpciones options={options} onOptions={onOptions} disabled={running} />
      {options && (
        <section className="napia-bloque">
          <h3 className="napia-bloque-titulo">{T.internet}</h3>
          <Velocidad options={options} disabled={running} onOptions={onOptions} />
        </section>
      )}
      {info?.exe && (
        <section className="napia-bloque">
          <h3 className="napia-bloque-titulo">{T.cuenta}<Info tip={T.cuentaTip} /></h3>
          <div className="row">
            <Boton size="sm" onClick={onCuenta}>{T.verCuenta}</Boton>
            <Pildora tone="acento" title={`${info.exe}${info.version ? ` (${info.version})` : ''}`}>{info.freno ? T.modificado : <>sockseek {info.version ?? ''}</>}</Pildora>
            {info.freno && <Info tip={TIP.modificada} />}
          </div>
          <div style={{ marginTop: 'var(--sp-2)' }}><Preparar enAjustes info={info} onChange={onInfo} /></div>
        </section>
      )}
      {compartir && (
        <section className="napia-bloque">
          <h3 className="napia-bloque-titulo">{T.prender}</h3>
          <Casilla checked={!esMac && !!compartir.carpeta && compartir.alPrender} disabled={esMac || running || !compartir.carpeta} label={T.alPrender} detail={esMac ? T.alPrenderMac : T.alPrenderDetalle} info={esMac ? undefined : T.alPrenderTip}
            onChange={(v) => void window.napia.ajustarCompartir({ alPrender: v }).then(onCompartir)} />
          {!esMac && !compartir.carpeta && <p className="small muted" style={{ margin: 'var(--sp-2) 0 0' }}>{T.sinCompartir} <button className="link small" onClick={() => onIr('compartir')}>{T.irCompartir}</button></p>}
        </section>
      )}
      <section className="napia-bloque">
        <h3 className="napia-bloque-titulo">{T.avanzado}</h3>
        <ClaveAcoustid disabled={running} />
      </section>
      <section className="napia-bloque">
        <h3 className="napia-bloque-titulo">{T.hechoCon}<Info tip={TIP.sockseek} /></h3>
        <p className="small" style={{ margin: '0 0 var(--sp-2)' }}>{T.creditos}</p>
        <div className="row">
          <Boton size="sm" variant="ghost" onClick={() => void window.napia.abrirCredito('sockseek')}>{T.verSockseek}</Boton>
          <Boton size="sm" variant="ghost" onClick={() => void window.napia.abrirCredito('soulseekNet')}>{T.verSoulseekNet}</Boton>
        </div>
      </section>
    </div>
  )
}
