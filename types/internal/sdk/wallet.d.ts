/**
 * SottoWallet: the high-level API for apps (the site / terminal). One object does everything a user needs:
 *
 *   const keys = await keysFromSigner((m) => walletClient.signMessage({ account, message: m }))
 *   const w = new SottoWallet({ keys, publicClient, deployment, indexerUrl, relayerUrl, artifacts })
 *   await w.balances()                                   // private balances per token
 *   await w.deposit(walletClient, WHYPE, parseEther('1')) // public deposit (proofless, no proving)
 *   await w.send(WHYPE, '@alice' | 'sotto1…', amount)      // private transfer via the relayer
 *   await w.withdraw(WHYPE, amount, '0xFresh…')           // to any public address
 *   await w.quoteSwap(WHYPE, TOKEN, amount); await w.swap(WHYPE, TOKEN, amount)
 *
 * Notes are merged automatically when a payment needs more than the 2 inputs the circuit takes. Browser-safe
 * (no node APIs): pass `artifacts` as URLs (fetched by snarkjs) or bytes.
 */
import { type Address, type Hex, type PublicClient, type WalletClient } from 'viem';
import { SottoKeys, type ShieldedAddress } from './keys.js';
import { Note } from './note.js';
import { type CircuitArtifacts } from './transaction.js';
import { IndexerClient, RelayerClient } from './clients.js';
import { type Route } from './uniswap.js';
import { FeeGuard, type FeeCapOptions } from './relayGuard.js';
/** Fixed forever: changing it changes every user's keys (the text lives in branding.ts). */
export declare const SOTTO_SEED_MESSAGE = "Sotto private account v1\n\nSign to unlock your Sotto private balance.\nThis signature is your private key: only sign it on the official Sotto site.";
/** seed = keccak(SEED_SIG_LABEL ‖ signature), SEED_SIG_LABEL = "<PRODUCT_TAG>/seed/sig/v1" */
export declare function seedFromSignature(signature: Hex): Uint8Array;
/**
 * Derive Sotto keys from a wallet. Signs the seed message twice and refuses wallets whose signatures are not
 * deterministic (some smart / MPC wallets): with those the user could never recover the same private balance.
 */
export declare function keysFromSigner(signMessage: (message: string) => Promise<Hex>): Promise<SottoKeys>;
export interface SottoDeployment {
    chainId: number;
    hub: Address;
    registry: Address;
    swapAdapter: Address;
    WHYPE: Address;
    USDC: Address;
    v3Quoter?: Address;
    /** the relayer address the wallet pays; without it the reported one must be in the `relayers` allowlist */
    relayer?: Address;
    [k: string]: unknown;
}
export type Recipient = string | ShieldedAddress;
export type Progress = {
    stage: 'syncing';
    pool: Address;
} | {
    stage: 'merging';
    pool: Address;
    step: number;
    of: number;
} | {
    stage: 'proving';
    pool: Address;
} | {
    stage: 'relaying';
    pool: Address;
    hash?: Hex;
} | {
    stage: 'approving' | 'depositing';
    token: Address;
    hash?: Hex;
} | {
    stage: 'route';
    description: string;
    rejected?: string;
} | {
    stage: 'retrying';
    reason: string;
};
export interface PrivateBalance {
    token: Address;
    pool: Address;
    symbol: string;
    decimals: number;
    balance: bigint;
    notes: number;
}
export declare class SottoWallet {
    readonly keys: SottoKeys;
    readonly client: PublicClient;
    readonly dep: SottoDeployment;
    readonly indexer: IndexerClient;
    readonly relayer: RelayerClient;
    readonly artifacts: CircuitArtifacts;
    onProgress?: (p: Progress) => void;
    private leaves;
    private poolCache;
    constructor(o: {
        keys: SottoKeys;
        publicClient: PublicClient;
        deployment: SottoDeployment;
        indexerUrl: string;
        relayerUrl: string;
        artifacts: {
            wasm2: string | Uint8Array;
            zkey2: string | Uint8Array;
        };
        onProgress?: (p: Progress) => void;
        /** relayer addresses the wallet may pay when the deployment pins none (`deployment.relayer`) */
        relayers?: Address[];
        /** independent relayer fee cap (relayGuard.ts; LEGACY_POOL_GAS instead of VAULT_GAS) */
        feeCap?: FeeCapOptions;
    });
    /** independent relayer fee cap (relayGuard.ts) */
    readonly feeGuard: FeeGuard;
    private readonly relayers;
    /** token of a pool, from the chain (never from the relayer) */
    private tokenOfPool;
    private emit;
    /** Sotto pool of a token (zero address if none yet) */
    poolOf(token: Address): Promise<Address>;
    /** Sync the pool's leaves (incremental) and return this wallet's unspent notes, largest first. */
    notes(pool: Address): Promise<{
        notes: Note[];
        leaves: bigint[];
    }>;
    balance(token: Address): Promise<bigint>;
    /** Private balance in every pool the indexer knows (skips empty ones) */
    balances(): Promise<PrivateBalance[]>;
    /**
     * A `sotto1…` address (or payment link) or a decoded address -> the recipient with its ML-KEM key (from the link, else
     * the key directory; checked against the address). @names need SottoRegistryV2, which these v1 pools do not use.
     */
    resolve(to: Recipient): Promise<ShieldedAddress>;
    private resolveName;
    /**
     * Publish this wallet's ML-KEM-768 key to the key directory (an HTTP request to the indexer, not a transaction: no
     * public wallet is linked). Needed once before others can pay the address without a payment link.
     */
    publishPqKey(): Promise<{
        hash: string;
        added: boolean;
    }>;
    /** true if the key directory serves this wallet's ML-KEM key */
    pqKeyPublished(): Promise<boolean>;
    /**
     * Register @name for this wallet's Sotto address. Sent from `wallet`, which becomes the name's controller and is
     * publicly linked to the name: use a fresh address if that matters. 3-20 chars: a-z 0-9 _
     */
    register(wallet: WalletClient, name: string): Promise<Hex>;
    /** Relayer fee (pool token units), checked against the wallet's own cap (RELAYER_FEE_TOO_HIGH / _UNPRICEABLE) */
    fee(pool: Address, kind: 'transfer' | 'withdraw' | 'swap' | 'swap_new_pool'): Promise<bigint>;
    /**
     * Deposit `amount` of `token` (WHYPE: native HYPE is wrapped automatically). Uses the proofless `shield`, so
     * nothing is proved. The deposit is public (address + amount); a one-time note key keeps it unlinkable later.
     */
    deposit(wallet: WalletClient, token: Address, amount: bigint): Promise<Hex>;
    /** Private transfer. `amount` arrives in full; the relayer fee is paid on top from your notes. */
    send(token: Address, to: Recipient, amount: bigint): Promise<Hex>;
    /** Withdraw to a public address. The recipient gets `amount` minus the protocol fee (0.3%). */
    withdraw(token: Address, amount: bigint, recipient: Address): Promise<Hex>;
    /**
     * Merge notes down to at most `maxNotes` (background housekeeping). Dust notes (worth no more than the relayer
     * fee) are left alone and not counted: merging them would cost more than they hold. Returns the tx hashes.
     */
    consolidate(token: Address, maxNotes?: number): Promise<Hex[]>;
    /** All routes for a private swap, best first. `amountIn` is what leaves your notes (adapter fee 0.3% included). */
    quoteSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint): Promise<Route[]>;
    /**
     * Private swap: `amountIn` of tokenIn from your notes -> tokenOut, shielded straight back into a new note.
     * Tries routes best-first; if the relayer's simulation rejects one, re-proves with the next.
     */
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        routes?: Route[]; /** take the relayer fee out of amountIn (e.g. "sell all") */
        includeFee?: boolean;
    }): Promise<{
        hash: Hex;
        route: Route;
        amountIn: bigint;
        fee: bigint;
    }>;
    private requirePool;
    /** relayer fee for a swap out of `poolIn`, in tokenIn units */
    private swapFee;
    private merge;
    private mergeOnce;
    /**
     * Spend `need` (payload + relayer fee) from this pool. Picks 1-2 notes; if two are not enough, first merges
     * notes (largest first) until they are. `outputs(change)` builds the outputs given the change note list.
     */
    private spend;
    private spendOnce;
    private relayerAddr?;
    /** extData.relayer: pinned by the deployment, or the reported address if allowlisted (else RELAYER_NOT_TRUSTED) */
    private relayerAddress;
    /** submit, wait for inclusion, then wait until the indexer has seen the spend */
    private relay;
}
