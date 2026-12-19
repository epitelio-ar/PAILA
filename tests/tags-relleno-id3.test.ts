// «Lucille.mp3» e «I Kissed A Girl» fallaban en cada Aplicar con «MPEG audio header not found» (tropiezos del 16 y 17/12):
// el MP3 traía más de 1024 bytes de relleno después de la etiqueta ID3 y la librería de tags buscaba el primer cuadro de
// audio solo ahí. Ahora los tags se abren sin leer las propiedades del audio (core/taglib-abrir.ts).
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { readTags, writeTags } from '@paila/core/tagio'
import { pcmHash } from '@paila/core/audiohash'

const require = createRequire(import.meta.url)
const ffmpeg: string = require('ffmpeg-static')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-relleno-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

describe('un MP3 con mucho relleno después de la etiqueta ID3', () => {
  it('se le leen y se le escriben los tags, y el sonido queda igual', async () => {
    const base = path.join(dir, 'base.mp3')
    execFileSync(ffmpeg, ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2', '-b:a', '320k', '-metadata', 'title=Lucille', '-id3v2_version', '3', base])
    const b = fs.readFileSync(base)
    expect(b.toString('latin1', 0, 3)).toBe('ID3')
    const tam = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9])
    const file = path.join(dir, 'Lucille.mp3')
    fs.writeFileSync(file, Buffer.concat([b.subarray(0, tam), Buffer.alloc(1100), b.subarray(tam)])) // como el de NAPIA: 1044 bytes de ceros
    const antes = await pcmHash(ffmpeg, file)
    expect(readTags(file).title).toBe('Lucille')
    writeTags(file, { artist: 'B.B. King' })
    expect(readTags(file)).toMatchObject({ title: 'Lucille', artist: 'B.B. King' })
    expect(await pcmHash(ffmpeg, file)).toBe(antes)
  })
})
