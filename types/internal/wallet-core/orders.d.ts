/**
 * CLIENT-SIDE ORDER ENGINE: limit buys, take-profit / stop-loss / trailing stops (one OCO "exit" order), DCA, TWAP,
 * snipes and withdrawals in waves.
 *
 * Privacy model (the point of doing this on the device):
 *  - trigger levels, schedules and multi-part plans live ONLY here, in the wallet's encrypted store (pass an SDK
 *    `EncryptedStore`: every value is XChaCha20-Poly1305 encrypted with a key derived from the viewing key);
 *  - our servers never receive a trigger level, a schedule or a plan: when a trigger fires, the device submits ONE
 *    ordinary private swap / withdrawal, exactly like a click, after a random delay (`jitter`). Parts of a TWAP / DCA /
 *    wave are separate, independent submissions at randomised times with randomised sizes;
 *  - price checks quote a fixed reference size (`refAmount`), never the order's size, so the quote service learns at
 *    most "someone watches token X", not the level or the amount.
 *
 * Orders only run while the wallet runs (extension: while the browser is open; site: while the tab is open; SDK bots:
 * as long as the process runs). Nothing executes them while the device is off: that is the price of no server-held
 * orders.
 *
 * Environment-free: storage, clock, timers, randomness, prices and execution come in as dependencies (fake clock and
 * fake price feed in the tests).
 */
import type { Address } from 'viem';
export type OrderKind = 'limit-buy' | 'exit' | 'dca' | 'twap' | 'snipe' | 'withdraw-waves';
export type OrderStatus = 'active' | 'paused' | 'done' | 'cancelled' | 'failed' | 'expired';
/** a price in `payToken` per 1 whole `token` (decimals applied), e.g. 0.0000021 WHYPE per MEME */
export type Price = number;
interface Common {
    /** what the order trades (the meme / token); for withdraw-waves the token withdrawn */
    token: Address;
    /** the asset paid / received (WHYPE by default); unused by withdraw-waves */
    payToken?: Address;
    /** slippage of each submission in bps (default 300) */
    slippageBps?: number;
    /** unix ms after which the order stops (status `expired`) */
    expiresAt?: number;
    /** user's label (shown in the list; never leaves the device) */
    label?: string;
}
/** buy `amount` of payToken worth of `token` once the price is at or below `maxPrice` */
export interface LimitBuySpec extends Common {
    kind: 'limit-buy';
    amount: bigint;
    maxPrice: Price;
}
/**
 * sell (all or `fractionBps` / `amount` of the position) when ANY of: price >= takeProfit, price <= stopLoss, or the
 * price fell `trailingBps` below the highest price seen since the order was placed (one-cancels-other)
 */
export interface ExitSpec extends Common {
    kind: 'exit';
    takeProfit?: Price;
    stopLoss?: Price;
    trailingBps?: number;
    /** share of the position sold (default 10,000 = all) */
    fractionBps?: number;
    /** or an exact token amount (base units) */
    amount?: bigint;
}
/** buy `amount` every `intervalMs`, `count` times; a slot is skipped when the price is above `maxPrice` */
export interface DcaSpec extends Common {
    kind: 'dca';
    amount: bigint;
    intervalMs: number;
    count: number;
    maxPrice?: Price;
}
/** buy (spend `total` payToken) or sell (`total` token) in `parts` over `durationMs`, randomised sizes and times */
export interface TwapSpec extends Common {
    kind: 'twap';
    side: 'buy' | 'sell';
    total: bigint;
    parts: number;
    durationMs: number;
    /** buys: skip-and-retry a slot while the price is above it; sells: while below it */
    limitPrice?: Price;
}
/** buy `amount` of payToken worth of `token` as soon as it has a route (first liquidity) and the price is acceptable */
export interface SnipeSpec extends Common {
    kind: 'snipe';
    amount: bigint;
    /** do not buy above this price (optional) */
    maxPrice?: Price;
    /**
     * do not buy while a round trip (buy, then sell back) loses more than this (default 2,000 bps = 20 %): launch
     * windows with anti-snipe surcharges or sniper fees, and heavy launch taxes, show up as a large round-trip loss
     */
    maxLossBps?: number;
}
/** withdraw `total` in `parts` over `durationMs`, each part to a fresh one-time address (or the listed ones) */
export interface WithdrawWavesSpec extends Common {
    kind: 'withdraw-waves';
    total: bigint;
    parts: number;
    durationMs: number;
    /** 'fresh' (default): a new one-time address per part; or explicit addresses (cycled) */
    to?: 'fresh' | Address[];
    /** ask the relayer to send gas to each fresh recipient (default true for 'fresh') */
    gasDrop?: boolean;
}
export type OrderSpec = LimitBuySpec | ExitSpec | DcaSpec | TwapSpec | SnipeSpec | WithdrawWavesSpec;
export interface Fill {
    at: number;
    hash: string;
    /** amount spent (buys: payToken; sells / withdrawals: token), base units as a decimal string */
    amount: string;
    /** why it fired: 'limit', 'take-profit', 'stop-loss', 'trailing', 'slot', 'first-liquidity', 'wave' */
    reason: string;
    price?: Price;
    /** share sells: the share of the position sold (then `amount` is "0": the SDK sells the share it holds) */
    fractionBps?: number;
    /** withdrawals: the recipient, and the index of a fresh one-time address (recover its key from the seed with it) */
    to?: Address;
    freshIndex?: number;
    /** the part was sent but the wallet could not learn its outcome: check it before resuming the order */
    unknown?: boolean;
}
/** one stored order (JSON-safe: bigints are decimal strings inside `spec`) */
export interface Order {
    id: string;
    spec: OrderSpec;
    status: OrderStatus;
    createdAt: number;
    updatedAt: number;
    /** schedule (dca / twap / waves): unix ms of each remaining slot and its amount */
    slots?: {
        at: number;
        amount: bigint;
    }[];
    /** trailing stop: highest price seen */
    peak?: Price;
    /** last price checked (display) */
    lastPrice?: Price;
    lastCheckedAt?: number;
    /** a trigger fired; the submission waits until this time (random jitter) */
    fireAt?: number;
    fireReason?: string;
    fillsDone: number;
    fills: Fill[];
    failures: number;
    lastError?: string;
    /** a remark for the user (e.g. a non-standard wave part) */
    note?: string;
    /** do not retry before this time (after a failure) */
    retryAt?: number;
    /**
     * a part is being submitted right now (persisted BEFORE the submission: a crash leaves it for reconciliation).
     * `recorded`: the executor tells before every hand-over, so without `handed` nothing of this try has left the wallet.
     * On an order that cancel() / pause() returned it means: a part was already on its way and may still go through
     */
    inFlight?: {
        at: number;
        reason: string;
        amount: string;
        expect?: string;
        hash?: string;
        recorded?: true;
        handed?: true;
    };
    /**
     * transactions of the part being worked on that a relayer got and that may still land (public fingerprints). A relayer
     * that refused one may have kept it: the next try of the part excludes them all, or finds that one of them landed
     */
    relayed?: RelayedPart[];
    /** consecutive price checks that met the condition (an order arms only after `confirmSamples` of them) */
    samples?: number;
    /**
     * the level failed at the order's OWN size this many times in a row: the next order-size quote waits until
     * `sizeRetryAt` (exponential backoff, persisted), so the quote service does not see one full-size quote per check
     */
    sizeMisses?: number;
    sizeRetryAt?: number;
    /** last measured price impact of the order's size: full-size price / reference price (local estimate, no request) */
    impact?: number;
}
export type QuoteSide = 'buy' | 'sell';
/** a full-size quote: what `amountIn` gives now, and its price (payToken per 1 token, decimals applied) */
export interface FeedQuote {
    amountIn: bigint;
    amountOut: bigint;
    price: Price;
}
/**
 * Prices for the engine: `payToken` per 1 `token`; null = no route (yet). `side` 'buy' prices what buying costs,
 * 'sell' what selling gives (taxes and spread included: exit orders watch the sell side). `quote` prices the order's
 * own size right before a fill, so a level is checked at the size that really trades.
 */
export interface PriceFeed {
    price(token: Address, payToken: Address, side?: QuoteSide): Promise<Price | null>;
    quote?(token: Address, payToken: Address, side: QuoteSide, amountIn: bigint): Promise<FeedQuote | null>;
}
/** a lower bound of a swap's output: at least amountIn * out / per (the order's level, enforced by the proof) */
export interface OutFloor {
    out: bigint;
    per: bigint;
}
/** one timeline mark of a submission (`submitted`, `relayer-sent` with the hash, `included`...) */
export type ExecMark = {
    mark: string;
    hash?: string;
};
/** the public fingerprints of one transaction handed to a relayer (SDK SpendFingerprints) */
export interface RelayedPart {
    nullifiers: `0x${string}`[];
    commitments: `0x${string}`[];
    /** a ticket: which of its orders it was */
    order?: `0x${string}`;
    /** a withdrawal to a one-time address: where it goes (a retry of the same part keeps it) */
    to?: Address;
    freshIndex?: number;
}
/** how a part is kept from landing twice (SDK RelayOptions): earlier tries to exclude, and a record before each submission */
export interface ExactlyOnce {
    conflictWith?: readonly RelayedPart[];
    /** awaited right before each hand-over; when it throws (the order was cancelled), nothing is handed over */
    beforeRelay?: (a: RelayedPart) => Promise<void>;
    /** the same for what the wallet sends to prepare the part (merging its own notes) */
    mayRelay?: () => Promise<void>;
}
export interface ExecOptions extends ExactlyOnce {
    slippageBps: number;
    /** the order's level as a floor of the output (limit / TP / capped DCA / TWAP / snipe) */
    floor?: OutFloor;
    /** every mark of the submission: once `submitted` is seen, a failure may still have landed */
    onMark?: (m: ExecMark) => void;
}
/** what the engine asks the wallet to do (one ordinary private action each) */
export interface OrderExecutor {
    /**
     * every call awaits `beforeRelay` before each hand-over. Only then can cancel() stop a part that is being prepared, and
     * only then is a part that an interrupted wallet left without a hand-over known to be unsent
     */
    readonly recordsHandover?: boolean;
    buy(token: Address, payToken: Address, amount: bigint, o: ExecOptions): Promise<{
        hash: string;
    }>;
    /** sell `amount` (exact, base units) or `fractionBps` of the current position */
    sell(token: Address, payToken: Address, how: {
        amount?: bigint;
        fractionBps?: number;
    }, o: ExecOptions): Promise<{
        hash: string;
    }>;
    withdraw(token: Address, amount: bigint, to: Address | 'fresh', o: {
        gasDrop: boolean;
        onMark?: (m: ExecMark) => void;
    } & ExactlyOnce): Promise<{
        hash: string;
        to?: Address;
        freshIndex?: number;
    }>;
    /** private balance of `token` (sells of a share / exit sanity) */
    balance?(token: Address): Promise<bigint>;
}
/** encrypted device storage (SDK KVStore; pass an EncryptedStore) */
export interface OrderStore {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    /** resolves once everything set so far survives a crash (absent: `set` itself is durable) */
    flush?(): void | Promise<void>;
}
export type OrderEvent = {
    type: 'created' | 'cancelled' | 'paused' | 'resumed' | 'done' | 'expired';
    order: Order;
} | {
    type: 'triggered';
    order: Order;
    reason: string;
    price?: Price;
    fireAt: number;
} | {
    type: 'submitted';
    order: Order;
    hash: string;
    reason: string;
} | {
    type: 'failed';
    order: Order;
    error: string;
    final: boolean;
}
/** a part was sent and its outcome is unknown: the order is PAUSED (never retried by itself); check, then resume */
 | {
    type: 'outcome-unknown';
    order: Order;
    hash?: string;
    error: string;
} | {
    type: 'price';
    order: Order;
    price: Price | null;
};
export interface OrderEngineOptions {
    store: OrderStore;
    feed: PriceFeed;
    executor: OrderExecutor;
    /** default pay token (WHYPE) */
    defaultPayToken: Address;
    now?: () => number;
    /** uniform [0,1) (crypto randomness by default) */
    random?: () => number;
    /**
     * random delay between a price trigger and its submission (default 300 ms - 2.5 s): a submission never follows a
     * price move by a fixed lag. Scheduled parts move by up to `scheduleJitter` of their interval (default 20 %, max 10 min).
     */
    jitterMs?: {
        min: number;
        max: number;
    };
    scheduleJitter?: number;
    /** size randomisation of TWAP / wave parts, as a share (default 0.15 = ±15 %, the total is kept exact) */
    sizeJitter?: number;
    /** failed submissions are retried with a growing pause, at most this many times in a row (default 3) */
    maxFailures?: number;
    onEvent?: (e: OrderEvent) => void;
    /** storage key (default 'orders.v1') */
    key?: string;
    /** check the price of an order at most this often (default 0 = every pass); saves quotes with many orders */
    priceIntervalMs?: number;
    /**
     * standard amounts per token (SDK privacy denominations, e.g. 10 / 50 / 100 / 500 / 1,000 / 5,000 USDC). When a
     * token has them, withdraw-waves parts ARE standard amounts (the crowd an exit hides in is everyone withdrawing that
     * amount); only a remainder that no standard amount fits goes out as one last, non-standard part. Without them the
     * parts are random (±sizeJitter) sizes.
     */
    denominations?: (token: Address) => readonly bigint[] | undefined;
    /** consecutive price checks that must meet a condition before an order arms (default 2): one spike never fires it */
    confirmSamples?: number;
    /** the trailing-stop peak moves up by at most this much per price check (default 2,000 bps = 20 %) */
    maxPeakJumpBps?: number;
    /**
     * at load: an order whose part was in flight when the wallet stopped (crash, closed browser, killed worker) is
     * looked up here (the wallet's own history: a matching swap / withdrawal after `inFlight.at`). Found: recorded as a
     * fill. Not found / no hook: the order is paused with outcome unknown, never re-submitted by itself.
     */
    reconcile?: (x: Order) => Promise<{
        hash: string;
    } | null>;
    /**
     * cross-context exclusion (several tabs / workers on ONE store): every pass runs inside it, submissions included, so
     * two contexts never fire the same part, and a part that a pass finds in flight was interrupted.
     * The site wallet passes a Web Locks (`navigator.locks`) exclusive lock per wallet, the SDK one per store and account.
     */
    exclusive?: <T>(fn: () => Promise<T>) => Promise<T>;
    /**
     * goes with `exclusive`: ANOTHER lock, held only to read, change and write the orders. With it a cancel takes effect
     * during a pass, from any context; without it every change waits until the pass is over
     */
    changes?: <T>(fn: () => Promise<T>) => Promise<T>;
}
export declare const ORDER_DEFAULTS: {
    readonly slippageBps: 300;
    readonly jitterMs: {
        readonly min: 300;
        readonly max: 2500;
    };
    readonly scheduleJitter: 0.2;
    readonly maxScheduleJitterMs: number;
    readonly sizeJitter: 0.15;
    readonly maxFailures: 3;
    readonly retryBaseMs: 15000;
    readonly maxParts: 50;
    readonly minIntervalMs: 60000;
    readonly confirmSamples: 2;
    readonly sizeBackoffMs: 60000;
    readonly sizeBackoffOverride: 0.1;
    readonly sizeBackoffMaxMs: 3600000;
    readonly snipeMaxLossBps: 2000;
    readonly maxPeakJumpBps: 2000;
    /** a price without an answer after this time is given up */
    readonly priceMs: 15000;
    /** a pass waits this long for a price; the order is looked at again in the next pass */
    readonly passWaitMs: 3000;
    /** price checks at the same time */
    readonly priceLanes: 4;
    /** a part that is not handed over after this time is given up (and tried again) */
    readonly partMs: number;
};
/** the decision on a failed submission: did it certainly spend nothing? (then a retry is safe) */
export declare function outcomeUnknown(e: unknown, seen: {
    submitted: boolean;
    hash?: string;
}): boolean;
export declare class OrderError extends Error {
    readonly code: 'INVALID_ORDER' | 'UNKNOWN_ORDER' | 'ORDER_CLOSED';
    constructor(code: 'INVALID_ORDER' | 'UNKNOWN_ORDER' | 'ORDER_CLOSED', message: string);
}
/**
 * Split `total` into `parts` positive amounts, each within ±`jitter` of the even share, summing exactly to `total`.
 */
export declare function randomSplit(total: bigint, parts: number, jitter: number, random: () => number): bigint[];
/** slot times: `parts` slots spread over [start, start + duration], each moved by up to ±jitter of the gap */
export declare function scheduleSlots(start: number, durationMs: number, parts: number, jitter: number, random: () => number, maxJitterMs?: number): number[];
/**
 * Split `total` into standard amounts (largest first, greedy), then break the largest parts into smaller standard
 * amounts until there are about `want` parts. `remainder` is what no standard amount fits.
 */
export declare function standardSplit(total: bigint, want: number, denoms: readonly bigint[], maxParts?: number): {
    parts: bigint[];
    remainder: bigint;
};
/** the SDK's standard amounts for a deployment's WHYPE and USDC (the same sets the wallet's privacy rules use) */
export declare function denominationsFor(dep: {
    WHYPE?: unknown;
    USDC?: unknown;
} | undefined): (token: Address) => readonly bigint[] | undefined;
export declare function validateSpec(s: OrderSpec, now: number): void;
export declare class OrderEngine {
    private readonly o;
    private orders;
    private loaded?;
    private running;
    private timer?;
    private stopped;
    /** stop() was called: a pass in flight submits nothing more */
    private halted;
    private pass?;
    private readonly now;
    private readonly random;
    private readonly key;
    constructor(o: OrderEngineOptions);
    private emit;
    load(): Promise<void>;
    /** the stored orders as a new map */
    private parseStore;
    /** reads and changes of this engine, one after the other */
    private tail;
    private queued;
    private refresh;
    /**
     * Read the orders, change them, write them: the only way they are written. Nothing in it waits for a network, so a user's
     * change never waits for a pass. `fn` throws before it changes anything, or not at all
     */
    private change;
    /** a change that the user asked for */
    private byUser;
    /** what a pass found out about an order, together with what the user did to it meanwhile */
    private merged;
    /** store the work of a pass on one order, then tell what happened (also when the store fails) */
    private commit;
    /**
     * Parts left in flight by a wallet that stopped (crash, closed tab); only for who runs the pass, then nobody is sending them.
     * One that was certainly not handed over goes back to the start. Any other may have landed: looked up, never sent again
     */
    private judge;
    /** nothing of the part was sent: its condition is checked again from the start */
    private disarm;
    /** reads see what other contexts wrote: with several of them a snapshot of the store */
    private forRead;
    /** an order for the caller. A stopped one says whether a part of it was already on its way */
    private shown;
    /** ends the waiting of a pass when the engine is stopped */
    private readonly waits;
    /** `p`, or undefined when it takes longer than `ms` or the engine is stopped */
    private soon;
    /** prices asked for and not used yet */
    private readonly asked;
    /**
     * A price; null: no route; undefined: no answer yet. A slow one holds up the pass once, for a moment: the answer is used by
     * the next pass, and one that comes too late never
     */
    private askPrice;
    /** record a submitted part; returns what to tell once it is stored */
    private filled;
    /** a part may have landed: record it as unknown, advance past it and PAUSE the order (the user checks, then resumes) */
    private unknownOutcome;
    /** every order, newest first (copies) */
    list(): Promise<Order[]>;
    get(id: string): Promise<Order | undefined>;
    /** active / paused orders */
    open(): Promise<Order[]>;
    create(spec: OrderSpec): Promise<Order>;
    /** the user stops or continues an order */
    private setStatus;
    /**
     * Takes effect at once, also while a pass runs in this or another context: once it resolves, nothing more of the order is
     * handed over. A part that was handed over before cannot be taken back: then the returned order has `inFlight` and a `note`,
     * and the part appears in its `fills` when its outcome is known
     */
    cancel(id: string): Promise<Order>;
    /** like cancel(), until resume() */
    pause(id: string): Promise<Order>;
    resume(id: string): Promise<Order>;
    /** forget finished orders (done / cancelled / failed / expired); one whose last part is still on its way stays */
    clearClosed(): Promise<number>;
    /** the next time anything is due (unix ms; Infinity = only price-watched orders / nothing) */
    nextDue(): number;
    /**
     * One pass: check prices of price-triggered orders (one quote per token pair), arm triggers with a random delay,
     * submit what is due. Serial: a pass never overlaps another. Returns the hashes submitted in this pass.
     */
    tick(): Promise<string[]>;
    /** resolves when the pass in flight (if any) is over: wait for it before another engine opens the same store */
    idle(): Promise<void>;
    private runPass;
    private passNow;
    /** arm the order when its condition holds (for `confirmSamples` checks in a row); true when something changed */
    private check;
    private finish;
    /** the reference price corrected by the last measured impact of the order's own size (no request) */
    private atSize;
    /**
     * no order-size quote before the backoff after a failure at size is over, UNLESS the impact-corrected price now
     * clears the level by at least SIZE_BACKOFF_OVERRIDE (10 %): a real move is never missed because of the backoff
     */
    private sizeGate;
    /** the price level a fill must respect, if any: buys pay at most `max`, sells get at least `min` (payToken per token) */
    private level;
    /**
     * The level at the order's OWN size, right before the fill: a fresh full-size quote must still meet it, and the
     * level becomes the proof's minimum output (floor). Returns null when the level is broken now (the order disarms
     * and keeps watching), undefined when the order has no level.
     */
    private floorFor;
    /** submit one part of `x` and store how it ended; returns the hash, or undefined (called off, level broken now, retry later, or outcome unknown) */
    private execute;
    /**
     * Run passes until stop(): every `intervalMs` (default 5 s) or sooner when a slot / delay is due. Extensions also
     * wake it from chrome.alarms (the worker may be stopped between alarms).
     */
    start(o?: {
        intervalMs?: number;
        onError?: (e: unknown) => void;
        setTimer?: (fn: () => void, ms: number) => unknown;
        clearTimer?: (h: unknown) => void;
    }): void;
    stop(): void;
    get isRunning(): boolean;
    toJSON(): {
        orders: number;
    };
}
/** the subset of the private wallet (PrivateWallet / VaultWalletAdapter) the order engine needs */
export interface OrderWallet {
    quote(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        shared?: boolean;
    }): Promise<{
        amountOut: bigint;
        route: string;
        amountIn: bigint;
    }>;
    /** `minOutPer`: the proof's minimum output is at least amountIn * out / per (the order's level) */
    /** `noPreempt`: an order fill is a BACKGROUND spend: it never takes a gas note back from the user's prepared trades */
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        minOutPer?: OutFloor;
        onMark?: (m: ExecMark) => void;
        noPreempt?: boolean;
    } & ExactlyOnce): Promise<{
        hash: `0x${string}`;
    }>;
    sellFast(token: Address, fractionBps: number, o?: {
        slippageBps?: number;
        onMark?: (m: ExecMark) => void;
        noPreempt?: boolean;
    } & ExactlyOnce): Promise<{
        hash: `0x${string}`;
    }>;
    /** `to` undefined: the wallet picks its next fresh one-time address itself (and records it) */
    unshieldTimed(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean, o?: {
        onMark?: (m: ExecMark) => void;
        noPreempt?: boolean;
    } & ExactlyOnce): Promise<{
        hash: `0x${string}`;
    }>;
    balances(): Promise<{
        token: Address;
        balance: bigint;
        decimals: number;
    }[]>;
    /** a new fresh one-time address WITH its index (the index recovers its key from the seed) */
    freshAddress?(): Promise<{
        address: Address;
        index: number;
    }>;
    /** see OrderExecutor.recordsHandover (VaultWalletAdapter does) */
    readonly recordsHandover?: boolean;
}
/**
 * Prices from the wallet's own route quotes at a FIXED reference size (`refAmount`, default 0.1 of the pay token;
 * sells: the token amount that 0.1 of the pay token buys, refreshed every 10 minutes). The order's real size never
 * appears in a price check; `quote` prices the order's own size only right before a fill.
 */
export declare function walletPriceFeed(w: Pick<OrderWallet, 'quote'>, o: {
    decimals: (token: Address) => Promise<number> | number;
    refAmount?: (payToken: Address, decimals: number) => bigint;
    now?: () => number;
}): PriceFeed;
/**
 * The executor over the private wallet. Every call passes `onMark` through (the engine never retries a part that
 * reached the relayer) and the order's level as the proof's minimum output. `fresh` withdrawals go to a new one-time
 * address whose INDEX is returned (it recovers the key from the seed); pass `freshAddress` to choose it yourself.
 */
export declare function walletExecutor(w: OrderWallet, o?: {
    freshAddress?: () => Promise<{
        address: Address;
        index?: number;
    } | Address>;
}): OrderExecutor;
/** a part in flight is matched in the history only this soon after it started (default 5 min) */
export declare const RECONCILE_WINDOW_MS: number;
/**
 * Reconciliation for orders that were in flight when the wallet stopped: the wallet's own history (SDK
 * `localHistory()`): a swap / withdrawal of the order's token and direction, started at most `windowMs` after the part
 * (and not before it), for the part's OWN amount (exits and withdrawals are rounded down under the privacy policy,
 * a sell may lose its relayer fee: 90-100 % of it), not already counted as a fill. Anything else (a manual trade an
 * hour later, another amount) is not this part: the order stays paused with outcome unknown.
 */
export declare function historyReconciler(history: () => Promise<{
    time: number;
    type: string;
    token: Address;
    tokenOut?: Address;
    amount?: string;
    hash: string;
}[]>, o?: {
    windowMs?: number;
}): (x: Order) => Promise<{
    hash: string;
} | null>;
/** one short line for a list row ("TP 0.0021 · SL 0.0012 · trail 15 %") */
export declare function describeOrder(x: Pick<Order, 'spec' | 'slots' | 'fillsDone'>, fmt?: {
    amount: (token: Address, v: bigint) => string;
    price: (p: number) => string;
}): string;
/** what the UI must say next to orders (they run on this device only) */
export declare const ORDERS_RUN_NOTE = "Orders run on this device only: their levels and schedules never leave it. They execute only while this wallet is running (browser open / tab open).";
export {};
