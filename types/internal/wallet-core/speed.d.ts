/**
 * Click-to-inclusion speed helpers shared by Sotto Connect, the site wallet and the extension: the wire shape of an
 * action's timeline (SDK timeline.ts, made JSON-safe: no bigint, nothing secret) and the quote watches a trade screen
 * keeps alive (TTL-based, so a closed tab or popup never leaves the wallet quoting forever).
 *
 * What leaves the wallet in a mark or a timing: the action id (random), the mark name, wall-clock ms, the transaction
 * hash, the block number, the relayer's own stage timings, how a fast trade ran (`path`) and why an action had to
 * retry (`retryReason`: a relayer refusal text, which carries no user data, or a local reason). Never an amount, a
 * note, a key or an address.
 */
import { type Address, type Hex } from 'viem';
/** the relayer's own stage timings (SDK RelayerTimings) */
export interface WireRelayerTimings {
    checkMs?: number;
    simMs?: number;
    sendMs?: number;
    includeMs?: number;
    totalMs?: number;
}
/** one timeline point of one action, as it goes to a page / the popup (progress event `sotto_progress`) */
export interface ActionMark {
    /** the action id (`buy-3f9a1c2e`) */
    op: string;
    /** click / ticket-selected / quote-ready / exec-ready / proof-ready / signed / submitted / relayer-sent / included / confirmed */
    mark: string;
    /** unix ms (the wallet's clock) */
    at: number;
    hash?: string;
    blockNumber?: number;
    timings?: WireRelayerTimings;
    /** mark `retry`: why the action took another way */
    reason?: string;
}
/** how a fast trade ran: a pre-proved ticket, a swap prepared while the token was on screen, or a proof at the click */
export type TradePath = 'ticket' | 'prepared' | 'fallback';
/** the timeline of a finished action, next to its result */
export interface ActionTiming {
    op?: string;
    timeline?: {
        mark: string;
        at: number;
        reason?: string;
    }[];
    relayer?: WireRelayerTimings;
    blockNumber?: number;
    /** the first reason the action had to retry (a refused ticket order, a refused / invalid prepared proof, a route) */
    retryReason?: string;
}
/** a retry reason as it may leave the wallet: one line, at most 240 characters */
export declare const wireReason: (v: unknown) => string | undefined;
/** per-call options of the timed actions: receives every mark of THIS action */
export interface ActOptions {
    onMark?: (m: ActionMark) => void;
    /** inside this process only (never sent to a page): what this action hands to the relayer, right before each submission */
    onRelay?: (e: {
        nullifiers: Hex[];
        quotedOut?: bigint;
    }) => void;
}
/** relayer timings: finite numbers only */
export declare function wireTimings(t: unknown): WireRelayerTimings | undefined;
/** an SDK timed result (`{ timeline, relayer?, blockNumber? }`) -> the wire timing */
export declare function wireTiming(r: {
    timeline?: {
        mark: string;
        at: number;
    }[];
    relayer?: unknown;
    blockNumber?: unknown;
    retryReason?: unknown;
} | undefined, op?: string): ActionTiming;
/** an SDK progress `{ stage: 'mark' }` event -> the wire mark (hash: the one the action's relayer-sent carried) */
export declare function wireMark(p: {
    op: string;
    mark: string;
    at: number;
    hash?: string;
    blockNumber?: unknown;
    timings?: unknown;
    reason?: unknown;
}, hash?: string): ActionMark;
/** a caller's label for its own action (it comes back in every `sotto_progress` event of that action) */
export declare function parseTag(v: unknown): string | undefined;
/** a watch lives this long unless renewed (sotto_watchQuotes / sotto_warm, the popup's warm tick) */
export declare const WATCH_TTL_MS = 15000;
export declare const MAX_WATCHED_TOKENS = 8;
export interface Watcher {
    watchToken(token: Address): void;
    unwatchToken(token: Address): void;
}
/**
 * Who watches which token's quotes (owner = a site origin, or 'popup'). The wallet is asked to watch a token once,
 * while any owner still watches it, and to stop when the last watch ends or expires.
 */
export declare class QuoteWatches {
    private readonly now;
    private readonly ttlMs;
    private readonly m;
    private timer?;
    constructor(now?: () => number, ttlMs?: number);
    /** watch (or renew) `tokens` for `owner`; `wallet` gives the wallet of that chain (null: unavailable) */
    watch(owner: string, chainId: number, tokens: Address[], wallet: () => Watcher | null): number;
    /** renew every watch of `owner` (the trade screen is still open) */
    renew(owner: string): number;
    /** stop `owner`'s watches of `tokens` (all of them without `tokens`) */
    unwatch(owner: string, tokens?: Address[]): void;
    of(owner: string): Address[];
    /** drop expired watches; tokens nobody watches any more are unwatched in the wallet */
    sweep(): void;
    /** forget everything without calling the wallets (they were dropped: lock, wallet switch) */
    clear(): void;
    get size(): number;
    private schedule;
}
