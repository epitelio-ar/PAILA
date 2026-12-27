// Para los tests de la mezcla (otra-mezcla.test.ts y napia-para-escuchar.test.ts): el mismo tema en mono, en dos canales iguales o en
// estéreo de verdad, hecho con ffmpeg. Nada suena.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
/** Un tema con esa mezcla: `mono` (un canal), `falso` (dos canales iguales) o `estereo` (la misma melodía, con otro ruido en cada lado). */
export function temaConMezcla(out: string, nota: number, mezcla: 'mono' | 'falso' | 'estereo', args: string[], title: string, artist = 'Banda') {
  fs.mkdirSync(path.dirname(out), { recursive: true })
  const voz = `0.3*sin(2*PI*(${nota}+110*gte(mod(t,4),2))*t)+0.2*sin(2*PI*${nota * 1.5}*t)*lt(mod(t,3),1.5)`
  const ruido = (s: number) => `anoisesrc=d=30:c=pink:a=0.25:s=${s}:r=44100`
  const lados = mezcla === 'estereo' ? '[v]asplit[a][b];[a][1]amix=inputs=2:normalize=0[l];[b][2]amix=inputs=2:normalize=0[r];[l][r]join=inputs=2:channel_layout=stereo' : `[v][1]amix=inputs=2:normalize=0,aformat=channel_layouts=mono${mezcla === 'falso' ? ',pan=stereo|c0=c0|c1=c0' : ''}[x];[x][2]amix=inputs=2:duration=first:weights=1 0:normalize=0`
  execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', `aevalsrc='${voz}':s=44100:d=30`, '-f', 'lavfi', '-i', ruido(7), '-f', 'lavfi', '-i', ruido(8),
    '-filter_complex', `[0]anull[v];${lados}`, ...(mezcla === 'mono' ? ['-ac', '1'] : []), ...args, '-metadata', `artist=${artist}`, '-metadata', `title=${title}`, out])
}
