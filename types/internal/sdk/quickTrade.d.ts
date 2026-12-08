/**
 * Quick trades (owner decision "option F"): while a token is on screen, the wallet keeps ONE swap proved in advance
 * per direction for the selected quick size, so a quick buy / sell without a ready ticket only relays at the click
 * (~0.7-0.9 s instead of a proof at the click).
 *
 *   w.quick.set(MEME, { buy: 10n ** 17n, sellBps: 10_000 })   // the panel shows MEME, 0.1 WHYPE and "sell 100%" selected
 *   w.quick.renew(MEME)                                        // every few seconds while it stays visible (TTL)
 *   w.quick.stop(MEME)                                         // hidden / closed / locked: cancel, free the notes
 *   await w.buyFast(MEME, 10n ** 17n)                          // ticket -> this prepared swap -> proof at the click
 *
 * At most one prepared swap per direction per token. A prepared swap is made again when the selection changes (at
 * once), when the position it sells changed (at once), when it became invalid (its notes were spent, e.g. the start-up
 * sync showed it: at once), after it was used (a few seconds later, once the trade landed), and in the background
 * (never more often than every `minIntervalMs`, default 20 s, per direction) when it became stale: the quote moved
 * beyond half the slippage either way (QuoteBook quotes, see quoteBook.ts), its root is getting old, its router
 * deadline / expiry is near. One proof at a time for all tokens. A prepared swap lives `preparedTtlMs` (default
 * 10 min; its router deadline is 15 min) unless one of these renews it first.
 *
 * Restarts: a ready prepared swap is also kept on the device (host.persist: the wallet's encrypted store); after a
 * browser / extension restart the first preparation of the same selection takes it back (host.restore) when it is still
 * valid, so the first click after a restart only relays. Until a fresh quote confirmed it (`verified`), it reports
 * 'preparing'.
 *
 * Privacy: nothing new leaves the wallet. A prepared swap is the same swap the click would prove (same rounding of the
 * public amount: sells use the normal sell's rounding, `includeFee` and the rounding-leftover rule; same routes, quotes
 * through the wallet's quote proxy / quote client), only proved earlier; nothing is sent before the click. Its notes
 * are reserved in memory (the quick buy and quick sell of one token may share the WHYPE gas note: only one of them is
 * ever relayed). The ticket privacy rule (minInsertsBeforeProve) is untouched: tickets stay the first choice.
 */
import { type Address } from 'viem';
import type { QuoteKey } from './quoteBook.js';
import type { OpTimeline } from './timeline.js';
import type { SwapLimit } from './vaultWallet.js';
export type QuickSide = 'buy' | 'sell';
/** the subset of a prepared swap QuickTrades uses (SottoVaultWallet's Prepared, with submitWith) */
export interface QuickPrepared {
    readonly id: string;
    readonly state: string;
    readonly amountIn: bigint;
    readonly amountOut?: bigint;
    readonly minOut?: bigint;
    readonly route?: string;
    readonly expiresAt: number;
    readonly ready: Promise<void>;
    stale(): string | undefined;
    /** why the click would have to prove again right now (inputs spent, root too old, ...), or undefined */
    check?(): string | undefined;
    /** restored after a restart: false until a fresh quote confirmed it (see QuickTradeHost.restore) */
    readonly verified?: boolean;
    verify?(): Promise<void>;
    cancel(): void;
    submitWith(op: OpTimeline, limit?: SwapLimit): Promise<unknown>;
}
/** what identifies a side's selection (the persisted prepared swap must match it) */
export interface QuickWant {
    amount?: bigint;
    bps?: number;
    slippageBps?: number;
    posKey?: string;
    group: string;
}
export interface QuickTradeHost {
    whype: Address;
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o: {
        slippageBps?: number;
        includeFee?: boolean;
        sellAll?: boolean;
        group: string;
        requoteOnBetter: false;
        ttlMs?: number;
    }): QuickPrepared;
    /** keep a ready prepared swap on the device (a restart takes it back with restore) */
    persist?(token: Address, side: QuickSide, p: QuickPrepared, want: QuickWant): void;
    /** the kept one was used: remove it */
    forget?(token: Address, side: QuickSide): void;
    /** the kept prepared swap for exactly `want`, ready (notes reserved), if it is still valid; else undefined */
    restore?(token: Address, side: QuickSide, want: QuickWant): Promise<QuickPrepared | undefined>;
    /** the local position of `token` (no network): its balance and a key that changes when its notes change */
    position(token: Address): {
        balance: bigint;
        key: string;
    };
    /** whether selling `token` now would only sell an earlier sale's rounding leftover (the click refuses that) */
    leftoverOnly?(token: Address, balance: bigint): Promise<boolean>;
    /** background quotes of the prepared swaps (the staleness check reads them) */
    watch?(keys: QuoteKey[]): unknown;
    unwatch?(keys: QuoteKey[]): unknown;
}
export interface QuickTradeOptions {
    /** never prove one direction again in the background more often than this (default 20 s) */
    minIntervalMs?: number;
    /** a token not renewed (set / renew) for this long is stopped (default 15 s, like the quote watches) */
    ttlMs?: number;
    /** how often the manager looks at its prepared swaps (default 2 s) */
    tickMs?: number;
    /** after a prepared swap was used, the next one waits this long (the trade lands first; default 3 s) */
    afterUseMs?: number;
    /** at most this many tokens at once (default 4) */
    maxTokens?: number;
    /** life of a prepared quick swap (default 10 min; renewed earlier when stale) */
    preparedTtlMs?: number;
}
export interface QuickSelection {
    /** quick-buy size in WHYPE base units (null / undefined: no prepared buy) */
    buy?: bigint | null;
    /** quick-sell share in basis points (10000 = 100 %; null / undefined: no prepared sell) */
    sellBps?: number | null;
    slippageBps?: number;
}
export interface QuickSideStatus {
    /** ready: a click relays it; preparing: being proved; waiting: none right now (nothing to sell, rate limit, error) */
    state: 'ready' | 'preparing' | 'waiting';
    amountIn?: bigint;
    amountOut?: bigint;
    minOut?: bigint;
    route?: string;
    expiresAt?: number;
    /** the last preparation's error (e.g. no route), or why there is none */
    note?: string;
}
export interface QuickStatus {
    token: Address;
    buy: QuickSideStatus | null;
    sell: QuickSideStatus | null;
}
export declare class QuickTrades {
    private readonly h;
    private readonly now;
    private readonly m;
    private timer?;
    private busy;
    private readonly minIntervalMs;
    private readonly ttlMs;
    private readonly tickMs;
    private readonly afterUseMs;
    private readonly maxTokens;
    private readonly preparedTtlMs;
    /** prepared swaps taken back from the device after a restart (benchmarks, debug) */
    restoredCount: number;
    constructor(h: QuickTradeHost, o?: QuickTradeOptions, now?: () => number);
    /**
     * The quick selection for `token` (on screen now): prepare a buy of `buy` WHYPE and / or a sell of `sellBps` of the
     * position. A changed selection drops the old prepared swap and prepares the new one at once. Renews the TTL.
     */
    set(token: Address, sel: QuickSelection): QuickStatus;
    /** keep `token` (all tokens without one) prepared for another TTL (the screen is still visible) */
    renew(token?: Address): number;
    /** stop `token` (every token without one): cancel its prepared swaps (their notes are free again) */
    stop(token?: Address): void;
    /** the tokens kept prepared */
    tokens(): Address[];
    status(token: Address): QuickStatus;
    /**
     * The click: the ready prepared swap for exactly this trade, taken out of the manager (it is relayed by the caller),
     * or undefined (none ready, another size / share / slippage, or the position changed since it was prepared).
     */
    take(token: Address, side: QuickSide, want: {
        amount?: bigint;
        fractionBps?: number;
        slippageBps?: number;
    }): QuickPrepared | undefined;
    /** the ready prepared swap for exactly this trade; it stays in the manager (a quote shows its minimum) */
    peek(token: Address, side: QuickSide, want: {
        amount?: bigint;
        fractionBps?: number;
        slippageBps?: number;
    }): QuickPrepared | undefined;
    /** one look at every prepared swap (the timer calls it; tests too). At most one preparation runs at a time. */
    tick(): Promise<void>;
    /** the slot to prepare now, or undefined */
    private next;
    private prepare;
    /** look once for the prepared swap kept on the device for this slot's selection; true when it was taken back */
    private tryRestore;
    /** background quotes for this exact swap: its staleness check compares against them */
    private watchFor;
    private slotOf;
    /** the position a prepared sell was made for changed (a buy landed, a part was sold elsewhere) */
    private sellMoved;
    /** the selection of one side: unchanged keeps the slot, changed drops its prepared swap and prepares at once */
    private retarget;
    private replace;
    private drop;
    private unwatch;
    private start;
    private halt;
}
