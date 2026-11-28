/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare module '@wasm-zoo/ghostscript' {
  type InputFile = { name: string; data: Uint8Array };
  type OutputFile = { name: string; data: Uint8Array };

  type GhostscriptRuntime = {
    exec(
      args: string[],
      options: { files: InputFile[]; dirs: string[]; outputs: string[] },
    ): Promise<{ exitCode: number; stderr: string; files: OutputFile[] }>;
    dispose(): void;
  };

  export function isSupported(): boolean;
  export function load(): Promise<GhostscriptRuntime>;
}
