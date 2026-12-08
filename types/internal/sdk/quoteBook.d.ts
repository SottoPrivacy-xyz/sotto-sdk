/**
 * Quote book: background quotes so a click does not wait for route quoting (~2 s on mainnet: KyberSwap via our
 * proxy + on-chain quoter reads) or for kyberBuild (another HTTP round trip).
 *
 *   w.quotes.watch([{ tokenIn: WHYPE, tokenOut: MEME, amountIn: 10n ** 17n, adapter: 'ticket' }])
 *   w.quotes.get(WHYPE, MEME, 10n ** 17n, 'ticket')   // { routes, at, exec? } when at most maxAgeMs old, else undefined
 *   w.quotes.unwatch([...])                            // reference counted: one unwatch per watch
 *
 * Every `refreshMs` (default 5 s) each watched entry is re-quoted (at most `concurrency` at once, never two refreshes
 * of the same entry at the same time). Incremental by default: a tick re-quotes only the entry's BEST route (its venue /
 * pool / path, Route.requote: usually one quoter call or one KyberSwap /routes call); every venue is scanned again
 * every `fullEveryMs` (default 30 s), and at once when the best route's re-quote moved by more than half the slippage,
 * fell below the second best route's last quote or failed, or the best route has no cheap re-quote. (One open token
 * panel used to send several hundred quote RPC calls per minute through the quote proxy.) For the best route the book also pre-builds the RouteExecution (router
 * calldata, checked by routeCheck.ts like every execution) with the default slippage and a deadline of now + 120 s
 * (ticket orders) / now + 900 s (swaps); it is rebuilt when a different quote arrives or its deadline is within 60 s.
 * The click path (TicketDesk.buy / sell, SottoVaultWallet.swap) takes routes + prebuilt execution from here when
 * fresh and quotes itself otherwise.
 *
 * Privacy: watching an entry quotes it every few seconds through the same transports as a click quote (KyberSwap via
 * the quote proxy, on-chain reads via the wallet's quoteClient, see quoteRpcUrl): the pair and amount are what a
 * click would reveal to the same servers anyway, just earlier and repeatedly. Watch only what the user is looking at.
 */
import { type Address } from 'viem';
import type { Route, RouteExecution } from './uniswap.js';
export type QuoteAdapterKind = 'swap' | 'ticket';
export interface QuoteKey {
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    /** which adapter swaps (and receives the router output): the private swap adapter (default) or the ticket adapter */
    adapter?: QuoteAdapterKind;
}
/** a pre-built execution of an entry's best route */
export interface PrebuiltExecution {
    route: Route;
    minOut: bigint;
    slippageBps: number;
    /** unix seconds (the router deadline inside the calldata) */
    deadline: bigint;
    exec: RouteExecution;
    at: number;
}
export interface QuoteBookEntry {
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    adapter: QuoteAdapterKind;
    /** best first */
    routes: Route[];
    /** unix ms of the quote */
    at: number;
    exec?: PrebuiltExecution;
}
export interface QuoteBookOptions {
    /** re-quote every watched entry this often (default 3000 ms) */
    refreshMs?: number;
    /** get() returns an entry only up to this age (default 10_000 ms) */
    maxAgeMs?: number;
    /** at most this many entries are refreshed at once (default 4) */
    concurrency?: number;
    /** slippage of pre-built executions (default 300 bps for swaps and tickets) */
    slippageBps?: Partial<Record<QuoteAdapterKind, number>>;
    /** pre-build executions of the best route (default true) */
    prebuild?: boolean;
    /** re-quote only the best route between full venue scans (default true; false: every venue on every refresh) */
    incremental?: boolean;
    /** a full venue scan of each entry at least this often (default 30_000 ms) */
    fullEveryMs?: number;
}
export interface QuoteBookHost {
    routes(tokenIn: Address, tokenOut: Address, amountIn: bigint, adapter: Address): Promise<Route[]>;
    execution(route: Route, minOut: bigint, adapter: Address, deadline: bigint, slippageBps: number): Promise<RouteExecution>;
    /** the adapter address of a kind (undefined: the deployment has none, the entry is not quoted) */
    adapter(kind: QuoteAdapterKind): Address | undefined;
}
/** router deadline of pre-built executions (seconds from the build) */
export declare const PREBUILT_DEADLINE_SEC: Record<QuoteAdapterKind, number>;
/** rebuild a pre-built execution when its deadline is closer than this */
export declare const PREBUILT_REBUILD_SEC = 60;
export declare class QuoteBook {
    private readonly h;
    private readonly o;
    readonly refreshMs: number;
    readonly maxAgeMs: number;
    readonly fullEveryMs: number;
    /** full venue scans / single-route re-quotes / re-quotes that had to fall back to a full scan (benchmarks, debug) */
    readonly stats: {
        full: number;
        requote: number;
        requoteFallback: number;
    };
    private readonly concurrency;
    private readonly slots;
    private timer?;
    private running;
    private readonly waiting;
    constructor(h: QuoteBookHost, o?: QuoteBookOptions);
    /**
     * The entry's routes with only its best route quoted again, or undefined when a full venue scan is due: no entry
     * yet, incremental off, the last full scan is `fullEveryMs` old, the best route has no requote, or the re-quote
     * failed / moved by more than half the slippage / fell below the second best route.
     */
    private requoteBest;
    /** slippage of pre-built executions of `kind` */
    slippageOf(kind?: QuoteAdapterKind): number;
    /**
     * Keep these entries quoted in the background (reference counted). New entries are quoted at once; the returned
     * promise resolves when that first quote (and pre-build) is done (callers may ignore it).
     */
    watch(entries: QuoteKey[]): Promise<void>;
    /** leased watches of shared() (key -> until); a timer drops the expired ones */
    private readonly leases;
    private leaseTimer?;
    /**
     * A quote for display (a panel's live quote, a price): the book's entry for `key`, shared by every caller of the same
     * key (several panels / tabs / sites on one pair, and the quick trade's own watch of the same swap), so they cost one
     * background quote stream instead of one full quote each. The key stays watched for `leaseMs` (default 20 s) after the
     * last call. Waits for the first quote of a new key; undefined when there is none (no route, the entry rests after a
     * failure). Entries up to `maxAgeMs` (default the book's) are served as they are.
     */
    shared(key: QuoteKey, o?: {
        leaseMs?: number;
        maxAgeMs?: number;
    }): Promise<QuoteBookEntry | undefined>;
    private startLeaseTimer;
    /** stop watching (one call per watch); without arguments everything is dropped */
    unwatch(entries?: QuoteKey[]): void;
    /** the watched entries (for a UI / debugging) */
    watched(): Required<QuoteKey>[];
    /** the entry if it was quoted at most `maxAgeMs` ago (default: the book's), else undefined */
    get(tokenIn: Address, tokenOut: Address, amountIn: bigint, adapter?: QuoteAdapterKind, maxAgeMs?: number): QuoteBookEntry | undefined;
    /**
     * The pre-built execution of `route` from a fresh entry, if it was built for exactly this route, `minOut` and
     * slippage and its deadline leaves at least `minLeftSec` (default 30 s); else undefined (build it now).
     */
    prebuilt(entry: QuoteBookEntry | undefined, route: Route, minOut: bigint, slippageBps: number, minLeftSec?: number): PrebuiltExecution | undefined;
    /** one refresh round of every watched entry now (the timer calls this; tests too) */
    refresh(): Promise<void>;
    /** stop the timer (entries stay; watch() starts it again) */
    stop(): void;
    private startTimer;
    private slot;
    /** re-quote one entry (never two refreshes of the same entry at once) */
    private refreshSlot;
}
/** URL of the keeper's read-only quote RPC proxy (services/bridge-keeper POST /v1/swap/rpc) under `base` */
export declare const quoteRpcUrl: (base: string) => string;
