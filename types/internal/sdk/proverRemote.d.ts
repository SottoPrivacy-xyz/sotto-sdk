/**
 * Run the vault prover in another context and call it by messages: a dedicated Worker, an MV3 offscreen document
 * (via a MessagePort or a Worker it owns), an iframe that is cross-origin isolated, ...
 *
 *   // prover side (worker / offscreen document), loads once and stays warm:
 *   exposeHonkProver(self, vaultArtifactFiles('/circuits/noir'))
 *
 *   // wallet side:
 *   const prover = connectHonkProver(new Worker('/prover-worker.js', { type: 'module' }))
 *   await prover.warmup()
 *   new SottoVaultWallet({ ..., artifacts: { prover } })
 *
 * `endpoint` is anything with postMessage + addEventListener('message'): Worker, MessagePort, worker `self`,
 * window. chrome.runtime ports are not structured-clone transports for Uint8Array; use a MessagePort / Worker.
 */
import { type HonkArtifacts, type HonkProof, type ProofLane } from './prover.js';
import type { InputMap } from '@noir-lang/noir_js';
export interface MessageEndpoint {
    postMessage(message: unknown, transfer?: Transferable[]): void;
    addEventListener(type: 'message', listener: (ev: MessageEvent) => void): void;
}
/** 'click': the user waits for it; 'background': proved ahead (prepared transactions, tickets, upkeep) */
export type ProofPriority = 'click' | 'background';
/** anything that proves vault inputs: HonkProver or a remote one */
export interface VaultProverLike {
    prove(inputs: InputMap, lane?: ProofLane, o?: {
        priority?: ProofPriority;
    }): Promise<HonkProof>;
}
/**
 * One proof at a time, click proofs first: a proof the user waits for never queues behind background proofs that
 * were requested before it (a background proof that already RUNS is not interrupted: WASM cannot be preempted, so a
 * click waits at most for that one). Wrap the prover of a context that proves both (site wallet worker, extension).
 */
export declare function priorityProver(inner: VaultProverLike): VaultProverLike & {
    queued(): {
        click: number;
        background: number;
    };
    readonly busy: boolean;
    warmup(): Promise<void>;
};
/** serve proofs on `endpoint`, with one prover kept alive for the lifetime of this context */
export declare function exposeHonkProver(endpoint: MessageEndpoint, artifacts: HonkArtifacts): void;
/** client for a prover served by exposeHonkProver */
export declare function connectHonkProver(endpoint: MessageEndpoint): VaultProverLike & {
    warmup(): Promise<void>;
};
