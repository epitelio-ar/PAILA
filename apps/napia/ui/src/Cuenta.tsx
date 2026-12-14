// Ventana "Cuenta de Soulseek" (botón de la cabecera y Archivo → Cuenta de Soulseek…): con qué cuenta entra NAPIA y cómo
// cambiarla. Dos caminos: escribir otro usuario y contraseña, o "Usar una cuenta aparte, hecha por NAPIA" (una nueva al azar,
// electron/ajustes.ts). Sirve para tener SoulseekQt abierto con tu cuenta y NAPIA con otra, sin que se saquen uno al otro
// (el autor, 08/12). Antes solo se podía cambiar si la cuenta la había hecho NAPIA (Preparar.tsx). La contraseña nunca se
// muestra: va directo a la config de sockseek, en tu compu.
import { useState } from 'react'
import { Aviso, Boton, Info, Ventana } from '@paila/diseno'
import type { SockseekInfo } from '@paila/shared/napia'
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
  aparte: { es: 'Usar una cuenta aparte, hecha por NAPIA', en: 'Use a separate account made by NAPIA' },
  aparteDetalle: {
    es: 'NAPIA inventa un usuario y una contraseña nuevos y los guarda en tu compu. No tenés que acordarte de nada.',
    en: "NAPIA makes up a new username and password and saves them on your computer. You don't have to remember anything.",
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
      <p>{!tiene ? T.ahoraNinguna : info.cuentaAuto ? T.ahoraAuto : T.ahoraTuya}</p>
      {tiene && !info.cuentaAuto && info.soulseekQtOpen && <Aviso tone="atencion">{T.qtAbierto}</Aviso>}
      {running && <Aviso style={{ marginTop: 'var(--sp-2)' }}>{T.bajando}</Aviso>}

      <h3>{T.otra}</h3>
      <p className="muted small">{T.otraDetalle}</p>
      <MiCuenta onChange={onChange} disabled={running} boton={T.usarEsta} lista={T.cuentaLista} />

      <h3>{T.aparte}</h3>
      {info.cuentaAuto && tiene ? <p className="muted small">{T.yaEsAparte}</p> : (
        <>
          <p className="muted small">{T.aparteDetalle}</p>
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

/** Las dos casillas de usuario y contraseña. La contraseña no se guarda en la pantalla: va directo a la config de sockseek. */
export function MiCuenta({ onChange, disabled, boton, lista }: { onChange: (i: SockseekInfo) => void; disabled?: boolean; boton: string; lista: string }) {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [estado, setEstado] = useState<'mal' | 'lista' | null>(null)
  const listo = !disabled && !!usuario.trim() && !!clave
  const usar = async () => {
    try { onChange(await window.napia.ponerCuenta(usuario.trim(), clave)); setClave(''); setEstado('lista') } catch { setEstado('mal') }
  }
  return (
    <div>
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        <input aria-label={T.usuario} placeholder={T.usuario} value={usuario} autoComplete="off" disabled={disabled} onChange={(e) => { setUsuario(e.target.value); setEstado(null) }} />
        <input aria-label={T.clave} placeholder={T.clave} type="password" value={clave} autoComplete="new-password" disabled={disabled} onChange={(e) => { setClave(e.target.value); setEstado(null) }} onKeyDown={(e) => { if (e.key === 'Enter' && listo) void usar() }} />
        <Boton size="sm" disabled={!listo} onClick={usar}>{boton}</Boton>
      </div>
      {estado === 'mal' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.cuentaMal}</Aviso>}
      {estado === 'lista' && <Aviso tone="ok" style={{ marginTop: 'var(--sp-2)' }}>{lista}</Aviso>}
    </div>
  )
}
