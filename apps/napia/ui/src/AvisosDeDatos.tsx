// Arriba de la sección, solo si pasa algo con los datos de NAPIA (las listas, los ajustes, el historial, lo que aprendió, cómo terminó cada lista): otro programa
// los tiene tomados, lo nuevo no se pudo guardar, o no se entendían y se empezó de nuevo. Qué pasa lo dice core/datos/archivo-cuidado.ts.
import type { AvisoDatos } from '@paila/shared/napia'
import { Aviso } from '@paila/diseno'
import { textos } from '@paila/shared/idioma'

const T = textos({
  ajustes: { es: 'tus ajustes', en: 'your settings' },
  listas: { es: 'tus listas', en: 'your lists' },
  historial: { es: 'el historial', en: 'the history' },
  memoria: { es: 'lo que aprendió al bajar', en: 'what it learned while downloading' },
  avisos: { es: 'lo que le cuenta a PAILA', en: 'what it tells PAILA' },
  espera: {
    es: (que: string) => `NAPIA no puede abrir ${que}: otro programa está usando el archivo. Lo nuevo queda guardado aparte y NAPIA sigue probando sola.`,
    en: (que: string) => `NAPIA can't open ${que}: another program is using the file. Anything new is saved separately and NAPIA keeps trying on its own.`,
  },
  sinGuardar: {
    es: (que: string) => `NAPIA no puede guardar ${que}. Sigue probando sola; si la cerrás ahora, lo último se pierde. Fijate que haya lugar en el disco.`,
    en: (que: string) => `NAPIA can't save ${que}. It keeps trying on its own; if you close it now, the latest changes are lost. Check that the disk isn't full.`,
  },
  roto: {
    es: (que: string, aparte: string) => `El archivo con ${que} estaba dañado. NAPIA lo dejó aparte (${aparte}) y empezó otro.`,
    en: (que: string, aparte: string) => `The file with ${que} was damaged. NAPIA set it aside (${aparte}) and started a new one.`,
  },
})

const frase = (a: AvisoDatos) => (a.pasa === 'roto' ? T.roto(T[a.que], a.aparte ?? '') : T[a.pasa](T[a.que]))

export function AvisosDeDatos({ datos }: { datos?: AvisoDatos[] }) {
  return <>{datos?.map((a) => <Aviso key={`${a.que} ${a.pasa} ${a.aparte ?? ''}`} tone={a.pasa === 'sinGuardar' ? 'error' : 'atencion'} style={{ marginBottom: 'var(--sp-3)' }}>{frase(a)}</Aviso>)}</>
}
