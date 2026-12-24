// Stems sueltos de otro programa entre la música (core/stems-sueltos.ts, E50): Ordenar los propone para «Stems (PAILA)», con el
// mismo nombre y en la misma carpeta de música; no los que ya están ahí, los de producción o proyectos, ni si el lugar está ocupado.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { openDb, type Db } from '@paila/core/db'
import { STEM_SUELTO, cancionDe, stemsSueltos } from '@paila/core/stems-sueltos'

let dir: string
let db: Db
let n = 1
const tema = (rel: string, kind = 'musica', root = 1, artist: string | null = null, title: string | null = null) => db.prepare("INSERT INTO files (id, root_id, rel_path, size, mtime, kind, ext, artist, title) VALUES (?, ?, ?, 10, 1, ?, 'mp3', ?, ?)").run(n++, root, rel, kind, artist, title)
beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'paila-stems-'))
  db = openDb(path.join(dir, 'paila.db'))
  db.prepare("INSERT INTO volumes (id, serial, label, last_mount) VALUES (1, 'X', '', 'C:/')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (1, 1, 'M', '')").run()
  db.prepare("INSERT INTO roots (id, volume_id, rel_path, added_at) VALUES (2, 1, 'Otra', '')").run()
  tema('VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_.mp3')
  tema('Rock/no_vocals_150bpm_GMinor_DEM4_algo.mp3')
  tema('Stems (PAILA)/DRUMS_120BPM_Am_DEM4_ya_esta.mp3')
  tema('Samples/BASS_100BPM_C_DEM4_de_un_pack.wav', 'produccion')
  tema('Charly García - Yo ya sé.mp3', 'musica', 1, 'Charly García', 'Yo ya sé')
  tema('Charly/Yo.mp3', 'musica', 1, 'Charly García', 'Yo')
  tema('VOCALS_90BPM_D_DEM4_repetido.mp3')
  tema('Stems (PAILA)/VOCALS_90BPM_D_DEM4_repetido.mp3')
  tema('ACAPELLA_95BPM_Em_DEM4_otra_carpeta.mp3', 'musica', 2)
  tema('VOCALS_80BPM_E_DEM4_ocupado.mp3') // ya hay uno igual en su lugar: no se propone
  tema('Stems (PAILA)/ocupado/VOCALS_80BPM_E_DEM4_ocupado.mp3')
})
afterAll(() => { db.close(); fs.rmSync(dir, { recursive: true, force: true }) })

describe('stems sueltos', () => {
  it('reconoce el nombre de un stem de otro programa, no un tema', () => {
    expect(STEM_SUELTO.test('VOCALS_130BPM_CMajor_DEM4_x.mp3')).toBe(true)
    expect(STEM_SUELTO.test('Vocals - Live.mp3')).toBe(false)
    expect(STEM_SUELTO.test('Bass_Culture_Remix.mp3')).toBe(false)
  })
  it('sin la marca del separador es un archivo propio: no se propone', () => {
    for (const n of ['Bass_120bpm_loop.mp3', 'Piano_90bpm_balada para mama.mp3', 'Bass_120bpm_demo_loop.mp3', 'Drums_120bpm_Am_jam.wav']) expect(STEM_SUELTO.test(n), n).toBe(false)
  })
  it('nunca la carpeta de otra canción porque el nombre empiece igual; si hay dos que se escriben igual, no se sabe', () => {
    const bib = [{ artist: 'Soda Stereo', title: 'Persiana' }, { artist: 'Virus', title: 'Sé' }, { artist: 'Virus', title: 'Sí' }, { artist: 'Кино', title: 'Группа' }]
    expect(cancionDe('VOCALS_110BPM_Am_DEM4_soda_stereo___persiana_americana.mp3', bib)).toBe('soda stereo - persiana americana')
    expect(cancionDe('VOCALS_110BPM_Am_DEM4_soda_stereo___persiana__remix_.mp3', bib)).not.toBe('Soda Stereo - Persiana')
    expect(cancionDe('VOCALS_110BPM_Am_DEM4_soda_stereo___persiana__official_video_.mp3', bib)).toBe('Soda Stereo - Persiana')
    expect(cancionDe('VOCALS_110BPM_Am_DEM4_virus___s_.mp3', bib)).toBeNull()
    expect(cancionDe('VOCALS_110BPM_Am_DEM4______________.mp3', bib)).toBeNull()
  })
  it('la canción: la de tu biblioteca que empieza igual (la más larga), o lo que dice el nombre, legible', () => {
    const bib = [{ artist: 'Charly García', title: 'Yo ya sé' }, { artist: 'Charly García', title: 'Yo' }]
    expect(cancionDe('VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_.mp3', bib)).toBe('Charly García - Yo ya sé')
    expect(cancionDe('VOCALS_150BPM_GMinor_DEM4_ale_ceberio___guitarras_blancas_22___only_dj____cristem_dj_remix.mp3', bib))
      .toBe('ale ceberio - guitarras blancas 22 - only dj - cristem dj remix')
  })
  it('los propone para «Stems (PAILA)/<canción>» en su carpeta de música, sin pisar nada', () => {
    expect(stemsSueltos(db).map((m) => [m.rootId, m.from, m.to])).toEqual([
      [2, 'ACAPELLA_95BPM_Em_DEM4_otra_carpeta.mp3', 'Stems (PAILA)/otra carpeta/ACAPELLA_95BPM_Em_DEM4_otra_carpeta.mp3'],
      [1, 'Rock/no_vocals_150bpm_GMinor_DEM4_algo.mp3', 'Stems (PAILA)/algo/no_vocals_150bpm_GMinor_DEM4_algo.mp3'],
      [1, 'VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_.mp3', 'Stems (PAILA)/Charly García - Yo ya sé/VOCALS_130BPM_CMajor_DEM4_charly_garc_a___yo_ya_s___official_visualizer_.mp3'],
      [1, 'VOCALS_90BPM_D_DEM4_repetido.mp3', 'Stems (PAILA)/repetido/VOCALS_90BPM_D_DEM4_repetido.mp3'],
    ])
  })
})
