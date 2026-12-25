// Dónde vuelve cada tema al deshacer «Sacar de la playlist» o «Limpiar playlist» (core/playlistops.ts, E211). Hasta el 25/12 deshacer
// reponía el orden entero de antes: pisaba lo que se hubiera reordenado después, y dos sacadas deshechas de la más vieja a la más nueva
// dejaban un tema al final. Ahora cada tema vuelve al lado del vecino que tenía, y el resto de la lista no se mueve. Puro, sin la base.
// Tests: tests/playlist-deshacer.test.ts.

/**
 * La lista con los temas de vuelta. `ahora`: como está; `orden`: como estaba cuando se sacaron; `vuelven`: los que vuelven; `otras`: el
 * orden que anotaron las demás sacadas de esa playlist. Cada uno va después del vecino de antes más cercano que siga en la lista (si no
 * queda ninguno, antes del de después; si tampoco, al final). Al lado puede haber temas que su sacada no conoció (otro que volvió
 * antes; todos, si su sacada dejó la lista vacía): de qué lado van lo dicen las otras sacadas. De los que ninguna conoce (agregados
 * después) no se sabe: quedan donde están.
 */
export function reponer(ahora: number[], orden: number[], vuelven: number[], otras: number[][] = []): number[] {
  const lista = [...ahora], lugar = new Map(orden.map((f, i) => [f, i]))
  const vaAntes = (a: number, b: number) => otras.some((o) => { const i = o.indexOf(a), j = o.indexOf(b); return i >= 0 && j >= 0 && i < j })
  const vecino = (desde: number, paso: 1 | -1) => { for (let k = desde + paso; k >= 0 && k < orden.length; k += paso) { const p = lista.indexOf(orden[k]); if (p >= 0) return p } return -1 }
  // en el orden de antes: así dos vecinos que vuelven juntos quedan uno detrás del otro
  for (const x of [...new Set(vuelven)].sort((a, b) => (lugar.get(a) ?? Infinity) - (lugar.get(b) ?? Infinity))) {
    if (lista.includes(x)) continue
    const i = lugar.get(x)
    if (i == null) { lista.push(x); continue }
    const antes = vecino(i, -1), despues = antes < 0 ? vecino(i, 1) : -1
    let en = antes >= 0 ? antes + 1 : despues >= 0 ? despues : lista.length
    if (antes >= 0) while (en < lista.length && !lugar.has(lista[en]) && vaAntes(lista[en], x)) en++
    else while (en > 0 && !lugar.has(lista[en - 1]) && vaAntes(x, lista[en - 1])) en-- // también sin ningún vecino suyo (su sacada dejó la lista vacía)
    lista.splice(en, 0, x)
  }
  return lista
}
