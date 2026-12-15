// Lo que hace falta antes de bajar: el sockseek de NAPIA (viene adentro; si falta, reinstalar: NAPIA no usa otro desde el 13/12)
// y una cuenta de Soulseek. La cuenta la
// inventa NAPIA sola la primera vez (electron/ajustes.ts); si ya tenés una, se pone en dos casillas ("¿Ya tenés cuenta?") y va a la
// config de sockseek, en tu compu. Si NAPIA no pudo escribir la config, quedan las casillas y, como antes, abrirla a mano.
// Cambiarla después, con cualquier cuenta (también la tuya), está en la ventana "Cuenta de Soulseek" (Cuenta.tsx).
import { useState } from 'react'
import { Aviso, Boton, Caja, Info, Ruta } from '@paila/diseno'
import type { SockseekInfo } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { esMac } from '@paila/shared/teclas'
import { LEGAL, TIP } from './textos'
import { MiCuenta } from './Cuenta'

const T = textos({
  noEncontramos: { es: 'Falta el sockseek de NAPIA', en: "NAPIA's sockseek is missing" },
  intro1: { es: 'NAPIA busca y baja de Soulseek con ', en: 'NAPIA searches and downloads from Soulseek with ' },
  intro2: { es: ', un programa que viene adentro de PAILA', en: ', a program that comes inside PAILA' },
  intro3: { es: '. No está en su lugar: volvé a instalar PAILA y queda.', en: ". It isn't where it should be: reinstall PAILA and it will be." },
  faltaCuenta: { es: 'Falta tu cuenta de Soulseek', en: 'Your Soulseek account is missing' },
  abrirConfig: { es: 'Abrir la configuración', en: 'Open the settings' },
  yaLaPuse: { es: 'Ya la puse', en: 'I set it up' },
  seAbrio: { es: 'Se abrió en el Bloc de notas. Cuando guardes, tocá "Ya la puse".', en: 'It opened in Notepad. When you save, click "I set it up".' },
  tengoCuenta: { es: '¿Ya tenés cuenta de Soulseek?', en: 'Already have a Soulseek account?' },
  tengoCuentaDetalle: {
    es: 'NAPIA ya te creó una propia, así que no hace falta. Si preferís usar la tuya, ponela acá. Ojo: con tu cuenta, SoulseekQt no puede estar abierto mientras NAPIA baja.',
    en: "NAPIA already created one for you, so you don't need to. If you'd rather use yours, enter it here. Note: with your account, SoulseekQt can't be open while NAPIA downloads.",
  },
  usarLaMia: { es: 'Usar mi cuenta', en: 'Use my account' },
  cuentaLista: { es: 'Listo: NAPIA va a entrar con tu cuenta.', en: 'Done: NAPIA will sign in with your account.' },
  ponela: { es: 'Poné tu usuario y tu contraseña de Soulseek. Si no tenés, inventá unos: Soulseek crea la cuenta la primera vez que entrás.', en: "Enter your Soulseek username and password. If you have none, make some up: Soulseek creates the account the first time you sign in." },
  aMano: { es: 'O abrir la configuración a mano', en: 'Or open the settings by hand' },
  seAbrioMac: { es: 'Se abrió en TextEdit. Cuando guardes, tocá "Ya la puse".', en: 'It opened in TextEdit. When you save, click "I set it up".' },
})

/** `enAjustes`: solo «¿Ya tenés cuenta?» (cuando NAPIA armó una sola); arriba de la sección, solo lo que falta para poder bajar. */
export default function Preparar({ info, onChange, onRefresh, enAjustes }: { info: SockseekInfo | null; onChange: (i: SockseekInfo) => void; onRefresh: () => void; enAjustes?: boolean }) {
  const [opened, setOpened] = useState<string | null>(null)
  if (!info) return null
  if (enAjustes) {
    if (!info.exe || !info.hasUser || !info.hasPass || !info.cuentaAuto) return null
    return (
      <details className="small muted">
        <summary>{T.tengoCuenta}</summary>
        <p style={{ margin: 'var(--sp-2) 0' }}>{T.tengoCuentaDetalle}</p>
        <MiCuenta onChange={onChange} boton={T.usarLaMia} lista={T.cuentaLista} />
      </details>
    )
  }

  if (!info.exe) {
    return (
      <Caja pad className="preparar" head={<b>{T.noEncontramos}<Info tip={TIP.sockseek} /></b>}>
        <p>{T.intro1}<b>sockseek</b>{T.intro2}<Info tip={TIP.soulseek} />{T.intro3}</p>
        <p className="muted small">{LEGAL.soloLoQuePodes}</p>
      </Caja>
    )
  }

  if (info.hasUser && info.hasPass) return null
  return (
    <Caja pad className="preparar" head={<b>{T.faltaCuenta}<Info tip={TIP.soulseek} /></b>}>
      <p>{T.ponela}</p>
      <MiCuenta onChange={onChange} boton={T.usarLaMia} lista={T.cuentaLista} />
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

