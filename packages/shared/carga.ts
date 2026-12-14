// Pantalla de carga de PAILA y NAPIA (la ventanita con la oreja o la nariz que se ve mientras abre la ventana principal):
// el HTML mínimo (sin React, con las imágenes adentro como data URL, así aparece al instante) y cuándo corresponde mostrarla.
// Lo usan apps/paila/electron/splash.ts y apps/napia/electron/splash.ts.

export interface CargaPedida {
  /** El nombre que va debajo del dibujo ("PAILA", "NAPIA"). */
  nombre: string
  /** El color de la marca (el del nombre y los puntitos). */
  color: string
  /** Los dibujos como data URL, sin fondo ni contorno de color. Con varios hace una animación corta (en orden, con un respiro al final); con uno, respira. */
  cuadros: string[]
}

/** Tiempo de cada cuadro de la animación, en milisegundos. */
export const MS_CUADRO = 320
/** Cuánto se queda el último cuadro antes de volver a empezar, en milisegundos. */
export const MS_RESPIRO = 700

/** El HTML de la pantalla de carga: fondo transparente, el dibujo al medio y el nombre abajo. */
export function htmlDeCarga(p: CargaPedida): string {
  const imgs = p.cuadros.map((src, i) => `<img src="${src}" alt=""${i === 0 ? ' class="on"' : ''}>`).join('')
  const n = p.cuadros.length
  const color = /^#[0-9a-f]{3,8}$/i.test(p.color) ? p.color : '#ff9a3c'
  const nombre = p.nombre.replace(/[^\p{L}\p{N} ]/gu, '')
  return `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;height:100%;overflow:hidden;background:transparent;user-select:none;-webkit-app-region:no-drag}
body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font-family:'Segoe UI',system-ui,sans-serif}
.dibujo{position:relative;width:300px;height:300px}
.dibujo img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;opacity:0;transition:opacity .18s linear}
.dibujo img.on{opacity:1}
.uno img{opacity:1;animation:respira 1.6s ease-in-out infinite}
@keyframes respira{0%,100%{transform:scale(1)}50%{transform:scale(1.045)}}
.nombre{font-weight:900;font-size:34px;letter-spacing:.32em;margin-right:-.32em;color:${color};text-shadow:0 2px 10px rgba(0,0,0,.45)}
.puntos{display:flex;gap:7px;height:8px}
.puntos i{width:7px;height:7px;border-radius:50%;background:${color};opacity:.25;animation:p 1.2s ease-in-out infinite}
.puntos i:nth-child(2){animation-delay:.2s}.puntos i:nth-child(3){animation-delay:.4s}
@keyframes p{0%,100%{opacity:.25}40%{opacity:1}}
</style></head><body>
<div class="dibujo${n > 1 ? '' : ' uno'}">${imgs}</div>
<div class="nombre">${nombre}</div><div class="puntos"><i></i><i></i><i></i></div>
${n > 1 ? `<script>
var im=document.querySelectorAll('.dibujo img'),k=0;
function paso(){im[k].classList.remove('on');k=(k+1)%im.length;im[k].classList.add('on');setTimeout(paso,k===im.length-1?${MS_CUADRO + MS_RESPIRO}:${MS_CUADRO})}
setTimeout(paso,${MS_CUADRO});
</script>` : ''}
</body></html>`
}

/**
 * ¿Corresponde mostrar la pantalla de carga? No en las pruebas ni en las corridas sin ventana (oculta, captura, medición del arranque),
 * ni cuando esta es la segunda copia abierta (esa se cierra sola y trae al frente la primera).
 */
export function cargaPermitida(env: Record<string, string | undefined>, opts: { segundaCopia?: boolean; sinVentana?: boolean } = {}): boolean {
  if (opts.segundaCopia || opts.sinVentana) return false
  if (env.VITEST || env.NODE_ENV === 'test') return false
  return !['PAILA_OCULTA', 'PAILA_SNAPSHOT', 'PAILA_ARRANQUE', 'NAPIA_OCULTA', 'NAPIA_SNAPSHOT', 'PAILA_SIN_CARGA'].some((k) => !!env[k])
}

/** Cuánto como máximo se queda la pantalla de carga si la ventana principal nunca avisa que está lista (por si algo falla). */
export const TOPE_CARGA_MS = 25_000
