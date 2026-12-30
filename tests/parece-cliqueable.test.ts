// Tropiezos del 17/12 (`clicSuelto`, «parece»): los textos de la tarjeta de un trabajo en marcha («25 encontrados», «Empezó a
// las…», «falta menos de 1 min») tenían la manito y el registro de uso los contaba como «no hace nada», pero tocar la tarjeta abre el detalle (atajo con el
// mouse; con teclado está «Ver qué está haciendo»): ahora el registro lo sabe. Y lo que de verdad no hacía nada con un clic, arreglado.
import fs from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('lo que parece cliqueable hace algo', () => {
  it('la tarjeta de un trabajo en marcha: tocarla abre el detalle, y el registro de uso lo sabe (data-tocable); no es un botón porque adentro tiene botones', () => {
    const t = fs.readFileSync('apps/paila/ui/src/jobs.tsx', 'utf8')
    expect(t).toMatch(/onClick=\{tocar\} title=\{job\.running \? T\.detalleTip : undefined\} data-tocable=\{job\.running \? '' : undefined\}>/)
    expect(fs.readFileSync('packages/diseno/src/uso.ts', 'utf8')).toMatch(/\[data-tocable\]'/)
  })

  it('una fila de la Bandeja que se abre con doble clic no lleva manito (la manito promete un clic), y lo dice el cartelito', () => {
    const t = fs.readFileSync('apps/paila/ui/src/BandejaMismo.tsx', 'utf8')
    expect(t).toMatch(/<div className="bj-fila bj-par" \{\.\.\.alDobleClic\(comparar\)\} title=\{comparar \? T\.dobleClicTip : undefined\}>/)
    expect(t).not.toMatch(/alDobleClic\(comparar\)\} style=\{comparar \? \{ cursor: 'pointer' \}/)
  })
})
