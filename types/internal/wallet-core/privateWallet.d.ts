/**
 * PRIVATE WALLET INTEGRATION POINT (shield / send privately / unshield / balances).
 *
 * The SDK wallet keeps its synced state (leaves, nullifiers, its notes, the vault tree) encrypted in `env.store` and
 * syncs only the delta after a restart (`start()`; SDK syncCache.ts). The popup and the background only see the
 * `PrivateWallet` interface below.
 */
import { SottoVaultWallet, type VaultArtifacts, type VaultProgress, type SottoKeys, type KVStore, type PrivacyWarning, type PreparedKind, type PreparedState, type RelayOptions, type SendOptions } from '../sdk/index.js';
import { type Address, type Hex, type LocalAccount } from 'viem';
import type { NetworkConfig } from './networkTypes.js';
import { type ExactSwapOptions, type SpendFingerprints, type SwapLimit } from '../sdk/index.js';
import { type ActOptions, type ActionMark, type ActionTiming, type TradePath } from './speed.js';
export interface PrivateBalance {
    token: Address;
    symbol: string;
    decimals: number;
    balance: bigint;
    notes: number;
}
export type PrivateProgress = VaultProgress;
export interface PrivateWallet {
    /** shielded receiving address (display only) */
    readonly address: string;
    /**
     * bring the wallet up (unlock / browser or extension start): prover loading, device cache, delta sync. Resolves when
     * the notes are known; idempotent. Background preparations may start from the cached state before that.
     */
    start(o?: {
        warmup?: boolean;
    }): Promise<void>;
    /** the wallet's state is known (cache restored or synced) */
    readonly stateKnown: boolean;
    /**
     * the ML-KEM key in the indexer's key directory (start() publishes it once, through the private transport): without
     * it nobody can pay the address except by a payment link. 'published' | 'unknown' | 'not published: <reason>'
     */
    readonly pqKeyStatus: string;
    /** publish the ML-KEM key now if the directory does not serve it yet (retry after an error) */
    ensurePqKeyPublished(): Promise<boolean>;
    balances(): Promise<PrivateBalance[]>;
    /** public -> private. The deposit is public on-chain: address, token and amount are visible */
    shield(from: LocalAccount, token: Address, amount: bigint): Promise<Hex>;
    /** private -> private (token hidden when a WHYPE gas note pays the relayer) */
    send(token: Address, to: string, amount: bigint): Promise<Hex>;
    /**
     * private -> public address (the withdrawal is public: token, amount, recipient). `gasDrop`: the relayer also
     * sends the recipient a little native HYPE for gas, paid inside its fee (for a fresh, empty address)
     */
    unshield(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean): Promise<Hex>;
    fee(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
    /** the gas drop for a withdrawal of `token`: HYPE wei it delivers, and the relayer fee with / without it (token units) */
    gasDropQuote(token: Address): Promise<{
        drop: bigint;
        withDrop: bigint;
        without: bigint;
    }>;
    /**
     * private -> a registered hub adapter with proof-bound instructions (perps funding: the perps ElysiumBridge funds a
     * one-time Out forwarder in the same transaction, see SDK perpsFunding.ts). Relayed as kind `swap`.
     */
    spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex, o?: {
        allowVisibleFee?: boolean;
        repeatOf?: string;
        since?: number;
    }): Promise<Hex>;
    /** how a `kind` spend of `token` would pay the relayer now: a private WHYPE gas note (hidden) or the token (visible) */
    feePreview(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<{
        via: 'gas-note' | 'token';
        fee: bigint;
        feeToken: Address;
    }>;
    /**
     * expected output of a private trade (after the 0.3% swap fee), best route first; 0 = no route. `amountIn` is what
     * the trade will really spend: the public amount, rounded under the privacy policy (privacy audit #3). With
     * `slippageBps`, the numbers of a swap to show: what leaves the balance at most (`spent`), the least that comes back
     * (`minOut`), and the `limit` that swap() / submitPrepared() keep to
     */
    quote(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        shared?: boolean;
        slippageBps?: number;
    }): Promise<SwapQuote>;
    /**
     * what a public exit (withdrawal / swap input) of `amount` really uses (rounded under the privacy policy) and its
     * privacy warnings (exact public amount, rounding leftover only; a withdrawal also the deposit checks, with
     * `recipient` the withdraw-to-depositor one); show it before the user confirms
     */
    exitPreview(token: Address, amount: bigint, kind: 'withdraw' | 'swap', recipient?: Address): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: PrivacyWarning[];
    }>;
    /**
     * private buy with WHYPE: a pre-proved ticket when one of that size is ready (~1 s), else a proof at click. The
     * result carries the action's timeline (speed.ts ActionTiming); `o.onMark` gets each mark as it happens.
     */
    buyFast(token: Address, amountWhype: bigint, o?: ActOptions): Promise<FastResult>;
    /** private sell of a share of the position back to WHYPE (sell ticket when ready, else the prepared quick sell) */
    sellFast(token: Address, fractionBps: number, o?: ActOptions & {
        slippageBps?: number;
        noPreempt?: boolean;
    }): Promise<FastResult>;
    /** ready tickets (for the UI) */
    /** `coolingUntil` (unix ms): the ticket's last order failed; it rests until then (relayer NOTES_COOLDOWN) */
    tickets(): Promise<{
        kind: 'buy' | 'sell';
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
        coolingUntil?: number;
    }[]>;
    /** background: keep the ticket stock (one proof per call) */
    provisionTickets(): Promise<string[]>;
    /** any token -> any token, from the private balance back into it (WHYPE buys of a standard size use tickets) */
    /**
     * `minOutPer`: a floor of the output (amountIn * out / per), e.g. an order's limit; the proof never accepts less.
     * With a floor, WHYPE buys skip the ticket / prepared paths (their minimum comes from their own quote).
     * `limit`: the numbers a quote of `amountIn` showed; every path keeps to them
     */
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        limit?: SwapLimit;
        minOutPer?: {
            out: bigint;
            per: bigint;
        };
        noPreempt?: boolean;
    } & ActOptions): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path?: TradePath;
    } & ActionTiming>;
    /** a new fresh one-time address of this wallet and its index (the index recovers its key from the seed) */
    freshAddress(): Promise<{
        address: Address;
        index: number;
    }>;
    /** keep the ticket click path free of network reads while a trade screen is open */
    warmTickets(): Promise<void>;
    /** whether this deployment supports tickets */
    readonly ticketsAvailable: boolean;
    /** relayer keep-alive + ticket store + tree counters; every ~2 s while a trade / send screen is open */
    warm(): Promise<void>;
    /** keep fresh quotes (and pre-built calldata) for every quick-buy size and ready sell ticket of `token` */
    watchToken(token: Address): void;
    unwatchToken(token: Address): void;
    /**
     * quick trades (SDK QuickTrades): keep one swap proved ahead for the quick buy of `buy` WHYPE and / or the quick sell
     * of `sellBps` of `token` while it is on screen (renew with quickRenew; stop when hidden / closed)
     */
    quickSet(token: Address, sel: QuickSelectionWire): QuickStatusWire;
    quickRenew(token?: Address): number;
    quickStop(token?: Address): void;
    quickStatus(token: Address): QuickStatusWire;
    /** send() / unshield() with the action's timeline */
    sendTimed(token: Address, to: string, amount: bigint, o?: ActOptions): Promise<{
        hash: Hex;
    } & ActionTiming>;
    /** `noPreempt`: a background spend (an order fill) never takes a gas note back from the user's prepared trades */
    unshieldTimed(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean, o?: ActOptions & {
        noPreempt?: boolean;
    }): Promise<{
        hash: Hex;
    } & ActionTiming>;
    /**
     * prove now, relay at the click (SDK Prepared): the proof never leaves the wallet; callers hold the id only. One per
     * form: cancel the previous one when the form changes.
     */
    prepareSend(token: Address, to: string, amount: bigint): PreparedInfo;
    prepareUnshield(token: Address, amount: bigint, to: Address, gasDrop?: boolean): PreparedInfo;
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
    }): PreparedInfo;
    /** the prepared transaction's current state (undefined: unknown id) */
    preparedInfo(id: string): PreparedInfo | undefined;
    /** resolves with the info once the proof is ready; rejects when preparing failed or it was cancelled */
    preparedReady(id: string): Promise<PreparedInfo>;
    /** its numbers as soon as its quote is there (the proof may still run); one made again meanwhile keeps its minimum */
    preparedQuoted(id: string): Promise<PreparedInfo | undefined>;
    /** relay a prepared transaction (re-proved transparently when it became invalid: `reproved`); swaps keep to `limit` */
    submitPrepared(id: string, o?: ActOptions & {
        kinds?: PreparedKind[];
        limit?: SwapLimit;
    }): Promise<PreparedResult>;
    cancelPrepared(id: string): boolean;
    /** every action mark (any action), e.g. for a speed log; returns the unsubscribe function */
    onMark(fn: (m: ActionMark) => void): () => void;
}
export interface SwapQuote {
    amountOut: bigint;
    route: string;
    amountIn: bigint;
    spent?: bigint;
    minOut?: bigint;
    limit?: SwapLimit;
}
/** a fast trade's result: how it ran (`path`) and why it retried (`retryReason`, in the timing) */
export type FastResult = {
    hash: Hex;
    viaTicket: boolean;
    path: TradePath;
    reproved?: boolean;
} & ActionTiming;
/** the quick selection of a token (amounts in base units) */
export interface QuickSelectionWire {
    buy?: bigint | null;
    sellBps?: number | null;
    slippageBps?: number;
}
/** a quick side as callers see it: ready / preparing / waiting, and the prepared swap's quote */
export interface QuickSideWire {
    state: 'ready' | 'preparing' | 'waiting';
    amountIn?: bigint;
    amountOut?: bigint;
    minOut?: bigint;
    expiresAt?: number;
    note?: string;
}
export interface QuickStatusWire {
    token: Address;
    buy: QuickSideWire | null;
    sell: QuickSideWire | null;
}
/** what callers see of a prepared transaction (never the proof or the notes) */
export interface PreparedInfo {
    id: string;
    kind: PreparedKind;
    state: PreparedState;
    /** what leaves the notes (rounded for public exits); final once ready */
    amountIn: bigint;
    /** swaps: the quoted output of the prepared route */
    amountOut?: bigint;
    /** swaps: the minimum output its proof enforces */
    minOut?: bigint;
    /** swaps: the prepared route's description */
    route?: string;
    /** swaps: unix ms of the quote behind the prepared route */
    quotedAt?: number;
    /** swaps: what leaves the balance at most, a fee paid in the token included, and the limits of showing these numbers */
    spent?: bigint;
    limit?: SwapLimit;
    expiresAt: number;
    tokenIn: Address;
    tokenOut?: Address;
    slippageBps?: number;
}
export type PreparedResult = {
    hash: Hex;
    viaTicket: false;
    reproved: boolean;
    amountIn: bigint;
    amountOut?: bigint;
    kind: PreparedKind;
} & ActionTiming;
/** at most this many prepared transactions per wallet (the oldest is cancelled) */
export declare const MAX_PREPARED = 6;
export type Availability = {
    ok: true;
} | {
    ok: false;
    reason: string;
};
export interface PrivateEnv {
    network: NetworkConfig;
    indexerUrl?: string;
    relayerUrl?: string;
    /** `{ prover }`: the extension's routed UltraHonk prover (in-worker or offscreen) */
    artifacts: VaultArtifacts;
    /**
     * device storage for the privacy queue and the ticket stock (chrome.storage.local in the extension; the SDK
     * encrypts every value with the viewing key). Without it they live in memory and are lost when the worker stops.
     */
    store?: KVStore;
    /**
     * swap quotes (KyberSwap / Montra) through this server's /v1/swap/* (services/bridge-keeper, the same URL as the
     * perps keeper): the third parties see our IP, not the user's (privacy audit #4). Unset = direct (fallback).
     */
    quoteProxyUrl?: string;
    /**
     * transport hook for the indexer, relayer and quote requests (Tor / OHTTP / a proxy; SDK `transport.fetch`).
     * A settings toggle can route everything through it; default: the platform fetch.
     */
    fetch?: typeof fetch;
    /** longest time of one indexer / relayer read (SDK `transport.timeoutMs`); unset = no limit of our own */
    requestTimeoutMs?: number;
    /** stop waiting for a submission the relayer has not called sent after this time (SDK `transport.answerMs`); unset = no limit */
    answerMs?: number;
    /**
     * read-only JSON-RPC for route quoting (bridge-keeper POST /v1/swap/rpc): the user's IP never reaches the public RPC
     * next to the pair and amount of a coming swap. Default: quoteRpcUrl(quoteProxyUrl) when quoteProxyUrl is set; '' =
     * off (quotes read the public RPC, as before).
     */
    quoteRpcUrl?: string;
    /**
     * cross-context lock for fresh withdrawal addresses (the site wallet: a Web Lock `sotto-fresh-<wallet>`, every tab
     * has its own worker on one IndexedDB store): allocation and the "submitting" mark run inside it (review round 3 R4)
     */
    freshLock?: <T>(fn: () => Promise<T>) => Promise<T>;
}
/** whether private features can run on this network with the current SDK/deployment */
export declare function availability(env: PrivateEnv): Availability;
/** the quote RPC URL an env uses (undefined = none: quotes read the public RPC) */
export declare function quoteRpcOf(env: Pick<PrivateEnv, 'quoteRpcUrl' | 'quoteProxyUrl'>): string | undefined;
/** a prepared transaction is made again at most this often when it keeps going stale */
export declare const PREPARED_REMAKE_MIN_MS = 10000;
export declare class VaultWalletAdapter implements PrivateWallet {
    private readonly env;
    readonly address: string;
    /** every action awaits `beforeRelay` before each hand-over (orders.ts) */
    readonly recordsHandover = true;
    private readonly w;
    /** set synchronously around an SDK call: the action's first mark (`click`) names its op id */
    private capture?;
    private readonly opListeners;
    private readonly opRelays;
    /** asked right before anything (also a merge or a ticket) is handed to the relayer; throwing calls it off */
    relayGate?: () => void;
    private readonly opHash;
    private readonly markListeners;
    private readonly preparedById;
    /** the minimum last shown per swap form */
    private readonly shownMin;
    constructor(env: PrivateEnv, keys: SottoKeys, address: string, onProgress?: (p: PrivateProgress) => void);
    /** the SDK vault wallet underneath (fresh addresses, deposits, history): for the public SDK and tools */
    get core(): SottoVaultWallet;
    freshAddress(): Promise<{
        address: Address;
        index: number;
    }>;
    get pqKeyStatus(): string;
    ensurePqKeyPublished(): Promise<boolean>;
    /** the quote RPC route quotes read through (undefined: the public RPC) */
    get quoteRpc(): string | undefined;
    /** the SDK wallet's quote client is not the public one (tests) */
    get quotesViaProxy(): boolean;
    private progress;
    onMark(fn: (m: ActionMark) => void): () => undefined;
    /**
     * Runs one SDK action: its op id is taken from its first mark (`click`, which the SDK emits synchronously when the
     * method is called), `o.onMark` gets that action's marks, and the result gets its wire timing.
     */
    private timed;
    get ticketsAvailable(): boolean;
    start(o?: {
        warmup?: boolean;
    }): Promise<void>;
    get stateKnown(): boolean;
    quote(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        shared?: boolean;
        exact?: boolean;
        slippageBps?: number;
    }): Promise<SwapQuote>;
    private quoteShown;
    private showMin;
    prepareExternalDeposit(token: Address, amount: bigint, from?: Address): Promise<{
        method: "shield" | "shieldTwo";
        vault: Address;
        notes: {
            amount: bigint;
            notePubkey: bigint;
            blinding: bigint;
            encryptedOutput: Hex;
        }[];
    }>;
    exitPreview(token: Address, amount: bigint, kind: 'withdraw' | 'swap', recipient?: Address): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: PrivacyWarning[];
    }>;
    buyFast(token: Address, amountWhype: bigint, o?: ActOptions & RelayOptions): Promise<FastResult>;
    sellFast(token: Address, fractionBps: number, o?: ActOptions & RelayOptions & {
        slippageBps?: number;
        noPreempt?: boolean;
    }): Promise<FastResult>;
    quickSet(token: Address, sel: QuickSelectionWire): QuickStatusWire;
    quickRenew(token?: Address): number;
    quickStop(token?: Address): void;
    quickStatus(token: Address): QuickStatusWire;
    tickets(): Promise<{
        kind: "buy" | "sell";
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
        coolingUntil?: number;
    }[]>;
    provisionTickets(): Promise<string[]>;
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        limit?: SwapLimit;
        minOutPer?: {
            out: bigint;
            per: bigint;
        };
        noPreempt?: boolean;
    } & ExactSwapOptions & ActOptions & RelayOptions): Promise<{
        op?: string;
        timeline?: {
            mark: string;
            at: number;
            reason?: string;
        }[];
        relayer?: import("./speed.js").WireRelayerTimings;
        blockNumber?: number;
        retryReason?: string;
        path?: import("../sdk/index.js").FastTradePath | undefined;
        hash: `0x${string}`;
        viaTicket: boolean;
    }>;
    private isWhype;
    warmTickets(): Promise<void>;
    warm(): Promise<void>;
    /**
     * Before the click: a held prepared transaction whose inputs went stale (an input note spent or in another
     * transaction, its root about to leave the history, the relayer fee or the quote moved, it expired or failed) is
     * made again NOW, under the same id, so the click relays a valid proof instead of being refused and re-proving
     * (mainnet 2026-12-02: two site swaps refused ~0.5 s after the click and re-proved in 5.7 s). Returns the ids made again.
     */
    refreshPrepared(now?: number): string[];
    watchToken(token: Address): void;
    unwatchToken(token: Address): void;
    sendTimed(token: Address, to: string, amount: bigint, o?: ActOptions & SendOptions): Promise<{
        op?: string;
        timeline?: {
            mark: string;
            at: number;
            reason?: string;
        }[];
        relayer?: import("./speed.js").WireRelayerTimings;
        blockNumber?: number;
        retryReason?: string;
        hash: `0x${string}`;
    }>;
    /**
     * A private address, payment link or @name -> the one address it means NOW and a payment link (with the checked
     * post-quantum key) that pays exactly that address: a window can show it and the send cannot end up elsewhere.
     */
    resolveRecipient(to: string): Promise<{
        address: string;
        link: string;
    }>;
    /** the amount a public swap of at most `amount` uses: a fresh random pick, not the remembered one of exitAmount */
    roundExit(amount: bigint): bigint;
    spendPreview(token: Address, kind: 'transfer' | 'swap', amount: bigint): Promise<{
        via: "gas-note" | "token";
        fee: bigint;
        feeToken: Address;
        merges: number;
        short?: boolean;
    }>;
    spendOutcome(a: SpendFingerprints & {
        hash?: Hex;
    }): Promise<import("../sdk/index.js").SpendOutcome>;
    unshieldTimed(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean, o?: ActOptions & RelayOptions & {
        noPreempt?: boolean;
    }): Promise<{
        op?: string;
        timeline?: {
            mark: string;
            at: number;
            reason?: string;
        }[];
        relayer?: import("./speed.js").WireRelayerTimings;
        blockNumber?: number;
        retryReason?: string;
        hash: `0x${string}`;
    }>;
    private keepPrepared;
    private infoOf;
    prepareSend(token: Address, to: string, amount: bigint): PreparedInfo;
    prepareUnshield(token: Address, amount: bigint, to: Address, gasDrop?: boolean): PreparedInfo;
    /** the numbers of quote({ slippageBps }) for the same form: the same plan, at least the minimum last shown */
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
    }): PreparedInfo;
    preparedQuoted(id: string): Promise<PreparedInfo | undefined>;
    preparedInfo(id: string): PreparedInfo | undefined;
    preparedReady(id: string): Promise<PreparedInfo>;
    submitPrepared(id: string, o?: ActOptions & Pick<RelayOptions, 'since'> & {
        kinds?: PreparedKind[];
        limit?: SwapLimit;
    }): Promise<PreparedResult>;
    cancelPrepared(id: string): boolean;
    /** cancel everything prepared (the page / popup went away, the wallet locks), quick trades included */
    cancelAllPrepared(): void;
    balances(): Promise<import("../sdk/index.js").VaultBalance[]>;
    shield(from: LocalAccount, token: Address, amount: bigint): Promise<`0x${string}`>;
    send(token: Address, to: string, amount: bigint): Promise<`0x${string}`>;
    unshield(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean): Promise<`0x${string}`>;
    spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex, o?: {
        allowVisibleFee?: boolean;
        repeatOf?: string;
        since?: number;
    }): Promise<`0x${string}`>;
    feePreview(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<{
        via: "gas-note" | "token";
        fee: bigint;
        feeToken: Address;
    }>;
    gasDropQuote(token: Address): Promise<{
        drop: bigint;
        withDrop: bigint;
        without: bigint;
    }>;
    fee(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
}
