// El aviso de la clave personal de AcoustID (ui/src/AvisoAcoustid.tsx) en «Disco, año y pista» y en la Bandeja (E127, 22/12/2026):
// antes solo salía en Track ID, el tracklist de sets, los nombres oficiales y Configuración, y ahí la búsqueda seguía solo por el nombre
// sin que la persona se enterara. Con la clave cargada no sale; sin ella, antes del corte avisa que va a hacer falta y después, que
// se busca solo por el nombre. Una sola vez por pantalla.
import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { faltaClaveUsuario } from '@paila/core/online/acoustid'
import AvisoAcoustid, { type QueAcoustid } from '../apps/paila/ui/src/AvisoAcoustid'

const antes = Date.parse('2026-12-31T23:59:00Z'), despues = Date.parse('2027-01-01T00:00:01Z')
const leer = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
/** Lo que muestra una pantalla con el aviso puesto como en el código (`antes`), según la clave personal y la hora. */
const aviso = (que: QueAcoustid, usuario: string | null, ahora: number) =>
  texto(renderToStaticMarkup(<AvisoAcoustid antes que={que} falta={faltaClaveUsuario('app', usuario, ahora)} />))

const PANTALLAS: { archivo: string; que: QueAcoustid; dice: RegExp }[] = [
  { archivo: 'apps/paila/ui/src/DiscoAnioPista.tsx', que: 'nombre', dice: /por el nombre y el código del archivo, no por cómo suena/ },
  { archivo: 'apps/paila/ui/src/Inbox.tsx', que: 'bandeja', dice: /solo por el nombre, no por cómo suenan/ },
]

describe.each(PANTALLAS)('el aviso de AcoustID en $archivo', ({ archivo, que, dice }) => {
  it('está una sola vez, con el aviso previo y lo que deja de hacerse en esa pantalla', () => {
    const usos = leer(archivo).match(/<AvisoAcoustid\b[^>]*\/>/g) ?? []
    expect(usos).toEqual([`<AvisoAcoustid antes que="${que}" />`])
  })
  it('después del corte, sin la clave personal: busca solo por el nombre y dice dónde cargarla', () => {
    const t = aviso(que, null, despues)
    expect(t).toMatch(dice)
    expect(t).toContain('Configuración → Internet')
  })
  it('antes del corte, sin la clave personal: el mismo aviso previo que Configuración', () => {
    const t = aviso(que, null, antes)
    expect(t).toContain('Desde el 1 de enero de 2027 AcoustID va a pedir también tu clave personal')
    expect(t).not.toMatch(dice)
  })
  it('con la clave personal cargada, nada (ni antes ni después)', () => {
    expect(aviso(que, 'mia', antes)).toBe('')
    expect(aviso(que, 'mia', despues)).toBe('')
  })
})

describe('las otras pantallas siguen igual', () => {
  it('Track ID, sets y nombres oficiales: el aviso de la huella, solo después del corte', () => {
    for (const f of ['TrackId', 'Tracklist', 'OfficialNames']) expect(leer(`apps/paila/ui/src/${f}.tsx`)).toMatch(/<AvisoAcoustid \/>/)
    const html = (falta: 'ya' | 'pronto' | null) => texto(renderToStaticMarkup(<AvisoAcoustid falta={falta} />))
    expect(html('ya')).toContain('el reconocimiento por la huella del sonido queda apagado')
    expect(html('pronto')).toBe('')
  })
})
