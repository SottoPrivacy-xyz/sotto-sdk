import type { MerkleTree } from 'fixed-merkle-tree';
import { Note } from './note.js';
import { SolidityProof } from './prover.js';
export interface ExtData {
    recipient: `0x${string}`;
    extAmount: bigint;
    relayer: `0x${string}`;
    fee: bigint;
    encryptedOutput1: `0x${string}`;
    encryptedOutput2: `0x${string}`;
    adapterData: `0x${string}`;
}
export interface ProofArgs extends SolidityProof {
    root: `0x${string}`;
    inputNullifiers: `0x${string}`[];
    outputCommitments: [`0x${string}`, `0x${string}`];
    publicAmount: bigint;
    extDataHash: `0x${string}`;
}
export declare const EXT_DATA_ABI: readonly [{
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "recipient";
        readonly type: "address";
    }, {
        readonly name: "extAmount";
        readonly type: "int256";
    }, {
        readonly name: "relayer";
        readonly type: "address";
    }, {
        readonly name: "fee";
        readonly type: "uint256";
    }, {
        readonly name: "encryptedOutput1";
        readonly type: "bytes";
    }, {
        readonly name: "encryptedOutput2";
        readonly type: "bytes";
    }, {
        readonly name: "adapterData";
        readonly type: "bytes";
    }];
}];
/** Same as SottoPool.hashExtData: keccak256(abi.encode(extData)) % FIELD_SIZE */
export declare function hashExtData(e: ExtData): bigint;
export interface CircuitArtifacts {
    wasm2: string | Uint8Array;
    zkey2: string | Uint8Array;
    wasm16: string | Uint8Array;
    zkey16: string | Uint8Array;
}
/**
 * Build and prove a JoinSplit. extAmount = fee + sum(outputs) - sum(inputs):
 *  > 0 deposit, < 0 withdrawal (to recipient or an adapter), 0 private transfer.
 */
export declare function buildTransaction(opts: {
    tree: MerkleTree;
    inputs?: Note[];
    outputs?: Note[];
    fee?: bigint;
    recipient?: `0x${string}`;
    relayer?: `0x${string}`;
    adapterData?: `0x${string}`;
    artifacts: CircuitArtifacts;
}): Promise<{
    args: ProofArgs;
    extData: ExtData;
}>;
