// El aviso chico de versión nueva de NAPIA (PAILA y NAPIA vienen en el mismo instalador: antes solo PAILA avisaba). Una franja debajo de
// la cabecera: «Hay una versión nueva de PAILA y NAPIA (X.Y.Z) · Qué trae · Instalar ahora». Instalar cierra PAILA y NAPIA, instala
// y vuelve a abrir. «Ahora no» lo esconde hasta la próxima vez que abras NAPIA. Si PAILA ya la está bajando, lo dice y espera.
import { useEffect, useState } from 'react'
import { Barra, Boton, CuerpoNovedad } from '@paila/diseno'
import type { UpdateState } from '@paila/shared/types'
import { textos } from '@paila/shared/idioma'

const T = textos({
  hay: { es: (v: string) => `Hay una versión nueva de PAILA y NAPIA (${v})`, en: (v: string) => `There's a new version of PAILA and NAPIA (${v})` },
  queTrae: { es: 'Qué trae', en: "What's new" },
  ocultarTrae: { es: 'Ocultar lo que trae', en: "Hide what's new" },
  instalar: { es: 'Instalar ahora', en: 'Install now' },
  ahoraNo: { es: 'Ahora no', en: 'Not now' },
  ahoraNoTip: { es: 'Vuelve a avisar la próxima vez que abras NAPIA', en: 'It will tell you again next time you open NAPIA' },
  irPagina: { es: 'Ir a la página', en: 'Go to the page' },
  bajando: { es: (p: number) => `Bajando la versión nueva… ${p} %`, en: (p: number) => `Downloading the new version… ${p}%` },
  cierra: { es: 'Se cierran PAILA y NAPIA, se instala y vuelven a abrir (menos de un minuto). Tu música y tus listas quedan como están.', en: 'PAILA and NAPIA close, it installs and they open again (less than a minute). Your music and your lists stay as they are.' },
  reintentar: { es: 'Probar de nuevo', en: 'Try again' },
})

export default function VersionNueva() {
  const [st, setSt] = useState<UpdateState | null>(null)
  const [oculto, setOculto] = useState<string | null>(null)
  const [trae, setTrae] = useState(false)
  useEffect(() => { void window.napia.updates().then(setSt); return window.napia.onUpdates(setSt) }, [])
  const v = st?.available?.version
  if (!st || !v || oculto === v || !['hay', 'bajando', 'lista', 'error'].includes(st.phase)) return null // idioma-ok
  const nov = st.available?.novedad
  const pagina = st.portable || st.mac
  const hacer = async (p: Promise<UpdateState>) => setSt(await p)
  return (
    <div className="napia-version" role="status">
      <div className="row napia-version-fila">
        <b>{T.hay(v)}</b>
        {st.phase === 'hay' && (<>
          {nov && <button type="button" className="enlace" onClick={() => setTrae(!trae)}>{trae ? T.ocultarTrae : T.queTrae}</button>}
          <Boton size="sm" onClick={() => hacer(window.napia.updatesActualizar())} title={T.cierra}>{pagina ? T.irPagina : T.instalar}</Boton>
        </>)}
        {st.phase === 'lista' && <Boton size="sm" onClick={() => hacer(window.napia.updatesInstalar())}>{T.instalar}</Boton>}
        {st.phase === 'error' && <Boton size="sm" variant="ghost" onClick={() => hacer(window.napia.updatesActualizar())}>{T.reintentar}</Boton>}
        {st.phase !== 'bajando' && <Boton size="sm" variant="ghost" onClick={() => setOculto(v)} title={T.ahoraNoTip}>{T.ahoraNo}</Boton>}
      </div>
      {st.phase === 'bajando' && (<><Barra value={(st.progress ?? 0) * 100} /><p className="small muted">{T.bajando(Math.round((st.progress ?? 0) * 100))}</p></>)}
      {st.error && <p className="small hint hint-warn">{st.error}</p>}
      {trae && nov && <div className="novedades napia-version-trae"><CuerpoNovedad n={nov} /></div>}
    </div>
  )
}
