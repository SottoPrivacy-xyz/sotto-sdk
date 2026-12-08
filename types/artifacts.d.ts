/**
 * Where the prover files (vault.json 44 KB, vault.vk 2 KB, crs.g1 1 MB, crs.g2) are: a directory path in Node, a
 * URL in browsers (served next to the bundle; most bundlers copy `new URL(..., import.meta.url)` assets).
 */
export declare function defaultArtifactsBase(): string;
/** prover files under your own base URL / directory (pass as `prover` to connect) */
export declare const artifactFiles: (base: string, threads?: number) => import("./internal/sdk/index.js").HonkArtifacts;
