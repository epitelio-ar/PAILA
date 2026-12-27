// Lo que el autor apretó y no hacía nada el 22/12: la ⓘ de la onda de cerca (13 clics; el arrastre se quedaba con el mouse) y el atajo
// «Mayús + E» del texto de la cola vacía (8 clics: en negrita parecía un botón y es una tecla).
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { emptyQ } from '@paila/shared/playqueue'
import { AyudaZoom, GrillaZoom } from '../apps/paila/ui/src/GrillaZoom'
import { Freno } from '../apps/paila/ui/src/freno'
import PlayerQueue from '../apps/paila/ui/src/PlayerQueue'

describe('la ⓘ de la onda de cerca', () => {
  it('apretarla no empieza el arrastre de la onda', () => {
    const stopPropagation = vi.fn()
    AyudaZoom().props.onPointerDown({ stopPropagation })
    expect(stopPropagation).toHaveBeenCalledOnce()
    vi.stubGlobal('localStorage', { getItem: () => null })
    try {
      const html = renderToStaticMarkup(<GrillaZoom vista={null} onda="cargando" ahora={() => 0} time={0} total={100} freno={new Freno(() => null, () => null, () => {})} />)
      expect(html).toContain(renderToStaticMarkup(<AyudaZoom />))
    } finally { vi.unstubAllGlobals() }
  })
})

describe('la cola', () => {
  it('cómo se suman temas, con los atajos como teclas, está en la ayuda de «Después» y no ocupando la pantalla', () => {
    const nada = () => {}
    const html = renderToStaticMarkup(<PlayerQueue inline q={emptyQ} info={new Map()} follow="vista" label="" onFollow={nada} onJump={nada} onRemove={nada} onSkip={nada} onClear={nada} onClose={nada} onMove={nada} onDrop={nada} />)
    expect(html).toMatch(/Después[^]*Para sumar temas a la cola[^<]*la tecla E [^<]*Mayús \+ E/)
    expect(html.replace(/<[^>]*>/g, '')).not.toContain('Para sumar temas')
  })
})
