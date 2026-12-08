import { type Address } from 'viem';
import type { Route } from './uniswap.js';
/**
 * Independent price check of the route a swap / ticket order is about to be proved or signed for
 * (security review 3, M-3).
 *
 * Wallets read every route quote through ONE operator server (the keeper's quote proxy, privacy audit #4), so that
 * server, its RPC key or its upstream could understate every venue's `amountOut`; `minOut` would follow and the swap
 * could be sandwiched. Before calldata is built for a route, its `amountOut` is compared with a lower bound computed
 * from a SECOND, independent source: the wallet's own Elysium RPC (the public Kinetiq RPC by default, or the RPC the
 * user chose), which the keeper does not control.
 *
 * Privacy: the independent reads never carry the user's amount. They quote the pair's on-chain venues at a FIXED
 * ladder of reference amounts (the same for every user and every trade size: 0.025 · 4^k HYPE, 1 · 4^k USDC; other
 * input tokens use the outputs of the WHYPE ladder), so the RPC learns that someone looks at this pair, as with a
 * pool-state read, but nothing about how much or for whom. No recipient, no adapter, no note data.
 *
 * Bound: an AMM venue's exact-input output out(a) is increasing and concave in a, with out(0) = 0. For a between two
 * ladder points a1 < a < a2 the chord is below the curve: out(a) >= out(a1) + (out(a2) - out(a1)) (a - a1) / (a2 - a1);
 * below the first point the chord from the origin; above the last point out(a) >= out(last). The bound is taken per
 * venue (concavity holds per venue, not for their maximum) and the best venue's bound is used: the selected route
 * of an honest quote is the best one, so it is at least that bound. The check refuses when
 *   route.amountOut < bound · (1 − tolerance),  tolerance = max(slippage / 2, 0.5 %)
 * after re-reading the ladder once if the cached one was not fresh, so a price that just moved is not refused.
 * A pair with no independently quotable venue (e.g. KyberSwap-only) is refused by default (`unverified: 'refuse'`).
 */
export declare class PriceCheckError extends Error {
    readonly detail: {
        quoted: bigint;
        bound: bigint;
        toleranceBps: number;
        reason: 'diverged' | 'unverified' | 'unavailable';
    };
    readonly code = "PRICE_CHECK";
    constructor(message: string, detail: {
        quoted: bigint;
        bound: bigint;
        toleranceBps: number;
        reason: 'diverged' | 'unverified' | 'unavailable';
    });
}
export declare const isPriceCheckError: (e: unknown) => e is PriceCheckError;
/** quotes of every independently quotable venue at one amount: venue key -> amountOut (0 / missing = no route) */
export type VenueQuotes = Map<string, bigint>;
export interface PriceGuardOptions {
    /** on-chain venues of the pair at `amountIn` (net of the adapter fee, like Route.amountIn), from the independent client */
    quote: (tokenIn: Address, tokenOut: Address, amountIn: bigint) => Promise<VenueQuotes>;
    whype: Address;
    usdc?: Address;
    /** ladder of reference amounts for tokenIn = WHYPE (default 0.025 · 4^k HYPE, k = 0..8) */
    hypeLadder?: bigint[];
    /** ladder for tokenIn = USDC (default 1 · 4^k USDC with 6 decimals, k = 0..8) */
    usdcLadder?: bigint[];
    /** how long a ladder reading is reused (default 30 s); older readings are re-read before a refusal */
    ttlMs?: number;
    /** readings younger than this are not re-read on a mismatch (default 2 s) */
    freshMs?: number;
    /** minimum tolerance in bps (default 50) */
    minToleranceBps?: number;
    /** a pair without any independently quotable venue: refuse (default) or let it through */
    unverified?: 'refuse' | 'allow';
    now?: () => number;
}
type Curve = {
    venues: Map<string, {
        a: bigint;
        out: bigint;
    }[]>;
    at: number;
};
/** lower bound of out(a) for one venue from its points (sorted by a, out > 0), by concavity + monotonicity */
export declare function concaveLowerBound(points: {
    a: bigint;
    out: bigint;
}[], a: bigint): bigint;
export declare class PriceGuard {
    private readonly cache;
    private readonly inflight;
    private readonly o;
    constructor(o: PriceGuardOptions);
    toleranceBps(slippageBps: number): number;
    /** the ladder of reference amounts for tokenIn (never derived from the user's amount) */
    private ladderOf;
    private read;
    /** the pair's ladder reading (cached for ttlMs; one read at a time per pair) */
    curve(tokenIn: Address, tokenOut: Address, maxAgeMs?: number): Promise<Curve>;
    /** warm the pair's reading in the background (quote book / quick trades watch a pair) */
    prefetch(tokenIn: Address, tokenOut: Address): void;
    /** the independent lower bound of what `amountIn` (net) of tokenIn should give (0 = no venue) */
    static bound(c: Curve, amountIn: bigint): bigint;
    /** throws PriceCheckError unless `route.amountOut` is within tolerance of the independent bound */
    check(route: Route, slippageBps: number): Promise<{
        bound: bigint;
        toleranceBps: number;
    }>;
}
/** x rounded down to 2 significant decimal digits (ladder points that do not echo exact on-chain amounts) */
export declare function roundSig(x: bigint, digits?: number): bigint;
export {};
