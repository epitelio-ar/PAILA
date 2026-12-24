// Tipos de matar.mjs.
import type { ChildProcess } from 'node:child_process'

export declare function matarHijos(pid: number | undefined, desde: number): void
export declare function matarArbol(hijo: ChildProcess, desde: number): void
