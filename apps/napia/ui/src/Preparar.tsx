// Lo que hace falta antes de bajar: que sockseek esté en la compu (si no, dónde conseguirlo) y una cuenta de Soulseek. La cuenta la
// inventa NAPIA sola la primera vez (electron/ajustes.ts); si ya tenés una, se pone en dos casillas ("¿Ya tenés cuenta?") y va a la
// config de sockseek, en tu compu. Si NAPIA no pudo escribir la config, quedan las casillas y, como antes, abrirla a mano.
import { useState } from 'react'
import { Aviso, Boton, Caja, Info, Ruta } from '@paila/diseno'
import type { SockseekInfo } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { esMac } from '@paila/shared/teclas'
import { TIP } from './textos'

const T = textos({
  noEncontramos: { es: 'No encontramos sockseek en esta compu', en: "We couldn't find sockseek on this computer" },
  intro1: { es: 'NAPIA es el panel de control de ', en: 'NAPIA is the control panel for ' },
  intro2: { es: ', un programa aparte y gratuito que busca y baja de Soulseek', en: ', a separate, free program that searches and downloads from Soulseek' },
  intro3: { es: '. NAPIA no baja nada: le da la lista a sockseek y te muestra cómo va.', en: ". NAPIA doesn't download anything: it gives the list to sockseek and shows you how it's going." },
  paso1: { es: 'Bajá sockseek de su página (la versión para Windows) y guardalo donde quieras, por ejemplo en una carpeta "sockseek".', en: 'Download sockseek from its page (the Windows version) and save it wherever you like, for example in a "sockseek" folder.' },
  paso2a: { es: 'Volvé acá y tocá ', en: 'Come back here and click ' },
  yaLoTengo: { es: 'Ya lo tengo', en: 'I have it' },
  paso2b: { es: ' para decirle a NAPIA dónde quedó.', en: ' to tell NAPIA where it is.' },
  dondeConseguirlo: { es: 'Dónde conseguirlo', en: 'Where to get it' },
  yaLoTengoElegir: { es: 'Ya lo tengo: elegir dónde está', en: 'I have it: choose where it is' },
  faltaCuenta: { es: 'Falta tu cuenta de Soulseek', en: 'Your Soulseek account is missing' },
  abrirConfig: { es: 'Abrir la configuración', en: 'Open the settings' },
  yaLaPuse: { es: 'Ya la puse', en: 'I set it up' },
  seAbrio: { es: 'Se abrió en el Bloc de notas. Cuando guardes, tocá "Ya la puse".', en: 'It opened in Notepad. When you save, click "I set it up".' },
  // en Mac la configuración se abre con TextEdit (ajustes.ts) y se guarda con Cmd+S
  paso1Mac: { es: 'Bajá sockseek de su página (la versión para Mac) y guardalo donde quieras, por ejemplo en una carpeta "sockseek".', en: 'Download sockseek from its page (the Mac version) and save it wherever you like, for example in a "sockseek" folder.' },
  tengoCuenta: { es: '¿Ya tenés cuenta de Soulseek?', en: 'Already have a Soulseek account?' },
  tengoCuentaDetalle: {
    es: 'NAPIA ya te creó una propia, así que no hace falta. Si preferís usar la tuya, ponela acá. Ojo: con tu cuenta, SoulseekQt no puede estar abierto mientras NAPIA baja.',
    en: "NAPIA already created one for you, so you don't need to. If you'd rather use yours, enter it here. Note: with your account, SoulseekQt can't be open while NAPIA downloads.",
  },
  usuario: { es: 'Usuario', en: 'Username' },
  clave: { es: 'Contraseña', en: 'Password' },
  usarLaMia: { es: 'Usar mi cuenta', en: 'Use my account' },
  cuentaMal: { es: 'Revisá el usuario y la contraseña: sin espacios en las puntas ni comillas.', en: 'Check the username and password: no spaces at the ends and no quotes.' },
  cuentaLista: { es: 'Listo: NAPIA va a entrar con tu cuenta.', en: 'Done: NAPIA will sign in with your account.' },
  ponela: { es: 'Poné tu usuario y tu contraseña de Soulseek. Si no tenés, inventá unos: Soulseek crea la cuenta la primera vez que entrás.', en: "Enter your Soulseek username and password. If you have none, make some up: Soulseek creates the account the first time you sign in." },
  aMano: { es: 'O abrir la configuración a mano', en: 'Or open the settings by hand' },
  seAbrioMac: { es: 'Se abrió en TextEdit. Cuando guardes, tocá "Ya la puse".', en: 'It opened in TextEdit. When you save, click "I set it up".' },
})

export default function Preparar({ info, onChange, onRefresh }: { info: SockseekInfo | null; onChange: (i: SockseekInfo) => void; onRefresh: () => void }) {
  const [opened, setOpened] = useState<string | null>(null)
  if (!info) return null

  if (!info.exe) {
    return (
      <Caja pad className="preparar" head={<b>{T.noEncontramos}<Info tip={TIP.sockseek} /></b>}>
        <p>{T.intro1}<b>sockseek</b>{T.intro2}<Info tip={TIP.soulseek} />{T.intro3}</p>
        <ol className="pasos-cortos">
          <li>{esMac ? T.paso1Mac : T.paso1}</li>
          <li>{T.paso2a}<b>{T.yaLoTengo}</b>{T.paso2b}</li>
        </ol>
        <div className="row">
          <Boton onClick={() => window.napia.openSockseekPage()}>{T.dondeConseguirlo}</Boton>
          <Boton variant="ghost" onClick={async () => onChange(await window.napia.chooseExe())}>{T.yaLoTengoElegir}</Boton>
        </div>
      </Caja>
    )
  }

  if (info.hasUser && info.hasPass) {
    if (!info.cuentaAuto) return null
    return (
      <details className="small muted" style={{ marginBottom: 'var(--sp-3)' }}>
        <summary>{T.tengoCuenta}</summary>
        <p style={{ margin: 'var(--sp-2) 0' }}>{T.tengoCuentaDetalle}</p>
        <MiCuenta onChange={onChange} />
      </details>
    )
  }
  return (
    <Caja pad className="preparar" head={<b>{T.faltaCuenta}<Info tip={TIP.soulseek} /></b>}>
      <p>{T.ponela}</p>
      <MiCuenta onChange={onChange} />
      <details className="small muted" style={{ marginTop: 'var(--sp-3)' }}>
        <summary>{T.aMano}</summary>
        <Ruta ruta={info.config ?? info.configDefault} />
        <div className="row" style={{ marginTop: 'var(--sp-2)' }}>
          <Boton size="sm" onClick={async () => setOpened(await window.napia.openConfig())}>{T.abrirConfig}</Boton>
          <Boton size="sm" variant="ghost" onClick={onRefresh}>{T.yaLaPuse}</Boton>
        </div>
        {opened && <Aviso style={{ marginTop: 'var(--sp-2)' }}>{esMac ? T.seAbrioMac : T.seAbrio}</Aviso>}
      </details>
    </Caja>
  )
}

/** Las dos casillas de "ya tengo cuenta". La contraseña no se guarda en la pantalla: va directo a la config de sockseek. */
function MiCuenta({ onChange }: { onChange: (i: SockseekInfo) => void }) {
  const [usuario, setUsuario] = useState('')
  const [clave, setClave] = useState('')
  const [estado, setEstado] = useState<'mal' | 'lista' | null>(null)
  const usar = async () => {
    try { onChange(await window.napia.ponerCuenta(usuario.trim(), clave)); setClave(''); setEstado('lista') } catch { setEstado('mal') }
  }
  return (
    <div>
      <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
        <input aria-label={T.usuario} placeholder={T.usuario} value={usuario} autoComplete="off" onChange={(e) => { setUsuario(e.target.value); setEstado(null) }} />
        <input aria-label={T.clave} placeholder={T.clave} type="password" value={clave} autoComplete="off" onChange={(e) => { setClave(e.target.value); setEstado(null) }} onKeyDown={(e) => { if (e.key === 'Enter' && usuario.trim() && clave) void usar() }} />
        <Boton size="sm" disabled={!usuario.trim() || !clave} onClick={usar}>{T.usarLaMia}</Boton>
      </div>
      {estado === 'mal' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.cuentaMal}</Aviso>}
      {estado === 'lista' && <Aviso tone="ok" style={{ marginTop: 'var(--sp-2)' }}>{T.cuentaLista}</Aviso>}
    </div>
  )
}
