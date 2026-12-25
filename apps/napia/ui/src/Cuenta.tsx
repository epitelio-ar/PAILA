// Ventana "Cuenta de Soulseek" (botón de la cabecera y Archivo → Cuenta de Soulseek…): con qué cuenta entra NAPIA y cómo
// cambiarla. Dos caminos: escribir otro usuario y contraseña, o "Usar una cuenta aparte, hecha por NAPIA" (una nueva al azar,
// electron/ajustes.ts). Sirve para tener SoulseekQt abierto con tu cuenta y NAPIA con otra, sin que se saquen uno al otro
// (el autor, 08/12). Antes solo se podía cambiar si la cuenta la había hecho NAPIA (Preparar.tsx). La contraseña nunca se
// muestra. En Windows NAPIA la guarda cifrada con tu cuenta de Windows (electron/cuenta.ts, E153; mientras la config de sockseek
// conserve una contraseña escrita, la ventana lo avisa: que sale en el próximo arranque o, si no va a salir sola, dónde queda); en Mac queda sin cifrar en un archivo de los
// datos de NAPIA; en la portable o si elegiste dejarla, escrita en la config de sockseek y la ventana lo avisa (`DondeQueda`: dice lo que pasa en esta compu).
// Si hay una cuenta guardada y no abrió (se reinstaló Windows, datos de otra compu), lo dice y deja reintentar (`NoAbre`).
import { useState } from 'react'
import { Aviso, Boton, Info, Ventana } from '@paila/diseno'
import type { SockseekInfo } from '@paila/shared/napia'
import { esCuentaMalEscrita } from '@paila/shared/napia-cuenta'
import { textos } from '@paila/shared/idioma'
import { TIP } from './textos'

const T = textos({
  titulo: { es: 'Cuenta de Soulseek', en: 'Soulseek account' },
  ahoraAuto: {
    es: 'NAPIA entra con una cuenta aparte, que hizo ella sola. Podés tener SoulseekQt abierto con tu cuenta al mismo tiempo.',
    en: 'NAPIA signs in with a separate account it made on its own. You can have SoulseekQt open with your account at the same time.',
  },
  ahoraTuya: { es: 'NAPIA entra con la cuenta que pusiste vos.', en: 'NAPIA signs in with the account you entered.' },
  ahoraNinguna: { es: 'NAPIA todavía no tiene cuenta de Soulseek.', en: "NAPIA doesn't have a Soulseek account yet." },
  qtAbierto: {
    es: 'SoulseekQt está abierto. Si usa esta misma cuenta, uno saca al otro de Soulseek. Para tener los dos abiertos, dale a NAPIA otra cuenta.',
    en: 'SoulseekQt is open. If it uses this same account, each one kicks the other off Soulseek. To have both open, give NAPIA a different account.',
  },
  otra: { es: 'Usar otra cuenta', en: 'Use another account' },
  otraDetalle: {
    es: 'Escribí el usuario y la contraseña. Si es una cuenta nueva, inventalos: Soulseek la crea la primera vez que entrás. Si no es la misma de SoulseekQt, podés tener los dos abiertos.',
    en: "Type the username and password. If it's a new account, make them up: Soulseek creates it the first time you sign in. If it isn't the same one as SoulseekQt's, you can have both open.",
  },
  cifrada: {
    es: 'NAPIA guarda la contraseña cifrada con tu cuenta de Windows. Vale solo en esta compu y con tu usuario de Windows: en otra compu, o si se reinstala Windows, hay que ponerla de nuevo.',
    en: 'NAPIA stores the password encrypted with your Windows account. It only works on this computer and with your Windows user: on another computer, or if Windows is reinstalled, you have to enter it again.',
  },
  viejaEnArchivo: {
    es: 'Ojo: en el archivo de configuración de sockseek todavía hay una contraseña escrita sin cifrar. NAPIA la saca sola la próxima vez que arranque. Si compartís música, cerrar la ventana no alcanza (NAPIA sigue al lado del reloj): elegí «Salir» en su ícono y abrila de nuevo, o reiniciá la compu.',
    en: "Note: the sockseek settings file still has a password written unencrypted. NAPIA removes it on its own the next time it starts. If you share music, closing the window isn't enough (NAPIA stays next to the clock): pick “Quit” on its icon and open it again, or restart the computer.",
  },
  viejaFija: {
    es: (ruta: string) => `Ojo: en el archivo de configuración de sockseek todavía hay una contraseña escrita sin cifrar, y NAPIA no pudo sacarla: el archivo no se deja modificar. Está en ${ruta}. Podés abrirlo y borrar a mano el renglón que empieza con «password» (o «pass»).`,
    en: (ruta: string) => `Note: the sockseek settings file still has a password written unencrypted, and NAPIA couldn't remove it: the file can't be modified. It is at ${ruta}. You can open it and delete the line that starts with “password” (or “pass”) by hand.`,
  },
  viejaRara: {
    es: (ruta: string) => `Ojo: en el archivo de configuración de sockseek hay una contraseña escrita sin cifrar, de una forma que NAPIA no toca: queda escrita ahí (${ruta}). Para que no quede, poné tu cuenta acá abajo y después borrala de ese archivo a mano.`,
    en: (ruta: string) => `Note: the sockseek settings file has a password written unencrypted, in a form NAPIA doesn't touch: it stays written there (${ruta}). To get rid of it, enter your account below and then delete it from that file by hand.`,
  },
  viejaEnMac: {
    es: (ruta: string) => `Ojo: la contraseña que usabas antes sigue escrita sin cifrar en la configuración de sockseek (${ruta}). NAPIA no toca ese archivo: si ya no la usás, borrala de ahí a mano.`,
    en: (ruta: string) => `Note: the password you used before is still written unencrypted in the sockseek settings (${ruta}). NAPIA doesn't touch that file: if you no longer use it, delete it from there by hand.`,
  },
  enArchivo: {
    es: 'Ojo: en esta compu la contraseña queda escrita sin cifrar en un archivo (la configuración de sockseek). No uses una contraseña que tengas en otro lado.',
    en: "Note: on this computer the password is saved unencrypted in a file (the sockseek settings). Don't use a password you use anywhere else.",
  },
  enMac: {
    es: 'En esta Mac, si no elegís el Llavero, la contraseña queda guardada sin cifrar, en un archivo de NAPIA que solo puede leer tu usuario. No uses una contraseña que tengas en otro lado.',
    en: "On this Mac, unless you choose the Keychain, the password is saved unencrypted, in a NAPIA file that only your user can read. Don't use a password you use anywhere else.",
  },
  usarLlavero: { es: 'Guardarla en el Llavero de la Mac.', en: "Save it in the Mac's Keychain." },
  llaveroDetalle: {
    es: 'Queda cifrada. La Mac puede pedirte permiso con cada versión nueva de NAPIA.',
    en: 'It is stored encrypted. The Mac may ask for your permission with each new version of NAPIA.',
  },
  enLlavero: { es: 'Tu contraseña está cifrada con el Llavero de la Mac.', en: "Your password is encrypted with the Mac's Keychain." },
  alLlavero: { es: 'Pasarla al Llavero de la Mac', en: "Move it to the Mac's Keychain" },
  alArchivo: { es: 'Sacarla del Llavero', en: 'Take it out of the Keychain' },
  alArchivoDetalle: { es: 'Si la sacás, queda sin cifrar en el archivo de NAPIA y la Mac no te pregunta más.', en: "If you take it out, it stays unencrypted in NAPIA's file and the Mac won't ask you again." },
  moviendo: { es: 'Si la Mac te pregunta, elegí «Permitir».', en: 'If the Mac asks you, choose “Allow”.' },
  noSeMovio: { es: 'No se pudo: la Mac no dejó usar el Llavero. Tu contraseña quedó donde estaba.', en: "It couldn't be done: the Mac didn't allow using the Keychain. Your password stayed where it was." },
  noAbreLlavero: {
    es: 'La Mac no dejó abrir tu cuenta de Soulseek, que está en el Llavero. Probá «Reintentar» y, si sale el cartel, elegí «Permitir». Si no, poné tu cuenta de nuevo o creá una.',
    en: "The Mac didn't let NAPIA open your Soulseek account, which is in the Keychain. Try “Try again” and, if the prompt appears, choose “Allow”. Otherwise, enter your account again or create one.",
  },
  sinGuardar: {
    es: 'La cuenta no quedó guardada en esta compu: vale hasta que cierres NAPIA y después la vas a tener que poner de nuevo.',
    en: "The account wasn't saved on this computer: it works until you close NAPIA and then you'll have to enter it again.",
  },
  noCifra: {
    es: 'Ojo: esta compu ahora no puede cifrar. La cuenta que pongas no queda guardada: vale hasta que cierres NAPIA.',
    en: "Note: this computer can't encrypt right now. The account you enter isn't saved: it works until you close NAPIA.",
  },
  dePrueba: {
    es: 'Esta NAPIA es de prueba (no es la instalada, o usa otra carpeta de datos). La cuenta que pongas acá no se guarda: vale hasta que la cierres.',
    en: "This NAPIA is a test one (it isn't the installed one, or it uses another data folder). The account you enter here isn't saved: it works until you close it.",
  },
  noAbre: {
    es: 'NAPIA no pudo abrir la cuenta de Soulseek que tiene guardada en esta compu. Puede pasar si se reinstaló Windows, si los datos vienen de otra compu o si NAPIA se cerró de golpe justo después de guardarla. Probá «Reintentar»; si sigue sin abrir, poné tu cuenta de nuevo o creá una.',
    en: "NAPIA couldn't open the Soulseek account it has saved on this computer. This can happen if Windows was reinstalled, if the data came from another computer, or if NAPIA was closed abruptly right after saving it. Try “Try again”; if it still won't open, enter your account again or create one.",
  },
  // en Mac, sin el Llavero: la contraseña está en un archivo de NAPIA, así que reinstalar el sistema no tiene nada que ver
  noAbreMac: {
    es: 'NAPIA no pudo leer la cuenta de Soulseek que tiene guardada en esta Mac. Puede pasar si los datos vienen de otra compu o si el archivo se dañó. Probá «Reintentar»; si sigue igual, poné tu cuenta de nuevo o creá una.',
    en: "NAPIA couldn't read the Soulseek account it has saved on this Mac. This can happen if the data came from another computer or if the file was damaged. Try “Try again”; if it stays the same, enter your account again or create one.",
  },
  reintentar: { es: 'Reintentar', en: 'Try again' },
  sigueSinAbrir: { es: 'Sigue sin abrir.', en: "It still won't open." },
  aparte: { es: 'Usar una cuenta aparte, hecha por NAPIA', en: 'Use a separate account made by NAPIA' },
  aparteDetalle: {
    es: 'NAPIA inventa un usuario y una contraseña nuevos y los guarda en tu compu. No tenés que acordarte de nada.',
    en: "NAPIA makes up a new username and password and saves them on your computer. You don't have to remember anything.",
  },
  // en una NAPIA de prueba, o si esta compu no puede cifrar: vale en memoria (core/sockseek/cuenta.ts), no se guarda
  aparteSinGuardar: {
    es: 'NAPIA inventa un usuario y una contraseña nuevos. No se guardan: valen hasta que cierres esta NAPIA.',
    en: "NAPIA makes up a new username and password. They aren't saved: they work until you close this NAPIA.",
  },
  noComparte: {
    es: 'Ojo: la cuenta de NAPIA no comparte música. Algunos usuarios de Soulseek no le dejan bajar a quien no comparte nada, así que a veces puede encontrar un poco menos. Si compartís desde otra cuenta, que sea solo lo que podés compartir legalmente.',
    en: "Note: NAPIA's account doesn't share any music. Some Soulseek users don't let people who share nothing download from them, so sometimes it may find a bit less. If you share from another account, share only what you are legally allowed to share.",
  },
  yaEsAparte: { es: 'Ya estás usando una cuenta hecha por NAPIA.', en: "You're already using an account made by NAPIA." },
  usarAparte: { es: 'Usar una cuenta de NAPIA', en: 'Use a NAPIA account' },
  seguro: {
    es: 'Reemplaza la cuenta que usa NAPIA ahora. Tu cuenta no se borra de Soulseek: la podés volver a poner arriba cuando quieras.',
    en: "It replaces the account NAPIA uses now. Your account isn't deleted from Soulseek: you can enter it again above whenever you want.",
  },
  siAparte: { es: 'Sí, usar una cuenta de NAPIA', en: 'Yes, use a NAPIA account' },
  cancelar: { es: 'Cancelar', en: 'Cancel' },
  listaAparte: { es: 'Listo: NAPIA va a entrar con su propia cuenta.', en: 'Done: NAPIA will sign in with its own account.' },
  noSePudo: { es: 'No se pudo guardar la cuenta en esta compu.', en: "Couldn't save the account on this computer." },
  bajando: { es: 'Esperá a que termine de bajar para cambiar la cuenta.', en: 'Wait until the download finishes to change the account.' },
  usuario: { es: 'Usuario', en: 'Username' },
  clave: { es: 'Contraseña', en: 'Password' },
  usarEsta: { es: 'Usar esta cuenta', en: 'Use this account' },
  cuentaMal: { es: 'Revisá el usuario y la contraseña: sin espacios en las puntas ni comillas.', en: 'Check the username and password: no spaces at the ends and no quotes.' },
  // el archivo o su carpeta no se dejan escribir (en Mac, ~/.config de otro dueño; en la portable de Windows, igual): no es la cuenta
  sinLugar: {
    es: (ruta: string | null) => `NAPIA no pudo guardar la cuenta en esta compu. No es por el usuario ni la contraseña${ruta ? `: el archivo donde van, o su carpeta, no se deja usar. Está en ${ruta}` : ''}.`,
    en: (ruta: string | null) => `NAPIA couldn't save the account on this computer. It isn't the username or the password${ruta ? `: the file they go in, or its folder, can't be used. It is at ${ruta}` : ''}.`,
  },
  cuentaLista: { es: 'Listo: NAPIA va a entrar con esa cuenta.', en: 'Done: NAPIA will sign in with that account.' },
})

export default function Cuenta({ info, running, onChange, onClose }: { info: SockseekInfo; running: boolean; onChange: (i: SockseekInfo) => void; onClose: () => void }) {
  const [seguro, setSeguro] = useState(false)
  const [estado, setEstado] = useState<'lista' | 'error' | null>(null)
  const tiene = info.hasUser && info.hasPass
  const aparte = async () => {
    try { onChange(await window.napia.cuentaAparte()); setEstado('lista') } catch { setEstado('error') }
    setSeguro(false)
  }
  return (
    <Ventana onClose={onClose} className="cuenta">
      <h2>{T.titulo}<Info tip={TIP.soulseek} /></h2>
      {info.cuentaNoAbre ? <NoAbre info={info} onChange={onChange} /> : <p>{!tiene ? T.ahoraNinguna : info.cuentaAuto ? T.ahoraAuto : T.ahoraTuya}</p>}
      {tiene && !info.cuentaAuto && info.soulseekQtOpen && <Aviso tone="atencion">{T.qtAbierto}</Aviso>}
      {tiene && info.cuentaSinGuardar && <SinGuardar />}
      <Llavero info={info} running={running} onChange={onChange} />
      {info.cuentaViejaEnArchivo && <Aviso tone="atencion">{T.viejaEnArchivo}</Aviso>}
      {info.cuentaViejaQueda && <Aviso tone="atencion">{{ fija: T.viejaFija, rara: T.viejaRara, queda: T.viejaEnMac }[info.cuentaViejaQueda](info.config ?? info.configDefault)}</Aviso>}
      {running && <Aviso style={{ marginTop: 'var(--sp-2)' }}>{T.bajando}</Aviso>}

      <h3>{T.otra}</h3>
      <p className="muted small">{T.otraDetalle}</p>
      <DondeQueda info={info} />
      <MiCuenta info={info} onChange={onChange} disabled={running} boton={T.usarEsta} lista={T.cuentaLista} />

      <h3>{T.aparte}</h3>
      {info.cuentaAuto && tiene ? <p className="muted small">{T.yaEsAparte}</p> : (
        <>
          <p className="muted small">{info.cuentaDePrueba || info.cuentaNoCifra ? T.aparteSinGuardar : T.aparteDetalle}</p>
          <Aviso tone="atencion">{T.noComparte}</Aviso>
          {seguro ? (
            <Aviso style={{ marginTop: 'var(--sp-2)' }}>
              {T.seguro}
              <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
                <Boton size="sm" disabled={running} onClick={aparte}>{T.siAparte}</Boton>
                <Boton size="sm" variant="ghost" onClick={() => setSeguro(false)}>{T.cancelar}</Boton>
              </div>
            </Aviso>
          ) : (
            <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
              <Boton size="sm" variant="ghost" disabled={running} onClick={() => { setEstado(null); if (tiene) setSeguro(true); else void aparte() }}>{T.usarAparte}</Boton>
            </div>
          )}
        </>
      )}
      {estado === 'lista' && <Aviso tone="ok" style={{ marginTop: 'var(--sp-2)' }}>{T.listaAparte}</Aviso>}
      {estado === 'error' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.noSePudo}</Aviso>}
    </Ventana>
  )
}

/** La cuenta no quedó guardada: vale hasta cerrar. En Mac se dice también arriba de la pantalla (la Mac no dejó usar el Llavero). */
export const SinGuardar = () => <Aviso tone="atencion">{T.sinGuardar}</Aviso>

/** Dónde queda la contraseña que se ponga ahora, según lo que pasa en esta compu. Va antes de las dos casillas. */
export function DondeQueda({ info }: { info: SockseekInfo }) {
  const aviso = info.cuentaDePrueba ? T.dePrueba : info.cuentaEnArchivo ? T.enArchivo : info.cuentaEnMac ? T.enMac : info.cuentaNoCifra ? T.noCifra : null
  return aviso ? <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-2)' }}>{aviso}</Aviso> : <p className="muted small">{T.cifrada}</p>
}

/** La cuenta guardada no abrió: lo dice y deja reintentar. Las otras dos salidas (poner la cuenta, crear una nueva) van al lado. */
export function NoAbre({ info, onChange }: { info: SockseekInfo; onChange: (i: SockseekInfo) => void }) {
  const [sigue, setSigue] = useState(false)
  const reintentar = async () => { try { const r = await window.napia.elegirCuenta('reintentar'); onChange(r.info); setSigue(!r.hecho) } catch { setSigue(true) } }
  return (
    <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-2)' }}>
      {info.cuentaLlavero ? T.noAbreLlavero : info.cuentaEnMac ? T.noAbreMac : T.noAbre}
      <div className="row" style={{ marginTop: 'var(--sp-2)' }}><Boton size="sm" variant="ghost" onClick={reintentar}>{T.reintentar}</Boton></div>
      {sigue && <p className="small" style={{ marginTop: 'var(--sp-2)' }}>{T.sigueSinAbrir}</p>}
    </Aviso>
  )
}

/** Solo en Mac y con una cuenta propia guardada: dónde está la contraseña, y pasarla al Llavero o sacarla de ahí. */
export function Llavero({ info, running, onChange }: { info: SockseekInfo; running: boolean; onChange: (i: SockseekInfo) => void }) {
  const [estado, setEstado] = useState<'moviendo' | 'fallo' | null>(null)
  if (info.cuentaLlavero === undefined || info.cuentaNoAbre) return null
  const esta = info.cuentaLlavero
  const mover = async () => {
    setEstado('moviendo')
    try { const r = await window.napia.elegirCuenta(esta ? 'archivo' : 'llavero'); onChange(r.info); setEstado(r.hecho ? null : 'fallo') } catch { setEstado('fallo') }
  }
  return (
    <div>
      <p className="muted small">{esta ? `${T.enLlavero} ${T.alArchivoDetalle}` : T.llaveroDetalle}</p>
      <Boton size="sm" variant="ghost" disabled={running || estado === 'moviendo'} onClick={mover}>{esta ? T.alArchivo : T.alLlavero}</Boton>
      {estado === 'moviendo' && <p className="muted small">{T.moviendo}</p>}
      {estado === 'fallo' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.noSeMovio}</Aviso>}
    </div>
  )
}

/** Las dos casillas de usuario y contraseña. La contraseña no se guarda en la pantalla: va directo al proceso principal (electron/cuenta.ts). */
export function MiCuenta({ info, onChange, disabled, boton, lista }: { info: SockseekInfo; onChange: (i: SockseekInfo) => void; disabled?: boolean; boton: string; lista: string }) {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [llavero, setLlavero] = useState(false) // solo en Mac, y apagado: sin elegirlo, el Llavero no se toca
  const [estado, setEstado] = useState<'mal' | 'sinLugar' | 'lista' | null>(null)
  const listo = !disabled && !!usuario.trim() && !!clave
  const usar = async () => {
    try { onChange(await window.napia.ponerCuenta(usuario.trim(), clave, !!info.cuentaEnMac && llavero)); setClave(''); setEstado('lista') } catch (e) { setEstado(esCuentaMalEscrita(e) ? 'mal' : 'sinLugar') }
  }
  return (
    <div>
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        <input aria-label={T.usuario} placeholder={T.usuario} value={usuario} autoComplete="off" disabled={disabled} onChange={(e) => { setUsuario(e.target.value); setEstado(null) }} />
        <input aria-label={T.clave} placeholder={T.clave} type="password" value={clave} autoComplete="new-password" disabled={disabled} onChange={(e) => { setClave(e.target.value); setEstado(null) }} onKeyDown={(e) => { if (e.key === 'Enter' && listo) void usar() }} />
        <Boton size="sm" disabled={!listo} onClick={usar}>{boton}</Boton>
      </div>
      {info.cuentaEnMac && (
        <label className="small" style={{ display: 'block', marginTop: 'var(--sp-2)' }}>
          <input type="checkbox" checked={llavero} disabled={disabled} onChange={(e) => setLlavero(e.target.checked)} /> {T.usarLlavero} <span className="muted">{T.llaveroDetalle}</span>
        </label>
      )}
      {estado === 'mal' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.cuentaMal}</Aviso>}
      {estado === 'sinLugar' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.sinLugar(info.cuentaEnArchivo ? info.config ?? info.configDefault : null)}</Aviso>}
      {estado === 'lista' && <Aviso tone="ok" style={{ marginTop: 'var(--sp-2)' }}>{lista}</Aviso>}
    </div>
  )
}
