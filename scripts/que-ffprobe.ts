// Dice qué ffprobe usan los guiones y el laboratorio (core/probe.ts): tiene que ser el mismo que el de la app (tests/mismo-lector.test.ts).
//   node scripts/run-ts.mjs scripts/que-ffprobe.ts
import { findFfprobe } from '@paila/core/probe'

console.log(findFfprobe() ?? 'ninguno')
