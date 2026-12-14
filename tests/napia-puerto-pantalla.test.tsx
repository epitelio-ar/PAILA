// El cuadro del puerto (apps/napia/ui/src/Puerto.tsx) con la conexión compartida por la empresa de internet (CGNAT, 13/12):
// el aviso simple que pidió el autor, con su ⓘ, y sin «Cómo mejorarlo» ni pasos del router que no sirven. Y el puerto cerrado
// común, con su ⓘ y la guía. Se arma el HTML sin ventana (react-dom/server).
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { PuertoInfo } from '@paila/shared/napia'
import Puerto from '../apps/napia/ui/src/Puerto'

const base: PuertoInfo = { port: 2416, desde: 'config', router: { ok: false, motivo: 'sinRouter', detalle: 'x', nombre: null }, afuera: null, firewall: null, gateway: '192.168.18.1', ipLocal: '192.168.18.6', probando: false }
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, ' ')

describe('el cuadro del puerto', () => {
  it('con la conexión compartida: el aviso simple, la ⓘ de la IP pública y nada de pasos del router', () => {
    const html = renderToStaticMarkup(<Puerto puerto={{ ...base, compartida: true }} onProbar={() => {}} />)
    expect(texto(html)).toContain('Tu internet no deja abrir el puerto de Soulseek. NAPIA baja igual; algunos temas pueden tardar un poco más.')
    expect(html).toContain('se llama CGNAT')
    expect(texto(html)).not.toContain('Cómo mejorarlo')
    // aunque la bajada no conecte con nadie (urgente), no aparecen los pasos del router
    const urgente = texto(renderToStaticMarkup(<Puerto puerto={{ ...base, compartida: true }} urgente />))
    expect(urgente).not.toMatch(/Abrí la página de tu router|Asignación de puertos/)
  })
  it('el puerto cerrado común: «Puerto cerrado» con su ⓘ y la guía para quien quiera', () => {
    const t = texto(renderToStaticMarkup(<Puerto puerto={base} />))
    expect(t).toContain('Puerto cerrado')
    expect(t).toContain('Algunos temas tardan más y te pueden bajar menos personas.')
    expect(t).toContain('Cómo mejorarlo')
    expect(t).not.toContain('Soulseek. NAPIA baja igual')
  })
})
