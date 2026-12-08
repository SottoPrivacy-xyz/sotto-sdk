/**
 * Sotto.connect(): key material + network → a ready client over the real internals (SDK vault wallet, wallet-core
 * adapters for perps and HyperEVM). Everything runs in this process; only finished proofs and public requests leave.
 */
import { type Address, type Hex, type WalletClient } from 'viem';
import { type VaultArtifacts } from './internal/sdk/index.js';
import { Sotto, type Backend, type SottoOptions } from './sotto.js';
import { type NetworkPreset } from './network.js';
import type { DurableKVStore } from './persist.js';
import type { Services } from './types.js';
/** an external signer: anything that signs an EIP-191 message (and optionally sends transactions for deposits) */
export interface SignerLike {
    signMessage(message: string): Promise<Hex>;
    /** its public address (for display / deposits) */
    address?: Address;
    /** a viem WalletClient (account + chain set) for deposits; without it deposit() is unavailable */
    walletClient?: WalletClient;
}
export interface ConnectOptions extends SottoOptions {
    /** BIP-39 phrase: the same keys as the Sotto extension / site wallet with this phrase (account `accountIndex`) */
    seed?: string;
    passphrase?: string;
    /** a raw EVM private key: the private keys are derived from its signature of the Sotto key message */
    privateKey?: Hex;
    /** an external signer (hardware wallet, KMS...): asked to sign the Sotto key message twice at connect */
    signer?: SignerLike;
    /** account of the seed (default 0) */
    accountIndex?: number;
    /** 'mainnet' (default) or a full custom preset (local test stacks) */
    network?: 'mainnet' | NetworkPreset;
    /** your own Elysium RPC (recommended for bots: the public one rate-limits) */
    rpcUrl?: string;
    /** override service URLs (default https://{indexer,relayer,bridge,hl}.sottoprivacy.xyz) */
    services?: Partial<Services>;
    /**
     * device storage for the synced state, ticket stock, prepared quick trades, orders, perps jobs, payouts, invoices and
     * received payments. Every value is encrypted with a key derived from your viewing key. Default: memory (lost on exit:
     * tickets and orders too). In Node use `fileStore(path)` from '@sottoprivacy/sdk/node'. A store of your own must have a
     * write on disk when `set` resolves, or offer `flush()`.
     */
    store?: DurableKVStore;
    /** prover files / a ready prover (default: the artifacts shipped with the package) */
    prover?: VaultArtifacts;
    /**
     * route-quote reads through the Sotto quote proxy (default) so your IP is not next to the pair and size of a coming
     * swap at the public RPC; 'rpc' reads your rpcUrl directly
     */
    quotesVia?: 'sotto' | 'rpc';
    /** custom fetch for every Sotto service request (proxy / Tor / OHTTP) */
    fetch?: typeof fetch;
    /** @internal tests: build over this backend instead */
    backend?: Backend;
}
/** the prover of one client. Once the client is closed, work that is still under way cannot start the shared one again */
export declare function ownProver(a: VaultArtifacts, closed: () => boolean): VaultArtifacts;
/** build the real backend */
export declare function createBackend(o: ConnectOptions): Promise<Backend>;
/**
 * Connect: derive the keys locally, build the client. Nothing is sent anywhere until you call an action (or
 * `ready()`, which syncs the public vault events).
 *
 *   const sotto = await connect({ seed: process.env.SOTTO_SEED, store: fileStore('./sotto-state.json') })
 */
export declare function connect(o: ConnectOptions): Promise<Sotto>;
