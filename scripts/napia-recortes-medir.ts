// Lo que mide scripts/napia-recortes.ts en cada pantalla de NAPIA: qué se sale de su recuadro. Corre adentro de la ventana.
// - «se sale»: un elemento que pasa el borde derecho (o izquierdo) del recuadro que lo contiene y ese recuadro no lo deja ver
//   (overflow hidden, clip, auto o scroll): queda cortado o aparece una barra para el costado;
// - «cortado con …»: un texto que no entra y termina en puntos suspensivos; «no entra en el campo»: lo mismo en un campo para escribir;
// - «más alto»: un recuadro con el alto fijo cuyo contenido no entra;
// - «la ventana»: la página entera es más ancha que la ventana.
// De cada problema se anota el recuadro de más afuera (sin repetir sus hijos).

export interface Recorte { que: string; texto: string; como: 'se sale' | 'cortado con …' | 'no entra en el campo' | 'más alto' | 'la ventana'; px: number }

export const MEDIR_RECORTES = `(() => {
  const out = [], vistos = new Set()
  const nombre = (el) => el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\\s+/).join('.') : '')
  const texto = (el) => (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 70)
  const anotar = (el, como, px) => {
    for (let p = el; p; p = p.parentElement) if (vistos.has(p)) return
    vistos.add(el); out.push({ que: nombre(el), texto: texto(el), como, px: Math.round(px) })
  }
  const recorta = (s) => /hidden|clip|auto|scroll/.test(s)
  const raiz = document.querySelector('.napia') || document.body
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push({ que: 'html', texto: '', como: 'la ventana', px: document.documentElement.scrollWidth - innerWidth })
  for (const el of raiz.querySelectorAll('*')) {
    const r = el.getBoundingClientRect()
    if (r.width < 1 || r.height < 1) continue
    const s = getComputedStyle(el)
    if (s.visibility === 'hidden' || s.opacity === '0') continue
    // un campo cuyo texto no entra (se corta sin …)
    if ((el.tagName === 'INPUT' && /^(text|search|)$/.test(el.type)) && el.scrollWidth > el.clientWidth + 1) { anotar(el, 'no entra en el campo', el.scrollWidth - el.clientWidth); continue }
    // texto que termina en … (en un renglón, o en los renglones que deja: line-clamp)
    if (s.webkitLineClamp && s.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2) { anotar(el, 'cortado con …', el.scrollHeight - el.clientHeight); continue }
    if (s.textOverflow === 'ellipsis' && s.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 1) { anotar(el, 'cortado con …', el.scrollWidth - el.clientWidth); continue }
    // contenido más alto que un recuadro de alto fijo
    if (/hidden|clip/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 20) { anotar(el, 'más alto', el.scrollHeight - el.clientHeight); continue }
    // se sale del recuadro que lo contiene (el primero de afuera que no deja ver lo que sobra)
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) {
      const ps = getComputedStyle(p)
      if (!recorta(ps.overflowX)) continue
      const pr = p.getBoundingClientRect()
      const izq = pr.left + (parseFloat(ps.borderLeftWidth) || 0), der = pr.right - (parseFloat(ps.borderRightWidth) || 0) - (p.offsetWidth - p.clientWidth - (parseFloat(ps.borderLeftWidth) || 0) - (parseFloat(ps.borderRightWidth) || 0))
      const fuera = Math.max(r.right - der, izq - r.left)
      if (fuera > 1.5) anotar(el, 'se sale', fuera)
      break
    }
  }
  return out
})()`
