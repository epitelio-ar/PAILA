// Arte de la pantalla de carga (PAILA y NAPIA): la oreja (5 cuadros, los mismos del Inicio) y la nariz, recortadas, SIN fondo ni
// contorno de color, chicas, en apps/*/build/carga/. Si el dibujo trae agujeros sueltos (la nariz tenía uno en el puente; los huecos entre los mocos se dejan: son fondo) los rellena
// con el tono de alrededor, y a la orilla le saca el medio píxel de color que quedó del recorte. Sin dependencias: canvas de Electron.
// Uso: node_modules/electron/dist/electron.exe scripts/iconos/carga.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs'), path = require('node:path')

const RAIZ = path.resolve(__dirname, '../..')
const ALTO = 300 // alto final: en la ventana de carga se ve a ~220 px (con zoom de pantalla también queda nítido)
const OREJAS = [1, 2, 3, 4, 5].map((n) => path.join(RAIZ, `apps/paila/ui/src/assets/oreja-${n}.png`))
const NARIZ = path.join(RAIZ, 'apps/napia/build/arte/napia-recorte.png')
const b64 = (f) => 'data:image/png;base64,' + fs.readFileSync(f).toString('base64')

app.disableHardwareAcceleration()
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 800, height: 600, webPreferences: { offscreen: true } })
  await w.loadURL('data:text/html,<body></body>')
  const r = await w.webContents.executeJavaScript(`(async () => {
    const ALTO = ${ALTO}
    const cargar = (u) => new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = mal; i.src = u })
    const lienzo = (a, h) => { const c = document.createElement('canvas'); c.width = a; c.height = h; return c }
    const aPix = (img) => { const c = lienzo(img.width, img.height), x = c.getContext('2d'); x.drawImage(img, 0, 0); return { c, x, d: x.getImageData(0, 0, c.width, c.height) } }
    // 1) agujeros: lo transparente que no toca el borde de la imagen (más 2 px de su halo) se rellena con el promedio de los vecinos, capa por capa
    const sinAgujeros = (img, hasta) => {
      const o = aPix(img), W = o.c.width, H = o.c.height, p = o.d.data, N = W * H
      const afuera = new Uint8Array(N), cola = []
      const mete = (x, y) => { const i = y * W + x; if (!afuera[i] && p[i * 4 + 3] < 40) { afuera[i] = 1; cola.push(i) } }
      for (let x = 0; x < W; x++) { mete(x, 0); mete(x, H - 1) }
      for (let y = 0; y < H; y++) { mete(0, y); mete(W - 1, y) }
      while (cola.length) { const i = cola.pop(), x = i % W, y = (i / W) | 0; if (x > 0) mete(x - 1, y); if (x < W - 1) mete(x + 1, y); if (y > 0) mete(x, y - 1); if (y < H - 1) mete(x, y + 1) }
      // cada agujero se mira entero: solo se rellena si está dentro de la zona permitida (en la nariz, el puente: los huecos de entre los mocos son fondo de verdad)
      const hueco = new Uint8Array(N), visto = new Uint8Array(N); let n = 0
      for (let s0 = 0; s0 < N; s0++) {
        if (afuera[s0] || visto[s0] || p[s0 * 4 + 3] >= 40) continue
        const comp = [s0], pila = [s0]; visto[s0] = 1; let maxY = 0
        while (pila.length) { const i = pila.pop(), x = i % W, y = (i / W) | 0; if (y > maxY) maxY = y
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const j = yy * W + xx; if (!visto[j] && !afuera[j] && p[j * 4 + 3] < 40) { visto[j] = 1; comp.push(j); pila.push(j) } } }
        if (maxY <= hasta * H) for (const i of comp) { hueco[i] = 1; n++ }
      }
      if (n) {
        const grande = new Uint8Array(hueco)
        for (let i = 0; i < N; i++) if (hueco[i]) { const x = i % W, y = (i / W) | 0
          for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const xx = x + dx, yy = y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && !afuera[yy * W + xx]) grande[yy * W + xx] = 1 } }
        let pend = []; for (let i = 0; i < N; i++) if (grande[i]) pend.push(i)
        while (pend.length) {
          const sig = [], pon = []
          for (const i of pend) {
            const x = i % W, y = (i / W) | 0; let r = 0, g = 0, b = 0, k = 0
            for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
              const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue
              const j = yy * W + xx; if (grande[j] || afuera[j] || p[j * 4 + 3] < 255 || p[j * 4] + p[j * 4 + 1] + p[j * 4 + 2] < 330) continue // sin los trazos negros: el tono es el de la piel
              r += p[j * 4]; g += p[j * 4 + 1]; b += p[j * 4 + 2]; k++
            }
            if (k) pon.push([i, r / k, g / k, b / k]); else sig.push(i)
          }
          if (!pon.length) break
          for (const [i, r, g, b] of pon) { p[i * 4] = r; p[i * 4 + 1] = g; p[i * 4 + 2] = b; p[i * 4 + 3] = 255; grande[i] = 0 }
          pend = sig
        }
        o.x.putImageData(o.d, 0, 0)
      }
      return { c: o.c, n }
    }
    // 2) la orilla: lo casi transparente se vuelve transparente (ahí vive el halo de color del recorte)
    const limpiarOrilla = (c) => {
      const x = c.getContext('2d'), d = x.getImageData(0, 0, c.width, c.height), p = d.data
      for (let i = 3; i < p.length; i += 4) if (p[i] < 70) p[i] = 0
      x.putImageData(d, 0, 0)
    }
    const fotos = [], huecos = []
    for (const u of ${JSON.stringify([...OREJAS, NARIZ].map(b64))}) {
      const s = sinAgujeros(await cargar(u), fotos.length < 5 ? 1 : 0.35); limpiarOrilla(s.c); fotos.push(s.c); huecos.push(s.n)
    }
    // un mismo encuadre para los cuadros de cada grupo (la oreja no salta de lugar)
    const encuadre = (cs) => {
      let x0 = 1e9, y0 = 1e9, x1 = 0, y1 = 0
      for (const c of cs) { const p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
        for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) if (p[(y * c.width + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } }
      const m = 6, cw = x1 - x0 + 1 + 2 * m, ch = y1 - y0 + 1 + 2 * m, w = Math.round(cw * ALTO / ch)
      return cs.map((c) => { const o = lienzo(w, ALTO), x = o.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, x0 - m, y0 - m, cw, ch, 0, 0, w, ALTO); return o.toDataURL('image/png').split(',')[1] })
    }
    return { orejas: encuadre(fotos.slice(0, 5)), nariz: encuadre(fotos.slice(5)), huecos }
  })()`)
  const escribir = (carpeta, nombres, datos) => { fs.mkdirSync(carpeta, { recursive: true }); datos.forEach((d, i) => fs.writeFileSync(path.join(carpeta, nombres[i]), Buffer.from(d, 'base64'))) }
  escribir(path.join(RAIZ, 'apps/paila/build/carga'), [1, 2, 3, 4, 5].map((n) => `oreja-${n}.png`), r.orejas)
  escribir(path.join(RAIZ, 'apps/napia/build/carga'), ['nariz.png'], r.nariz)
  console.log('listo: orejas y nariz en apps/*/build/carga (pixeles rellenados por dibujo:', r.huecos.join(', ') + ')')
  app.quit()
})
