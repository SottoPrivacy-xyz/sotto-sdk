import type { CompiledCircuit, InputMap } from '@noir-lang/noir_js';
export interface SolidityProof {
    a: [bigint, bigint];
    b: [[bigint, bigint], [bigint, bigint]];
    c: [bigint, bigint];
}
/** Groth16 proof in the browser or node (WASM witness + zkey). */
export declare function prove(input: Record<string, unknown>, wasm: string | Uint8Array, zkey: string | Uint8Array): Promise<{
    proof: SolidityProof;
    publicSignals: string[];
}>;
/** A file: URL (browser/extension), file path (node), raw bytes, or (circuit only) the parsed JSON */
export type Source = string | Uint8Array;
export interface HonkArtifacts {
    /** compiled Noir program (`vault.json` from packages/circuits/artifacts/noir) */
    circuit: Source | CompiledCircuit;
    /** verification key (`vault.vk`), computed at build time so the prover does not recompute it */
    vk: Source;
    /** verification key of the Economy-lane flavour (`vault.rvk`: Poseidon2 transcript, for recursive aggregation) */
    vkRecursive?: Source;
    /**
     * SRS (Aztec Ignition, BN254) for this circuit size: `crs.g1` = uncompressed G1 points (64 B each), `crs.g2` = the
     * G2 point. Ship them with the app (artifacts/noir) so proving needs no third-party download. If omitted,
     * bb.js downloads them from the Aztec CDN (and caches them in IndexedDB or ~/.bb-crs).
     */
    crs?: {
        g1: Source;
        g2: Source;
    };
    /** WASM threads. Default: all cores (max 16) where SharedArrayBuffer is available, else 1 */
    threads?: number;
}
export interface HonkProof {
    /** UltraHonk proof (ZK, keccak transcript), the `bytes proof` argument of the Solidity verifier */
    proof: Uint8Array;
    /** public inputs as 0x-prefixed 32-byte hex, in circuit order */
    publicInputs: string[];
    /** milliseconds: witness generation and proving */
    timings: {
        witness: number;
        prove: number;
    };
}
/** 'fast': a proof the vault verifies directly (transact). 'economy': a proof for the relayer's aggregator (transactBatch). */
export type ProofLane = 'fast' | 'economy';
export declare class HonkProver {
    private readonly api;
    private readonly noir;
    private readonly bytecode;
    private readonly vk;
    private vkRecursive;
    readonly threads: number;
    /** milliseconds spent in create() (loading wasm, circuit, vk, SRS) */
    readonly startupMs: number;
    private constructor();
    static create(a: HonkArtifacts): Promise<HonkProver>;
    private laneKey;
    /** witness + UltraHonk proof for `inputs` (Noir ABI names). lane 'economy' = proof for the batch aggregator. */
    prove(inputs: InputMap, lane?: ProofLane): Promise<HonkProof>;
    /** Economy-lane verification key as field elements + its hash (what the aggregation circuit hard-codes) */
    recursiveKey(): Promise<{
        bytes: Uint8Array;
        fields: string[];
        hash: string;
    }>;
    /** off-chain verification with the same verification key (tests, sanity checks) */
    verify(p: {
        proof: Uint8Array;
        publicInputs: string[];
    }, lane?: ProofLane): Promise<boolean>;
    destroy(): Promise<void>;
}
/** shared, lazily created prover for these artifacts (same object or same circuit URL -> same prover) */
export declare function getHonkProver(a: HonkArtifacts): Promise<HonkProver>;
/** drop and destroy every shared prover (frees the WASM memory) */
export declare function releaseHonkProvers(): Promise<void>;
