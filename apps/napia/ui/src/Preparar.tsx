// Lo que hace falta antes de bajar: el sockseek de NAPIA (viene adentro; si falta, reinstalar: NAPIA no usa otro desde el 13/12)
// y una cuenta de Soulseek. La cuenta la
// inventa NAPIA sola la primera vez (electron/cuenta.ts); si ya tenés una, se pone en dos casillas ("¿Ya tenés cuenta?"). Ya no
// se carga abriendo la config de sockseek en el Bloc de notas (E153): en Windows NAPIA guarda la contraseña cifrada.
// Cambiarla después, con cualquier cuenta (también la tuya), está en la ventana "Cuenta de Soulseek" (Cuenta.tsx).
// Y una pregunta de una sola vez (`PreguntaCuenta`): si tu cuenta estaba escrita sin cifrar en la config de sockseek, ¿la guarda
// NAPIA cifrada (la línea sale de ese archivo la próxima vez que NAPIA arranca, no al cerrar la ventana si queda en la bandeja), o
// la dejás ahí porque usás sockseek por fuera?
// Si hay una cuenta guardada que no abrió (`CuentaNoAbre`): reintentar, poner la tuya o crear una nueva. NAPIA no inventa sola.
import { useState } from 'react'
import { Aviso, Boton, Caja, Info } from '@paila/diseno'
import type { SockseekInfo } from '@paila/shared/napia'
import { textos } from '@paila/shared/idioma'
import { LEGAL, TIP } from './textos'
import { DondeQueda, MiCuenta, NoAbre, SinGuardar } from './Cuenta'

const T = textos({
  noEncontramos: { es: 'Falta el sockseek de NAPIA', en: "NAPIA's sockseek is missing" },
  intro1: { es: 'NAPIA busca y baja de Soulseek con ', en: 'NAPIA searches and downloads from Soulseek with ' },
  intro2: { es: ', un programa que viene adentro de PAILA', en: ', a program that comes inside PAILA' },
  intro3: { es: '. No está en su lugar: volvé a instalar PAILA y queda.', en: ". It isn't where it should be: reinstall PAILA and it will be." },
  faltaCuenta: { es: 'Falta tu cuenta de Soulseek', en: 'Your Soulseek account is missing' },
  tengoCuenta: { es: '¿Ya tenés cuenta de Soulseek?', en: 'Already have a Soulseek account?' },
  tengoCuentaDetalle: {
    es: 'NAPIA ya te creó una propia, así que no hace falta. Si preferís usar la tuya, ponela acá. Ojo: con tu cuenta, SoulseekQt no puede estar abierto mientras NAPIA baja.',
    en: "NAPIA already created one for you, so you don't need to. If you'd rather use yours, enter it here. Note: with your account, SoulseekQt can't be open while NAPIA downloads.",
  },
  usarLaMia: { es: 'Usar mi cuenta', en: 'Use my account' },
  cuentaLista: { es: 'Listo: NAPIA va a entrar con tu cuenta.', en: 'Done: NAPIA will sign in with your account.' },
  ponela: { es: 'Poné tu usuario y tu contraseña de Soulseek. Si no tenés, inventá unos: Soulseek crea la cuenta la primera vez que entrás.', en: "Enter your Soulseek username and password. If you have none, make some up: Soulseek creates the account the first time you sign in." },
  sinCifrar: { es: 'Tu contraseña de Soulseek está escrita sin cifrar', en: 'Your Soulseek password is written unencrypted' },
  yaCifrada: { es: 'Tu contraseña de Soulseek quedó cifrada', en: 'Your Soulseek password is now encrypted' },
  sinCifrarDetalle: {
    es: 'Hoy está guardada tal cual en un archivo de esta compu (la configuración de sockseek). NAPIA puede guardarla cifrada con tu cuenta de Windows y sacarla de ese archivo. Vas a seguir entrando a Soulseek igual que siempre.',
    en: "Right now it is saved as plain text in a file on this computer (the sockseek settings). NAPIA can store it encrypted with your Windows account and remove it from that file. You'll keep signing in to Soulseek just like before.",
  },
  otraGuardada: {
    es: 'Ojo: NAPIA ya tiene guardada otra cuenta cifrada, distinta de la que está escrita en ese archivo. Elijas lo que elijas, la otra queda apartada en un archivo (no se borra) y NAPIA entra con la del archivo.',
    en: "Note: NAPIA already has another encrypted account saved, different from the one written in that file. Whatever you choose, the other one is set aside in a file (not deleted) and NAPIA signs in with the one in the file.",
  },
  cifrarla: { es: 'Guardarla cifrada (recomendado)', en: 'Store it encrypted (recommended)' },
  dejarla: { es: 'Dejarla en el archivo', en: 'Leave it in the file' },
  dejarlaDetalle: {
    es: 'Dejala en el archivo solo si usás sockseek por fuera de NAPIA: ese programa la lee de ahí.',
    en: 'Leave it in the file only if you use sockseek outside NAPIA: that program reads it from there.',
  },
  cifrada: {
    es: 'Listo: quedó guardada cifrada. La línea de la contraseña sale del archivo la próxima vez que NAPIA arranque. Si compartís música, cerrar la ventana no alcanza (NAPIA sigue al lado del reloj): elegí «Salir» en su ícono y abrila de nuevo, o reiniciá la compu.',
    en: "Done: it's saved encrypted. The password line comes out of the file the next time NAPIA starts. If you share music, closing the window isn't enough (NAPIA stays next to the clock): pick “Quit” on its icon and open it again, or restart the computer.",
  },
  cerrar: { es: 'Cerrar', en: 'Close' },
  noAbreTitulo: { es: 'NAPIA no pudo abrir tu cuenta de Soulseek', en: "NAPIA couldn't open your Soulseek account" },
  ponerMia: { es: 'Poner mi cuenta', en: 'Enter my account' },
  crearNueva: { es: 'Crear una cuenta nueva', en: 'Create a new account' },
  crearDetalle: { es: 'O dejá que NAPIA invente una cuenta aparte y entre con esa (esa cuenta no comparte música).', en: "Or let NAPIA make up a separate account and sign in with it (that account doesn't share any music)." },
  noSePudoCrear: { es: 'No se pudo crear la cuenta en esta compu.', en: "Couldn't create the account on this computer." },
  viejaApartada: {
    es: 'Al poner o crear otra cuenta, la que no abrió queda apartada en un archivo: no se borra.',
    en: "When you enter or create another account, the one that wouldn't open is set aside in a file: it isn't deleted.",
  },
  dejada: { es: 'Listo: queda en el archivo. NAPIA no te lo vuelve a preguntar.', en: "Done: it stays in the file. NAPIA won't ask again." },
  noSePudoCifrar: {
    es: 'No se pudo cifrar en esta compu. La contraseña quedó como estaba, en el archivo.',
    en: "It couldn't be encrypted on this computer. The password stayed as it was, in the file.",
  },
})

/** La pregunta de una sola vez: la contraseña propia que estaba escrita en la config de sockseek, ¿cifrada o se deja? */
function PreguntaCuenta({ info, onChange }: { info: SockseekInfo; onChange: (i: SockseekInfo) => void }) {
  const [hecho, setHecho] = useState<'cifrada' | 'dejada' | 'error' | null>(null)
  // «Listo» se puede cerrar; la pregunta no (se contesta)
  const cerrar = <Boton size="sm" variant="ghost" style={{ marginTop: 'var(--sp-2)' }} onClick={() => setHecho(null)}>{T.cerrar}</Boton>
  const elegir = async (que: 'cifrar' | 'dejar') => {
    try { const r = await window.napia.elegirCuenta(que); onChange(r.info); setHecho(!r.hecho ? 'error' : que === 'cifrar' ? 'cifrada' : 'dejada') } catch { setHecho('error') }
  }
  if (!info.preguntarCuenta && !hecho) return null
  return (
    <Caja pad className="preparar" head={<b>{hecho === 'cifrada' ? T.yaCifrada : T.sinCifrar}</b>}>
      {info.preguntarCuenta && (
        <>
          <p>{T.sinCifrarDetalle}</p>
          {info.cuentaOtraGuardada && <Aviso tone="atencion" style={{ marginBottom: 'var(--sp-2)' }}>{T.otraGuardada}</Aviso>}
          <div className="row" style={{ gap: 'var(--sp-2)', flexWrap: 'wrap' }}>
            <Boton size="sm" onClick={() => elegir('cifrar')}>{T.cifrarla}</Boton>
            <Boton size="sm" variant="ghost" onClick={() => elegir('dejar')}>{T.dejarla}</Boton>
          </div>
          <p className="muted small" style={{ marginTop: 'var(--sp-2)' }}>{T.dejarlaDetalle}</p>
        </>
      )}
      {hecho === 'error' && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.noSePudoCifrar}</Aviso>}
      {(hecho === 'cifrada' || hecho === 'dejada') && <><Aviso tone="ok">{hecho === 'cifrada' ? T.cifrada : T.dejada}</Aviso>{cerrar}</>}
    </Caja>
  )
}

/** Hay una cuenta guardada que no abrió: NAPIA no inventa otra sola. Tres salidas: reintentar, poner la tuya o crear una nueva. */
function CuentaNoAbre({ info, onChange }: { info: SockseekInfo; onChange: (i: SockseekInfo) => void }) {
  const [fallo, setFallo] = useState(false)
  const crear = async () => { try { onChange(await window.napia.cuentaAparte()) } catch { setFallo(true) } }
  return (
    <Caja pad className="preparar" head={<b>{T.noAbreTitulo}</b>}>
      <NoAbre info={info} onChange={onChange} />
      <p><b>{T.ponerMia}</b></p>
      <DondeQueda info={info} />
      <MiCuenta info={info} onChange={onChange} boton={T.usarLaMia} lista={T.cuentaLista} />
      <p style={{ marginTop: 'var(--sp-3)' }}>{T.crearDetalle}</p>
      <Boton size="sm" variant="ghost" onClick={crear}>{T.crearNueva}</Boton>
      {fallo && <Aviso tone="error" style={{ marginTop: 'var(--sp-2)' }}>{T.noSePudoCrear}</Aviso>}
      <p className="muted small" style={{ marginTop: 'var(--sp-2)' }}>{T.viejaApartada}</p>
    </Caja>
  )
}

/** `enAjustes`: solo «¿Ya tenés cuenta?» (cuando NAPIA armó una sola); arriba de la sección, solo lo que falta para poder bajar. */
export default function Preparar({ info, onChange, enAjustes }: { info: SockseekInfo | null; onChange: (i: SockseekInfo) => void; enAjustes?: boolean }) {
  if (!info) return null
  if (enAjustes) {
    if (!info.exe || !info.hasUser || !info.hasPass || !info.cuentaAuto) return null
    return (
      <details className="small muted">
        <summary>{T.tengoCuenta}</summary>
        <p style={{ margin: 'var(--sp-2) 0' }}>{T.tengoCuentaDetalle}</p>
        <DondeQueda info={info} />
        <MiCuenta info={info} onChange={onChange} boton={T.usarLaMia} lista={T.cuentaLista} />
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

  if (info.cuentaEnMac && info.cuentaSinGuardar) return <SinGuardar />
  if (info.hasUser && info.hasPass) return <PreguntaCuenta info={info} onChange={onChange} />
  if (info.cuentaNoAbre) return <CuentaNoAbre info={info} onChange={onChange} />
  return (
    <Caja pad className="preparar" head={<b>{T.faltaCuenta}<Info tip={TIP.soulseek} /></b>}>
      <p>{T.ponela}</p>
      <DondeQueda info={info} />
      <MiCuenta info={info} onChange={onChange} boton={T.usarLaMia} lista={T.cuentaLista} />
    </Caja>
  )
}

