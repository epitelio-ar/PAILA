// Licencias de terceros: la parte de Separar voz (lo que se baja aparte, packages/core/stems/modelo.ts) para
// AVISOS-DE-TERCEROS.txt, que arma scripts/licencias.ts. Aparte para que ese archivo no crezca.
import { TODOS as SEPARAR } from '@paila/core/stems/modelo'

/**
 * Lo que Separar voz baja aparte (packages/core/stems/modelo.ts): no viaja con PAILA, pero se nombra con su autor y su licencia
 * (la del BS-RoFormer, GPL-3.0, lo pide). Sale de la misma lista que usa la descarga, así no se desfasa.
 */
export function separarNotice(REPO: string): string {
  const modelos = SEPARAR.filter((f) => !f.paquete), motor = SEPARAR.filter((f) => f.paquete)
  const uno = (f: typeof SEPARAR[number]) => `- ${f.nombre} (${f.file}, ${f.bytes < 1e6 ? `${Math.round(f.bytes / 1e3)} KB` : `${Math.round(f.bytes / 1e6)} MB`}): ${f.autor}. Licencia ${f.licencia}.\n  Original: ${f.origen}\n  Se baja de: ${f.url}\n  Huella SHA-256: ${f.sha256}`
  return `4d. SEPARAR VOZ: LO QUE SE BAJA APARTE
--------------------------------------
No viene con PAILA: se baja solo si usás Separar voz, de una versión fija, y PAILA revisa su huella antes de usarlo.

${modelos.map(uno).join('\n')}
${motor.map(uno).join('\n')}

SCNet: Copyright (c) starrytong (https://github.com/starrytong/SCNet), licencia MIT (el texto, más arriba, es el mismo
con este autor); su autor confirmó que los pesos y sus versiones convertidas (ONNX incluido) se reparten con esa licencia
(https://github.com/starrytong/SCNet/issues/35). La conversión a ONNX int8 es de audiojs (https://huggingface.co/audiojs/scnet, MIT).

BS-RoFormer (ft1) de anvuew: los pesos (bs_roformer_ft1_anvuew_sdr_12.55.ckpt, https://huggingface.co/anvuew/BS-RoFormer)
son GPL-3.0 (el texto completo está en la sección 6). PAILA reparte su conversión a ONNX (fp16, hecha con export-roformer.py de
audiojs, MIT) sin otros cambios; su código fuente es el de los pesos originales, en esa página, y cómo se convirtió va junto al
archivo, en ${REPO}/releases/tag/modelos-separar-1.

onnxruntime-node y onnxruntime-common (el motor que corre los modelos en el procesador): Microsoft, MIT (el texto, en la sección 4).

Hasta diciembre de 2026, Separar voz usaba MDX-Net Inst_HQ_3 (Ultimate Vocal Remover, MIT) y HT-Demucs (Meta). PAILA ya no
los baja ni los usa: los pesos de HT-Demucs son solo para investigación según su autor.`
}

