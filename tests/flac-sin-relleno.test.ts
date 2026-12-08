// FLAC sin relleno ("padding"): la librería de tags fallaba al guardar tags 1 a 3 bytes más cortos que los de antes
// ("Argument out of range size must be a safe, positive JS integer"; uso real del 05/12, «Por lo Que Yo Te Quiero.flac»).
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readTags, writeTags } from '@paila/core/tagio'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ffmpeg: string = require('ffmpeg-static')

let dir: string
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-flac-')) })
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }))

/** Saca los bloques de relleno de un FLAC y marca como último al bloque que queda al final. */
function sinRelleno(file: string) {
  const b = fs.readFileSync(file)
  const blocks: Buffer[] = []
  let p = 4, last = false
  while (!last) {
    last = (b[p] & 0x80) !== 0
    const len = b.readUIntBE(p + 1, 3)
    if ((b[p] & 0x7f) !== 1) blocks.push(Buffer.from(b.subarray(p, p + 4 + len)))
    p += 4 + len
  }
  blocks.forEach((x, i) => { x[0] = (x[0] & 0x7f) | (i === blocks.length - 1 ? 0x80 : 0) })
  fs.writeFileSync(file, Buffer.concat([b.subarray(0, 4), ...blocks, b.subarray(p)]))
}

describe('FLAC sin relleno', () => {
  for (const corto of [1, 2, 3]) {
    it(`guarda un título ${corto} letra${corto > 1 ? 's' : ''} más corto y el audio sigue igual`, () => {
      const f = path.join(dir, `t${corto}.flac`)
      execFileSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'flac', '-metadata', 'title=Por lo Que Yo Te Quiero', '-y', f])
      sinRelleno(f)
      const antes = execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-f', 'md5', '-']).toString()
      const nuevo = 'Por lo Que Yo Te Quiero'.slice(0, -corto)
      writeTags(f, { title: nuevo })
      expect(readTags(f, { exact: true }).title).toBe(nuevo)
      expect(execFileSync(ffmpeg, ['-v', 'error', '-i', f, '-f', 'md5', '-']).toString()).toBe(antes)
    })
  }
})
