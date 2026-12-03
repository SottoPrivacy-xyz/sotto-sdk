/**
 * The public Sotto client: private balances, sends, swaps, quick meme trades, withdrawals, perps on Hyperliquid from
 * fresh accounts, private sends to HyperEVM, a client-side order engine and launch watching.
 *
 * Keys never leave the process: proofs are made here, the relayer only receives finished proofs. See docs /docs/sdk.
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import type { ActionResult, Amount, Balance, Quote, SottoEvents, Timing, TokenRef, WithdrawResult } from './types';
import { OrderEngine, type OrderEngineOptions, type OrderSpec } from './internal/wallet-core/orders';
import { type Launch } from './internal/sdk/index';
type Mark = {
    op: string;
    mark: string;
    at: number;
    hash?: string;
    blockNumber?: number;
    reason?: string;
};
type Timed = {
    op?: string;
    timeline?: {
        mark: string;
        at: number;
    }[];
    relayer?: Timing['relayer'];
    blockNumber?: number;
    retryReason?: string;
};
type ActO = {
    onMark?: (m: Mark) => void;
};
/** the private wallet the client drives (wallet-core VaultWalletAdapter) */
export interface WalletLike {
    start(o?: {
        warmup?: boolean;
    }): Promise<void>;
    /** the ML-KEM key in the indexer's key directory: 'published' | 'unknown' | 'not published: <reason>' */
    readonly pqKeyStatus?: string;
    /** publish the ML-KEM key now if the directory does not serve it yet (start() does it once by itself) */
    ensurePqKeyPublished?(): Promise<boolean>;
    balances(): Promise<{
        token: Address;
        symbol: string;
        decimals: number;
        balance: bigint;
        notes: number;
    }[]>;
    quote(tokenIn: Address, tokenOut: Address, amountIn: bigint): Promise<{
        amountOut: bigint;
        route: string;
        amountIn: bigint;
    }>;
    sendTimed(token: Address, to: string, amount: bigint, o?: ActO): Promise<{
        hash: Hex;
    } & Timed>;
    unshieldTimed(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean, o?: ActO): Promise<{
        hash: Hex;
    } & Timed>;
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        minOutPer?: {
            out: bigint;
            per: bigint;
        };
    } & ActO): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path?: string;
    } & Timed>;
    buyFast(token: Address, amountWhype: bigint, o?: ActO): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path: string;
    } & Timed>;
    sellFast(token: Address, fractionBps: number, o?: ActO & {
        slippageBps?: number;
    }): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path: string;
    } & Timed>;
    sellFastSlip?: never;
    exitPreview(token: Address, amount: bigint, kind: 'withdraw' | 'swap'): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: {
            code: string;
            message: string;
        }[];
    }>;
    fee(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
    quickSet(token: Address, sel: {
        buy?: bigint | null;
        sellBps?: number | null;
        slippageBps?: number;
    }): unknown;
    quickStatus(token: Address): {
        token: Address;
        buy: unknown;
        sell: unknown;
    };
    quickStop(token?: Address): void;
    quickRenew(token?: Address): number;
    watchToken(token: Address): void;
    unwatchToken(token: Address): void;
    tickets(): Promise<{
        kind: 'buy' | 'sell';
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
    }[]>;
    provisionTickets(): Promise<string[]>;
    warm(): Promise<void>;
    prepareSend(token: Address, to: string, amount: bigint): {
        id: string;
    };
    prepareUnshield(token: Address, amount: bigint, to: Address, gasDrop?: boolean): {
        id: string;
    };
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
    }): {
        id: string;
    };
    preparedInfo(id: string): Record<string, unknown> | undefined;
    preparedReady(id: string): Promise<Record<string, unknown>>;
    submitPrepared(id: string, o?: ActO): Promise<{
        hash: Hex;
        reproved: boolean;
        amountIn: bigint;
    } & Timed>;
    cancelPrepared(id: string): boolean;
    cancelAllPrepared?(): void;
    onMark(fn: (m: Mark) => void): () => void;
    unshield(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean): Promise<Hex>;
}
/** the SDK vault wallet underneath (fresh addresses, deposits) */
export interface CoreLike {
    freshAddress(): Promise<{
        address: Address;
        index: number;
    }>;
    withdrawAccount(index: number): {
        address: Address;
    };
    freshAccounts?(): Promise<{
        index: number;
        address: Address;
    }[]>;
    scanFreshAccounts?(o?: {
        gapLimit?: number;
        laneProbe?: number;
        lanes?: number[];
        client?: PublicClient;
        record?: boolean;
    }): Promise<{
        index: number;
        address: Address;
    }[]>;
    /** the wallet's own encrypted history (order reconciliation, fresh indexes) */
    localHistory?(): Promise<{
        time: number;
        type: string;
        token: Address;
        tokenOut?: Address;
        amount: string;
        hash: string;
        counterparty?: string;
    }[]>;
}
/** Hyperliquid perps from fresh one-time accounts (wallet-core PerpsService) */
export interface PerpsLike {
    marketRows(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    mids(dexes?: string[]): Promise<Record<string, string>>;
    status(o?: {
        balances?: boolean;
    }): Promise<unknown>;
    summary(): Promise<unknown>;
    fills(): Promise<unknown>;
    fundQuote(amountUsdc: string): Promise<{
        id: string;
        account: Address;
        costs: Record<string, string>;
        expiresAt: number;
    }>;
    fund(quoteId: string): Promise<unknown>;
    order(r: Record<string, unknown>): Promise<unknown>;
    cancel(coin: string, oid: number): Promise<unknown>;
    cancelAll(): Promise<unknown>;
    closePosition(coin: string, size?: number): Promise<unknown>;
    returnFunds(o: {
        amount: string;
        timing?: 'now' | 'private';
        index?: number;
    }): Promise<unknown>;
    endSession(o?: {
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    tick(): Promise<void>;
}
export interface HyperEvmLike {
    quote(amountUsdc: string, recipient: Address): Promise<{
        id: string;
        costs: Record<string, string>;
        feeVisible?: boolean;
    }>;
    send(quoteId: string, o?: {
        allowVisibleFee?: boolean;
    }): Promise<unknown>;
    jobs(): Promise<unknown[]>;
}
export interface Backend {
    wallet: WalletLike;
    core: CoreLike;
    client: PublicClient;
    deployment: {
        WHYPE: Address;
        USDC: Address;
        vaultSwapAdapter?: Address;
        ticketSwapAdapter?: Address;
        [k: string]: unknown;
    };
    /** the encrypted device store (orders) */
    store: {
        get(k: string): Promise<string | null>;
        set(k: string, v: string): Promise<void>;
        delete(k: string): Promise<void>;
    };
    privateAddress: string;
    /** `sotto:<address>`, with `?pk=<ML-KEM key>` when `withKey` */
    paymentLink?: (withKey: boolean) => string;
    /** the read-only keys of an auditor (viewing key, self-note key, ML-KEM key seed) */
    auditorKeys?: () => AuditorKeys;
    publicAddress?: Address;
    /**
     * the device store survives a restart (a file / IndexedDB store). false = memory only: fresh-address indexes,
     * orders and perps money jobs would be lost at exit, so those features refuse or warn
     */
    persistent?: boolean;
    /** public -> private deposit from the connected key (absent for read-only signers) */
    deposit?: (token: Address, amount: bigint) => Promise<Hex>;
    perps?: () => PerpsLike;
    hyperevm?: () => HyperEvmLike;
    /** release timers / sockets */
    close?: () => void;
}
/** what an auditor needs to read every note of the wallet (no spending key: they cannot move funds) */
export interface AuditorKeys {
    /** x25519 viewing key: old notes and the x25519 half of hybrid notes */
    viewingKey: Hex;
    /** symmetric self-note key: the notes the wallet made for itself */
    selfNoteKey: Hex;
    /** 64-byte ML-KEM-768 KeyGen seed: the post-quantum half of the notes others sent to the wallet */
    pqKeySeed: Hex;
}
/**
 * A recipient string checked locally before anything is proved: a `sotto1…` address (198 characters), a `sotto:`
 * payment link (its key is checked against the address hash) or an @name (resolved by the wallet). Errors are
 * SottoErrors with a clear message; an old 134-character address is refused.
 */
export declare function checkRecipient(to: unknown): string;
export interface RetryOptions {
    /** total attempts for an action that failed BEFORE it was submitted (default 2) */
    attempts?: number;
    /** pause between attempts (default 1,500 ms) */
    delayMs?: number;
}
export interface SottoOptions {
    retry?: RetryOptions;
    /** default slippage of swaps / buys / sells in bps (default 300 = 3 %) */
    slippageBps?: number;
    /** order engine tuning (jitter, sizes...) */
    orders?: Partial<Pick<OrderEngineOptions, 'jitterMs' | 'scheduleJitter' | 'sizeJitter' | 'maxFailures' | 'priceIntervalMs'>>;
    now?: () => number;
}
type Listener<K extends keyof SottoEvents> = (e: SottoEvents[K]) => void;
declare const INSPECT: unique symbol;
export declare class Sotto {
    #private;
    /** connect with a seed, a private key or a signer (see ConnectOptions) */
    static connect: (o: import('./connect').ConnectOptions) => Promise<Sotto>;
    /**
     * your private (shielded) address: `sotto1` + note key + x25519 key + SHA3-256 of your ML-KEM-768 key, 198
     * characters. Give it to people who pay you privately; `paymentLink({ withKey: true })` also carries the key.
     */
    readonly address: string;
    /** the public EVM address of the key you connected with (deposits come from it); undefined for some signers */
    readonly publicAddress?: Address;
    readonly perps: PerpsApi;
    readonly hyperevm: HyperEvmApi;
    readonly launches: LaunchApi;
    readonly prepare: PrepareApi;
    readonly quick: QuickApi;
    readonly tickets: TicketApi;
    private readonly listeners;
    private readonly decimalsCache;
    private ordersEngine?;
    private bg?;
    private started?;
    private offMark;
    /** @internal use `Sotto.connect()`; tests build one over a fake backend */
    constructor(backend: Backend, opts?: SottoOptions);
    /** what console.log / util.inspect / JSON show: public addresses only, never keys, seeds or options */
    [INSPECT](): string;
    toJSON(): {
        publicAddress?: `0x${string}` | undefined;
        address: string;
    };
    /** subscribe; returns the unsubscribe function */
    on<K extends keyof SottoEvents>(event: K, fn: Listener<K>): () => void;
    /** @internal */
    emit<K extends keyof SottoEvents>(event: K, e: SottoEvents[K]): void;
    /** a token reference → its address ('HYPE' and 'WHYPE' are the vault's WHYPE) */
    token(t: TokenRef): Address;
    /** decimals of a token (cached; WHYPE 18, USDC 6 without a read) */
    decimals(t: TokenRef): Promise<number>;
    /** an Amount → base units of `token` ('0.1' → 100000000000000000n for WHYPE) */
    units(t: TokenRef, amount: Amount): Promise<bigint>;
    /**
     * Load the prover and sync the private state (restores the device cache first, then syncs the delta). Every action
     * calls it on first use; call it yourself to pay the start-up cost up front.
     */
    ready(): Promise<void>;
    /**
     * Keep the fast paths warm in the background: relayer keep-alive, the ticket stock for quick buys / sells, perps
     * jobs (fundings, returns). Bots call this once; `close()` stops it.
     */
    startBackground(o?: {
        warmMs?: number;
        ticketsMs?: number;
        perpsMs?: number;
    }): void;
    /** stop background work, the order engine and prepared transactions */
    close(): void;
    /** @internal run one action: typed errors; retried only when it never reached the relayer */
    act<R>(fn: (o: ActO) => Promise<R>): Promise<R>;
    private result;
    /** private balances (only this wallet can see them) */
    balances(): Promise<Balance[]>;
    balance(t: TokenRef): Promise<bigint>;
    /** best route for a private swap of `amount` of `from` (after the 0.3 % swap fee) */
    quote(from: TokenRef, to: TokenRef, amount: Amount): Promise<Quote>;
    /** relayer fee of one action, in `token` base units */
    fee(t: TokenRef, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
    /**
     * Move tokens from your public address into your private balance. PUBLIC on chain: the depositing address, token
     * and amount are visible. Native HYPE is wrapped to WHYPE first.
     */
    deposit(t: TokenRef, amount: Amount): Promise<{
        hash: Hex;
    }>;
    /** alias of deposit() */
    makePrivate(t: TokenRef, amount: Amount): Promise<{
        hash: Hex;
    }>;
    /**
     * Send privately: amount, token and both parties stay hidden. `to` is a `sotto1…` address (the recipient's ML-KEM
     * key comes from the key directory, checked against the address), a `sotto:` payment link (its key is used
     * directly, also checked) or an @name (needs the post-quantum name registry: NAME_UNAVAILABLE until it is
     * deployed, never a weaker fallback). The note to the recipient is hybrid X25519 + ML-KEM-768.
     */
    send(to: string, t: TokenRef, amount: Amount): Promise<ActionResult>;
    /**
     * `sotto:<address>`, or with `withKey` `sotto:<address>?pk=<your ML-KEM-768 public key, base64url>` (about 1,790
     * characters): a sender with the key-carrying link needs no key directory. The link holds public keys only.
     */
    paymentLink(o?: {
        withKey?: boolean;
    }): string;
    /**
     * Whether the indexer's key directory serves your ML-KEM key, so senders can pay your address: 'published',
     * 'unknown' (not checked yet) or 'not published: <reason>'. The wallet publishes the key when it starts (ready()),
     * through the configured transport (`fetch`); it is an HTTP request, never a transaction.
     */
    pqKeyStatus(): string;
    /** publish your ML-KEM key now if the directory does not serve it yet (ready() does it once by itself) */
    ensurePqKeyPublished(): Promise<boolean>;
    /**
     * SENSITIVE. The read-only keys an auditor needs to see every note of this wallet (history and balances, never to
     * spend): the viewing key, the self-note key and the ML-KEM key seed. Whoever holds them can read your whole
     * private history, now and later. Hand them over only to someone you would show your statements to.
     */
    exportAuditorKeys(): AuditorKeys;
    /**
     * Swap inside the private balance (in -> out, the result lands back in it). The trade itself is public on the venue
     * ("the Sotto adapter swapped X for Y"); who traded is not. WHYPE buys of a standard size use a pre-proved ticket.
     */
    swap(p: {
        from: TokenRef;
        to: TokenRef;
        amount: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /**
     * Quick private buy of `token` with `amountHype` WHYPE from the private balance. Fastest when a ticket of that size
     * is ready (`tickets`) or the token is watched with `quick.watch()` (a swap proved ahead); otherwise it proves at the
     * call. `result.path` says which ran, `result.timing` how long it took.
     */
    buy(t: TokenRef, amountHype: Amount, x?: {
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /**
     * Quick private sell back to WHYPE: `{ share: 0.5 }` sells half the position (ticket / prepared path), `{ amount }`
     * sells an exact amount (plain private swap).
     */
    sell(t: TokenRef, how?: {
        share?: number;
        amount?: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /**
     * Withdraw to a public address. PUBLIC on chain: token, amount and recipient. By default it goes to a FRESH
     * one-time address of your seed and the relayer drops a little HYPE there for gas (`gasDrop`), so the recipient is
     * not one of your known addresses. Amounts are rounded under the privacy policy (see `exitPreview`).
     */
    withdraw(p: {
        token: TokenRef;
        amount: Amount;
        to?: Address;
        fresh?: boolean;
        gasDrop?: boolean;
    }): Promise<WithdrawResult>;
    /** what a withdrawal / swap of `amount` really sends (privacy rounding) and its privacy warnings */
    exitPreview(t: TokenRef, amount: Amount, kind?: 'withdraw' | 'swap'): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: {
            code: string;
            message: string;
        }[];
    }>;
    /**
     * The account behind fresh address `index` (from `withdraw().freshIndex`). Its private key stays in this process;
     * use it to move what the fresh address received.
     */
    freshAccount(index: number): {
        address: Address;
    };
    /** every fresh one-time address this store handed out (index + address): keep them with your records */
    freshAccounts(): Promise<{
        index: number;
        address: Address;
    }[]>;
    /**
     * Run ONCE when restoring a seed without its store, or when adding an install (device, bot) to an existing seed:
     * finds the fresh addresses already used (the start of every lane, `laneProbe` default 32) and records them so new
     * withdrawals never reuse them. It reads them ALL from one place (about 8,200 addresses, ~4 reads each): pass
     * `client` (your own RPC or a proxy) to choose who sees that list. Missing addresses: rerun with a larger
     * `laneProbe`. Normal withdrawals never read the chain for fresh addresses. Addresses from before
     * 2026-12-02 used random indexes and are only in the old store.
     */
    scanFreshAccounts(o?: {
        gapLimit?: number;
        laneProbe?: number;
        lanes?: number[];
        client?: PublicClient;
    }): Promise<{
        index: number;
        address: Address;
    }[]>;
    /**
     * The client-side order engine (limit, TP / SL / trailing, DCA, TWAP, snipe, withdraw in waves). Levels and
     * schedules stay in this process's encrypted store; each part is submitted as an ordinary private action after a
     * random delay. Call `orders.start()` to run it (orders only execute while this process runs).
     */
    get orders(): OrderEngine;
    /** create an order with amounts given as Amount (strings in whole tokens or bigints) */
    order(spec: OrderInput): Promise<Awaited<ReturnType<OrderEngine['create']>>>;
}
/** an order spec with friendly amounts (see OrderSpec for every field) */
export type OrderInput = DistributiveOmit<OrderSpec, 'token' | 'payToken' | 'amount' | 'total'> & {
    token: TokenRef;
    payToken?: TokenRef;
    amount?: Amount;
    total?: Amount;
};
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** swaps / sends / withdrawals proved ahead: submit at the click (sub-second) */
export declare class PrepareApi {
    private readonly s;
    constructor(s: Sotto);
    private handle;
    send(to: string, t: TokenRef, amount: Amount): Promise<PreparedHandle>;
    withdraw(p: {
        token: TokenRef;
        amount: Amount;
        to: Address;
        gasDrop?: boolean;
    }): Promise<PreparedHandle>;
    swap(p: {
        from: TokenRef;
        to: TokenRef;
        amount: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<PreparedHandle>;
}
export interface PreparedHandle {
    id: string;
    /** state ('preparing' | 'ready' | 'failed' | 'submitting' | 'submitted' | 'cancelled' | 'expired'), amounts, quote */
    info(): Record<string, unknown> | undefined;
    /** resolves once the proof is ready */
    ready(): Promise<Record<string, unknown>>;
    /** relay it now (re-proved transparently if the tree moved) */
    submit(): Promise<ActionResult & {
        reproved: boolean;
        amountIn: bigint;
    }>;
    /** release its notes */
    cancel(): boolean;
}
/** keep a quick buy / sell of a token proved ahead while you watch it */
export declare class QuickApi {
    private readonly s;
    constructor(s: Sotto);
    /** prove ahead the quick buy of `buy` WHYPE and / or the quick sell of `sellShare` (0-1) of `token` */
    watch(t: TokenRef, sel: {
        buy?: Amount;
        sellShare?: number;
        slippage?: number;
        slippageBps?: number;
    }): Promise<unknown>;
    /** renew the prepared quotes (call every ~20 s while watching; startBackground does not do it) */
    renew(t?: TokenRef): number;
    status(t: TokenRef): {
        token: Address;
        buy: unknown;
        sell: unknown;
    };
    stop(t?: TokenRef): void;
}
/** pre-proved tickets for the fastest meme buys / sells */
export declare class TicketApi {
    private readonly s;
    constructor(s: Sotto);
    /** ready tickets (kind, size, health) */
    stock(): Promise<{
        kind: "buy" | "sell";
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
    }[]>;
    /** one round of upkeep (one proof at most); startBackground() runs it on a timer */
    provision(): Promise<string[]>;
}
/**
 * Hyperliquid perps from FRESH one-time accounts funded privately from the vault. The account and its trades are
 * public on Hyperliquid; the link to your wallet is not. Keys of these accounts are derived from your seed and stay
 * in this process; every Hyperliquid request goes through the Sotto proxy (Hyperliquid never sees your IP).
 * TP / SL are Hyperliquid's own trigger orders on that account (public on Hyperliquid, like the position).
 */
export declare class PerpsApi {
    private readonly s;
    constructor(s: Sotto);
    private svc;
    private run;
    /** liquid markets (perps, HIP-3, spot) with prices, volume, funding, max leverage */
    markets(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    mids(): Promise<Record<string, string>>;
    /** the active account, its positions, balances and running money jobs */
    status(): Promise<unknown>;
    /** cost breakdown of funding `amountUsdc` (standard sizes only: 100 / 500 / 1,000 / 5,000) */
    fundQuote(amountUsdc: string): Promise<{
        id: string;
        account: Address;
        costs: Record<string, string>;
        expiresAt: number;
    }>;
    /** fund the session's fresh account from the private USDC balance (quote + confirm in one call) */
    fund(amountUsdc: string): Promise<unknown>;
    /**
     * Place an order on the fresh account: market or limit, size in USD or coin, leverage, optional TP / SL trigger
     * prices (Hyperliquid native trigger orders).
     */
    open(o: {
        coin: string;
        side: 'buy' | 'sell' | 'long' | 'short';
        size: string;
        sizeIn?: 'usd' | 'coin';
        type?: 'market' | 'limit';
        price?: string;
        leverage?: number;
        marginMode?: 'cross' | 'isolated';
        tp?: string;
        sl?: string;
        slippage?: number;
        reduceOnly?: boolean;
    }): Promise<unknown>;
    /** close a position (all, or `size` coins) at market */
    close(coin: string, size?: number): Promise<unknown>;
    cancel(coin: string, oid: number): Promise<unknown>;
    cancelAll(): Promise<unknown>;
    /** move USDC back from the fresh account into the private balance ('private' timing = random delay, default) */
    return(o: {
        amount: string;
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    /** close everything and return all funds; the next session uses a new fresh account */
    endSession(o?: {
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    /** advance money jobs (fundings, returns); startBackground() runs it every 15 s */
    tick(): Promise<void>;
}
/** private sends to HyperEVM (USDC), out of the vault through a one-time forwarder */
export declare class HyperEvmApi {
    private readonly s;
    constructor(s: Sotto);
    private svc;
    quote(p: {
        to: Address;
        amount: string;
    }): Promise<{
        id: string;
        costs: Record<string, string>;
        feeVisible?: boolean;
    }>;
    /**
     * send `amount` USDC to `to` on HyperEVM (arrives publicly there; the link to your wallet stays hidden). The relayer
     * fee comes from private HYPE; without free private HYPE the send is refused (INSUFFICIENT_BALANCE) unless
     * `allowVisibleFee: true` (the fee is then paid in USDC, which makes the token visible in that transaction)
     */
    send(p: {
        to: Address;
        amount: string;
        allowVisibleFee?: boolean;
    }): Promise<unknown>;
    jobs(): Promise<unknown[]>;
}
/** new launches on the supported Elysium launchpads (pure chain reads) */
export declare class LaunchApi {
    private readonly s;
    constructor(s: Sotto);
    /** launches in a block range, oldest first */
    find(o: {
        fromBlock: bigint;
        toBlock?: bigint;
        includePending?: boolean;
    }): Promise<Launch[]>;
    /** whether a launch can be bought privately now (route with liquidity, adapters allowed) */
    tradable(l: Launch, o?: {
        amountIn?: bigint;
    }): Promise<import("./internal/sdk/index").LaunchTradability>;
    /**
     * Poll new blocks for launches; `onLaunch` gets each once. Returns stop(). Elysium makes ~10 blocks a second, so the
     * default poll of 1 s covers ~10 blocks per read.
     */
    watch(onLaunch: (l: Launch) => void, o?: {
        pollMs?: number;
        fromBlock?: bigint;
        onError?: (e: unknown) => void;
    }): () => void;
}
export {};
