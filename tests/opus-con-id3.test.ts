// E59 (15/12, 18/12): un WebM u Ogg con Opus guardado como .mp3 y con un ID3 pegado adelante («Glock _ Nena Trampa Deluxe
// Edition.mp3»). sniff() lo tomaba por MP3, así que Arreglar no proponía la extensión correcta y se le podían escribir tags de MP3.
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { checkWritable } from '@paila/core/tagio'
import { extensionFix, sniff } from '@paila/core/extensions'

const ffmpeg: string = createRequire(import.meta.url)('ffmpeg-static')
const ff = (...args: string[]) => execFileSync(ffmpeg, ['-v', 'error', '-y', ...args])
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-opusid3-'))
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))
const id3 = (title: string) => {
  const text = Buffer.concat([Buffer.from([0]), Buffer.from(title, 'latin1')])
  const body = Buffer.concat([Buffer.from('TIT2'), Buffer.from([0, 0, 0, text.length, 0, 0]), text, Buffer.alloc(64)])
  const n = body.length
  return Buffer.concat([Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, (n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]), body])
}

describe('Opus llamado .mp3 con un ID3 adelante', () => {
  it('es WebM u Ogg: Arreglar le corrige la extensión y no se le escriben tags de MP3', () => {
    for (const [fmt, real, ext] of [['webm', 'WEBM', 'webm'], ['ogg', 'OGG', 'ogg']] as const) {
      const sano = path.join(dir, `opus.${fmt}`), malo = path.join(dir, `Glock ${fmt}.mp3`)
      ff('-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'libopus', sano)
      fs.writeFileSync(malo, Buffer.concat([id3('Glock'), fs.readFileSync(sano)]))
      expect(sniff(malo)).toBe(real)
      expect(extensionFix(`Biblioteca/Cazzu/Glock ${fmt}.mp3`, real, 'Glock')).toEqual({ real, ext, base: null })
      expect(() => checkWritable(malo, malo)).toThrow()
    }
  })
})
