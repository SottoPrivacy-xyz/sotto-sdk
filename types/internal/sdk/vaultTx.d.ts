/**
 * Multi-asset vault transactions (SottoVault + packages/circuits/noir/vault, UltraHonk).
 *
 * One JoinSplit = 2 main inputs + 1 gas input -> 2 main outputs + 1 gas change output.
 *  - main notes all share one PRIVATE asset; it is bound to the public `token` only when value enters or leaves
 *    (extAmount != 0) or the relayer fee is taken from the main notes (`fee`)
 *  - the gas note pays the relayer (`gasFee` in `gasToken`, usually WHYPE), so a private transfer of any token
 *    reveals nothing about that token
 */
import { type Address } from 'viem';
import type { MerkleTree } from 'fixed-merkle-tree';
import { Note } from './note.js';
import type { SottoKeys } from './keys.js';
import { type HonkArtifacts, type ProofLane } from './prover.js';
import type { ProofPriority, VaultProverLike } from './proverRemote.js';
export interface VaultExtData {
    recipient: Address;
    extAmount: bigint;
    token: Address;
    relayer: Address;
    fee: bigint;
    gasToken: Address;
    gasFee: bigint;
    encryptedOutput1: `0x${string}`;
    encryptedOutput2: `0x${string}`;
    encryptedGasOutput: `0x${string}`;
    adapterData: `0x${string}`;
}
export interface VaultProofArgs {
    /** UltraHonk proof bytes (SottoVault.Proof.proof) */
    proof: `0x${string}`;
    root: `0x${string}`;
    inputNullifiers: [`0x${string}`, `0x${string}`, `0x${string}`];
    outputCommitments: [`0x${string}`, `0x${string}`, `0x${string}`];
    publicAmount: bigint;
    extDataHash: `0x${string}`;
}
export declare const VAULT_EXT_DATA_ABI: readonly [{
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "recipient";
        readonly type: "address";
    }, {
        readonly name: "extAmount";
        readonly type: "int256";
    }, {
        readonly name: "token";
        readonly type: "address";
    }, {
        readonly name: "relayer";
        readonly type: "address";
    }, {
        readonly name: "fee";
        readonly type: "uint256";
    }, {
        readonly name: "gasToken";
        readonly type: "address";
    }, {
        readonly name: "gasFee";
        readonly type: "uint256";
    }, {
        readonly name: "encryptedOutput1";
        readonly type: "bytes";
    }, {
        readonly name: "encryptedOutput2";
        readonly type: "bytes";
    }, {
        readonly name: "encryptedGasOutput";
        readonly type: "bytes";
    }, {
        readonly name: "adapterData";
        readonly type: "bytes";
    }];
}];
/** Same as SottoVault.hashExtData: keccak256(abi.encode(extData)) % FIELD_SIZE */
export declare function hashVaultExtData(e: VaultExtData): bigint;
/**
 * compiled circuit + verification key (+ the SRS), see HonkArtifacts; or a ready prover: a HonkProver, or a
 * remote one in a Worker / MV3 offscreen document (connectHonkProver).
 */
export type VaultArtifacts = HonkArtifacts | {
    prover: VaultProverLike;
};
/** Circuit inputs with the circom signal names (camelCase); `noirInputs` maps them to the Noir ABI. */
export interface VaultCircuitInputs {
    root: string;
    publicAmount: string;
    publicAsset: string;
    gasFee: string;
    gasAsset: string;
    extDataHash: string;
    inputNullifier: string[];
    inAmount: string[];
    inPrivateKey: string[];
    inBlinding: string[];
    inPathIndices: string[];
    inPathElements: string[][];
    outputCommitment: string[];
    outAmount: string[];
    outPubkey: string[];
    outBlinding: string[];
    asset: string;
}
/** Noir ABI of packages/circuits/noir/vault (public inputs first, in verifier order) */
export declare function noirInputs(i: VaultCircuitInputs): {
    root: string;
    public_amount: string;
    public_asset: string;
    gas_fee: string;
    gas_asset: string;
    ext_data_hash: string;
    input_nullifier: string[];
    output_commitment: string[];
    in_amount: string[];
    in_private_key: string[];
    in_blinding: string[];
    in_path_indices: string[];
    in_path_elements: string[][];
    out_amount: string[];
    out_pubkey: string[];
    out_blinding: string[];
    asset: string;
};
/**
 * The vault prover files under one base URL or directory (packages/circuits/artifacts/noir):
 * `vault.json` (circuit, 42 KB), `vault.vk` (2 KB), `crs.g1` + `crs.g2` (SRS slice, 512 KB).
 */
export declare const vaultArtifactFiles: (base: string, threads?: number) => HonkArtifacts;
export declare function vaultProver(a: VaultArtifacts): Promise<VaultProverLike>;
export declare const ZERO_ADDRESS: Address;
export declare const assetOf: (token: Address) => bigint;
export declare const tokenOf: (asset: bigint) => `0x${string}`;
export interface VaultTxOptions {
    tree: MerkleTree;
    token: Address;
    inputs?: Note[];
    outputs?: Note[];
    fee?: bigint;
    gasInput?: Note;
    gasFee?: bigint;
    owner?: SottoKeys;
    recipient?: Address;
    relayer?: Address;
    adapterData?: `0x${string}`;
    /**
     * 'fast' (default): proof for SottoVault.transact. 'economy': proof for the relayer's aggregator
     * (SottoVault.transactBatch, docs/PROVING.md "Cost"); same circuit and public inputs, Poseidon2 transcript.
     */
    lane?: ProofLane;
    /**
     * 'click' (default): the user waits for this proof. 'background': proved ahead (prepared transactions, tickets,
     * upkeep); a priority prover (priorityProver, proverRemote.ts) runs click proofs first.
     */
    priority?: ProofPriority;
}
/**
 * Build and prove a vault JoinSplit. extAmount = fee + sum(outputs) - sum(inputs) (main asset):
 *   > 0 deposit, < 0 withdrawal (to `recipient` or an adapter), 0 private transfer.
 * Gas: pass `gasInput` (a note of `gasToken`) and `gasFee`; the change goes back to `owner`.
 */
export declare function buildVaultTransaction(opts: VaultTxOptions & {
    artifacts: VaultArtifacts;
}): Promise<{
    args: VaultProofArgs;
    extData: VaultExtData;
    timings: {
        witness: number;
        prove: number;
    };
}>;
/** Everything except the proof: extData, public values and the circuit inputs. */
export declare function prepareVaultTransaction(opts: VaultTxOptions): {
    extData: VaultExtData;
    args: Omit<VaultProofArgs, 'proof'>;
    inputs: VaultCircuitInputs;
};
