// Lo que la pantalla de NAPIA dice de la cuenta de Soulseek (E153, segunda vuelta; apps/napia/ui/src/Preparar.tsx y Cuenta.tsx):
// si la cuenta guardada no abrió, lo dice en simple y da las tres salidas (reintentar, poner la mía, crear una nueva) en vez de
// «falta tu cuenta»; la pregunta avisa si hay otra cuenta guardada; y antes de las dos casillas dice dónde queda la contraseña
// según lo que pasa en esta compu (cifrada y solo acá, sin cifrar en un archivo, sin guardar). Se arma el HTML sin ventana.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { SockseekInfo } from '@paila/shared/napia'
import Preparar from '../apps/napia/ui/src/Preparar'
import Cuenta, { DondeQueda } from '../apps/napia/ui/src/Cuenta'

const base: SockseekInfo = {
  exe: 'sockseek.exe', exeFrom: 'con NAPIA', version: '3.1.0-napia.13', freno: true, config: null, configDefault: 'x', outputDir: null, onComplete: false, moveTo: [],
  listenPort: null, soulseekQtOpen: false, hasUser: true, hasPass: true, cuentaAuto: false,
}
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')
const preparar = (i: Partial<SockseekInfo>) => texto(renderToStaticMarkup(<Preparar info={{ ...base, ...i }} onChange={() => {}} />))
const ventana = (i: Partial<SockseekInfo>) => texto(renderToStaticMarkup(<Cuenta info={{ ...base, ...i }} running={false} onChange={() => {}} onClose={() => {}} />))
const donde = (i: Partial<SockseekInfo>) => texto(renderToStaticMarkup(<DondeQueda info={{ ...base, ...i }} />))

const NO_ABRE = 'NAPIA no pudo abrir la cuenta de Soulseek que tiene guardada en esta compu. Puede pasar si se reinstaló Windows, si los datos vienen de otra compu o si NAPIA se cerró de golpe justo después de guardarla.'

describe('la cuenta guardada no abrió', () => {
  it('arriba de todo: lo dice en simple, con las tres salidas, y que lo viejo no se borra', () => {
    const t = preparar({ hasPass: false, cuentaNoAbre: true })
    expect(t).toContain(NO_ABRE)
    for (const boton of ['Reintentar', 'Poner mi cuenta', 'Usar mi cuenta', 'Crear una cuenta nueva']) expect(t).toContain(boton)
    expect(t).toContain('la que no abrió queda apartada en un archivo: no se borra')
    expect(t).not.toContain('Falta tu cuenta de Soulseek')
    // también sin usuario a la vista (el archivo de la cuenta no se pudo leer)
    expect(preparar({ hasUser: false, hasPass: false, cuentaNoAbre: true })).toContain(NO_ABRE)
  })

  it('en la ventana de la cuenta: lo mismo, con «Reintentar», en vez de «todavía no tiene cuenta»', () => {
    const t = ventana({ hasPass: false, cuentaNoAbre: true })
    expect(t).toContain(NO_ABRE)
    expect(t).toContain('Reintentar')
    expect(t).not.toContain('NAPIA todavía no tiene cuenta de Soulseek.')
    expect(t).toContain('Usar una cuenta de NAPIA')
  })

  it('sin cuenta de verdad (nunca hubo): «falta tu cuenta» y las dos casillas, como siempre', () => {
    const t = preparar({ hasUser: false, hasPass: false })
    expect(t).toContain('Falta tu cuenta de Soulseek')
    expect(t).not.toContain(NO_ABRE)
    expect(t).not.toContain('Crear una cuenta nueva')
  })
})

describe('la pregunta de una sola vez', () => {
  it('«Listo» no dice «la próxima vez que abras NAPIA»: quien comparte la tiene en la bandeja, y abrir la ventana no es arrancar', () => {
    const fuente = fs.readFileSync(path.join(__dirname, '..', 'apps/napia/ui/src/Preparar.tsx'), 'utf8')
    expect(fuente).toContain("es: 'Listo: quedó guardada cifrada. La línea de la contraseña sale del archivo la próxima vez que NAPIA arranque. Si compartís música, cerrar la ventana no alcanza")
    expect(fuente).not.toMatch(/próxima vez que abras NAPIA|next time you open NAPIA/)
  })

  it('avisa si NAPIA ya tiene guardada otra cuenta', () => {
    const t = preparar({ preguntarCuenta: true })
    expect(t).toContain('Tu contraseña de Soulseek está escrita sin cifrar')
    for (const boton of ['Guardarla cifrada (recomendado)', 'Dejarla en el archivo']) expect(t).toContain(boton)
    expect(t).not.toContain('NAPIA ya tiene guardada otra cuenta cifrada')
    expect(preparar({ preguntarCuenta: true, cuentaOtraGuardada: true })).toContain('NAPIA ya tiene guardada otra cuenta cifrada, distinta de la que está escrita en ese archivo')
    // con la cuenta puesta y sin pregunta, arriba no hay nada
    expect(preparar({})).toBe('')
  })
})

describe('dónde queda la contraseña que se ponga, según esta compu', () => {
  it('cifrada: y que vale solo en esta compu y con este usuario de Windows', () => {
    const t = donde({})
    expect(t).toContain('NAPIA guarda la contraseña cifrada con tu cuenta de Windows')
    expect(t).toContain('Vale solo en esta compu y con tu usuario de Windows: en otra compu, o si se reinstala Windows, hay que ponerla de nuevo.')
    // entre los dos tiempos la contraseña sigue escrita en la config: no se afirma que no queda en ningún archivo
    expect(t).not.toMatch(/en ningún archivo/)
  })

  it('mientras la config conserve una contraseña escrita (hasta el próximo arranque), la ventana lo avisa y dice cómo se va', () => {
    const AVISO = 'en el archivo de configuración de sockseek todavía hay una contraseña escrita sin cifrar. NAPIA la saca sola la próxima vez que arranque.'
    expect(ventana({ cuentaViejaEnArchivo: true })).toContain(AVISO)
    expect(ventana({ cuentaViejaEnArchivo: true })).toContain('elegí «Salir» en su ícono y abrila de nuevo, o reiniciá la compu')
    expect(ventana({})).not.toContain(AVISO)
  })

  it('si esa contraseña no va a salir sola, no promete que sale: dice por qué queda y en qué archivo', () => {
    const config = 'D:\\Datos\\sockseek\\sockseek.conf', SALE = 'NAPIA la saca sola la próxima vez que arranque'
    const fija = ventana({ config, cuentaViejaQueda: 'fija' })
    expect(fija).toContain(`todavía hay una contraseña escrita sin cifrar, y NAPIA no pudo sacarla: el archivo no se deja modificar. Está en ${config}. Podés abrirlo y borrar a mano el renglón que empieza con «password» (o «pass»).`)
    expect(fija).not.toContain(SALE)
    const rara = ventana({ config, cuentaViejaQueda: 'rara' })
    expect(rara).toContain(`hay una contraseña escrita sin cifrar, de una forma que NAPIA no toca: queda escrita ahí (${config}). Para que no quede, poné tu cuenta acá abajo y después borrala de ese archivo a mano.`)
    expect(rara).not.toContain(SALE)
    expect(rara).not.toContain('no pudo sacarla')
    for (const t of [ventana({ config }), ventana({ config, cuentaViejaEnArchivo: true })]) expect(t).not.toMatch(/no pudo sacarla|NAPIA no toca/)
  })

  it('donde no se cifra no dice que la guarda cifrada: avisa lo que pasa', () => {
    const casos: [Partial<SockseekInfo>, string][] = [
      [{ cuentaEnArchivo: true }, 'la contraseña queda escrita sin cifrar en un archivo (la configuración de sockseek). No uses una contraseña que tengas en otro lado.'],
      [{ cuentaNoCifra: true }, 'esta compu ahora no puede cifrar. La cuenta que pongas no queda guardada: vale hasta que cierres NAPIA.'],
      [{ cuentaDePrueba: true }, 'Esta NAPIA es de prueba (no es la instalada, o usa otra carpeta de datos). La cuenta que pongas acá no se guarda'],
    ]
    for (const [i, dice] of casos) {
      expect(donde(i)).toContain(dice)
      expect(donde(i)).not.toContain('guarda la contraseña cifrada')
      expect(ventana(i)).toContain(dice)
      expect(ventana(i)).not.toContain('guarda la contraseña cifrada')
    }
    // y la que inventa NAPIA, igual: donde no se guarda no dice que «los guarda en tu compu»
    const GUARDA = 'NAPIA inventa un usuario y una contraseña nuevos y los guarda en tu compu.', NO_GUARDA = 'NAPIA inventa un usuario y una contraseña nuevos. No se guardan: valen hasta que cierres esta NAPIA.'
    for (const i of [{ cuentaDePrueba: true }, { cuentaNoCifra: true }]) { expect(ventana(i)).toContain(NO_GUARDA); expect(ventana(i)).not.toContain(GUARDA) }
    for (const i of [{}, { cuentaEnArchivo: true }]) { expect(ventana(i)).toContain(GUARDA); expect(ventana(i)).not.toContain(NO_GUARDA) }
    expect(ventana({ cuentaSinGuardar: true })).toContain('La cuenta no quedó guardada en esta compu: vale hasta que cierres NAPIA')
    for (const i of [{}, { cuentaEnArchivo: true }, { cuentaNoAbre: true, hasPass: false }]) expect(ventana(i)).not.toContain('NAPIA no lee ni guarda tu contraseña')
  })
})
