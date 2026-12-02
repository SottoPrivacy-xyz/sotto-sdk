export declare const poseidon: (items: bigint[]) => bigint;
export declare const poseidonHash2: (a: bigint | string | number, b: bigint | string | number) => string;
/**
 * Poseidon2 (BN254, t=4, Barretenberg/Noir compatible sponge): the vault's tree, commitment and nullifier hash.
 * Same as Noir `Poseidon2::hash(xs, xs.length)` and poseidon2-evm `hash_2`/`hash_3` on-chain.
 */
export declare const poseidonV2: (items: bigint[]) => bigint;
export declare const poseidonV2Hash2: (a: bigint | string | number, b: bigint | string | number) => string;
export declare const randomField: (nbytes?: number) => bigint;
export declare function bytesToBigInt(b: Uint8Array): bigint;
export declare function bigIntToBytes(v: bigint, length: number): Uint8Array;
export declare const toHex: (v: bigint | number | string, length?: number) => `0x${string}`;
export declare const bytesToHex: (b: Uint8Array) => `0x${string}`;
export declare function hexToBytes(h: string): Uint8Array;
export declare const mod: (v: bigint) => bigint;
export declare function shuffle<T>(arr: T[]): T[];
