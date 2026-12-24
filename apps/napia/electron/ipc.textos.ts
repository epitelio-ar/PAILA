// Los textos del proceso principal de NAPIA (ipc.ts), en castellano y en inglés (ver @paila/shared/idioma): avisos que se
// ven en la pantalla y las líneas que NAPIA suma al registro de "Ver el detalle". Los nombres de archivos y carpetas no.
import { textos } from '@paila/shared/idioma'

export const T = textos({
  conElDisco: { es: 'Llegó con el disco entero.', en: 'Arrived with the whole album.' },
  sinFreno: {
    es: 'Este sockseek no es el que trae NAPIA: al buscar satura el router (por un rato no anda ni internet). Hace falta el sockseek de NAPIA.',
    en: 'This sockseek isn\'t the one that comes with NAPIA: when it searches, it overloads the router (for a while not even the internet works). You need NAPIA\'s sockseek.',
  },
  seCorto: { es: 'Tu internet se cortó un rato mientras sockseek buscaba.', en: 'Your internet dropped for a while as sockseek was searching.' },
  siSeRepite: { es: 'Si se repite, probá de nuevo más tarde.', en: 'If it happens again, try again later.' },
  noConecta: {
    es: 'sockseek encontró los temas, pero tu internet no deja que los que los tienen te los manden.',
    en: 'sockseek found the tracks, but your internet won\'t let the people who have them send them to you.',
  },
  comoArreglarlo: { es: ' Abajo está cómo arreglarlo (una sola vez).', en: ' Below is how to fix it (just once).' },
  sinSockseek: { es: 'No encontramos sockseek en esta compu.', en: 'Couldn\'t find sockseek on this computer.' },
  confirmaCarpeta: { es: 'Primero confirmá dónde guardar lo que baje (paso 2).', en: 'First confirm where to save what you download (step 2).' },
  cierreRoto: {
    es: (causa: string) => `Hubo un problema al cerrar la lista${causa}. Si falta algo, volvé a bajarla.`,
    en: (causa: string) => `There was a problem closing the list${causa}. If something is missing, download it again.`,
  },
  noArranco: {
    es: (causa: string) => `La lista no pudo empezar${causa}. Probá de nuevo con «Otra vez».`,
    en: (causa: string) => `The list couldn't start${causa}. Try again with “Again”.`,
  },
  sinLugar: { es: ': no queda lugar en el disco', en: ': the disk is full' },
  sinPermiso: { es: ': Windows no deja escribir en la carpeta, o la tiene tomada otro programa', en: ": Windows won't allow writing to the folder, or another program is using it" },
  sinCarpeta: { es: ': no se encuentra la carpeta o el disco', en: ": the folder or disk can't be found" },
  sinAjustes: {
    es: 'Otro programa tiene tomados los ajustes de NAPIA.',
    en: "Another program is using NAPIA's settings.",
  },
  sigueAlLeer: { es: 'Apenas se puedan leer, sigue sola.', en: 'It will continue on its own as soon as they can be read.' },
  seCerro: { es: 'Se cerró NAPIA.', en: 'NAPIA was closed.' },
  sigoSola: { es: (min: number) => `Vuelvo a probar sola en ${min === 1 ? '1 minuto' : `${min} minutos`}.`, en: (min: number) => `I'll try again on my own in ${min === 1 ? '1 minute' : `${min} minutes`}.` },
  guardarFaltan: { es: 'Guardar lo que no se encontró', en: 'Save what wasn\'t found' },
  texto: { es: 'Texto', en: 'Text' },
  puertoAbierto: {
    es: (port: number, via: string, confirmado: boolean) => `[napia] Puerto ${port} abierto en el router (${via}${confirmado ? ', confirmado' : ''}).`,
    en: (port: number, via: string, confirmado: boolean) => `[napia] Port ${port} opened on the router (${via}${confirmado ? ', confirmed' : ''}).`,
  },
  puertoNo: {
    es: (port: number, detalle: string) => `[napia] No se pudo abrir el puerto ${port} en el router: ${detalle}`,
    en: (port: number, detalle: string) => `[napia] Couldn't open port ${port} on the router: ${detalle}`,
  },
  pruebaAfuera: {
    es: (port: number, r: 'abierto' | 'cerrado') => `[napia] Prueba de Soulseek desde internet: puerto ${port} ${r}.`,
    en: (port: number, r: 'abierto' | 'cerrado') => `[napia] Soulseek's test from the internet: port ${port} ${r === 'abierto' ? 'open' : 'closed'}.`,
  },
  trabado: { es: '[napia] Sin conexión al servidor de Soulseek: el router se trabó.', en: '[napia] No connection to the Soulseek server: the router got stuck.' },
  volvio: { es: '[napia] Volvió la conexión al servidor de Soulseek.', en: '[napia] The connection to the Soulseek server is back.' },
  lentas: {
    es: (temas: string[]) => `[napia] Solo quedaban fuentes muy lentas: se paran y se busca otra para ${temas.join(', ')}.`,
    en: (temas: string[]) => `[napia] Only very slow sources were left: they're stopped and another source is tried for ${temas.join(', ')}.`,
  },
  // sin el nombre del usuario (13/12): lo que se ve o se exporta no dice de quién se baja
  fama: {
    es: (c: 'dudoso' | 'vetado') => `[napia] ${c === 'vetado' ? 'Un usuario ya mandó varios truchos y ninguno bueno: no se le baja más.' : 'Un usuario mandó un trucho: sus archivos quedan para el final.'}`,
    en: (c: 'dudoso' | 'vetado') => `[napia] ${c === 'vetado' ? 'A user has sent several bogus files and no good one: nothing more is downloaded from them.' : 'A user sent a bogus file: their files are left for last.'}`,
  },
  sinConexion: {
    es: '[napia] Con un usuario no se pudo conectar dos veces y nunca mandó nada: sus archivos quedan para el final por 7 días.',
    en: '[napia] A user couldn\'t be reached twice and never sent anything: their files are left for last for 7 days.',
  },
  truchasMuestra: {
    es: (temas: string[]) => `[napia] Mientras bajaba, un pedazo ya sonaba trucho: se para y se busca otra fuente para ${temas.join(', ')}.`,
    en: (temas: string[]) => `[napia] While downloading, a piece already sounded bogus: it's stopped and another source is tried for ${temas.join(', ')}.`,
  },
})

/** El problema de una corrida que NAPIA ve por su cuenta (el router trabado, nadie se conecta), con o sin el sockseek con freno. */
export const problemas = {
  routerTrabado: (freno: boolean) => `${T.seCorto} ${freno ? T.siSeRepite : T.sinFreno}`,
  noConecta: (freno: boolean) => `${T.noConecta}${freno ? T.comoArreglarlo : ` ${T.sinFreno}`}`,
}

/** La causa de un error, para la persona: lo de Node («EPERM: operation not permitted, unlink 'C:\\…'») queda solo en el registro de fallas. */
export function causaDe(e: unknown): string {
  const c = (e as NodeJS.ErrnoException | null)?.code
  return c === 'ENOSPC' ? T.sinLugar : c === 'EPERM' || c === 'EACCES' || c === 'EBUSY' || c === 'EROFS' ? T.sinPermiso : c === 'ENOENT' || c === 'ENOTDIR' || c === 'EEXIST' ? T.sinCarpeta : ''
}
