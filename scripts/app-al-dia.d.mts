// Tipos de app-al-dia.mjs.
export type Programa = 'paila' | 'napia'
export interface AppVieja { programa: Programa; armada: number | null; cambios: { ruta: string; cuando: number; carpeta: boolean }[] }
export declare const SEGUIR: string
export declare function appVieja(raiz: string, programas?: Programa[]): AppVieja | null
export declare function avisoAppVieja(v: AppVieja, comando: string): string
export declare function exigirAppAlDia(comando: string, programas?: Programa[], o?: { desde?: string; argv?: string[]; salir?: (n: number) => void; decir?: (t: string) => void }): void
