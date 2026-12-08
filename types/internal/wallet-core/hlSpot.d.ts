/**
 * Hyperliquid SPOT from the private balance. Spot shares the perps one-time account (perps.ts, PERPS-A.md): one account
 * per session, funded privately from the pool, returned to it as USDC. Standard account mode keeps the account's spot
 * and perps balances apart; USDC moves between them with `usdClassTransfer` (a spot buy pulls it from the perps
 * balance, a perps order pulls free spot USDC, a return gathers both), so the user sees one USDC balance.
 *
 * Swap into a spot token from the extension's swap screen, in the same stages as perps funding:
 *
 *   1. fund      (only when the trading account lacks USDC) a STANDARD funding (100 / 500 / 1,000 / 5,000 USDC) of the
 *                one-time Hyperliquid account from the private balance: PerpsService.fundQuote / fund (vault -> perps
 *                bridge -> Relay -> HyperCore). Odd sizes are never used: they would make the funding stand out.
 *   2. buy       a market spot order for the USD amount: PerpsService.orderPreview / confirmOrder. The service moves the
 *                USDC it needs from the perps balance to the spot balance first (usdClassTransfer, standard account
 *                mode), so no separate step is needed.
 *
 * The site's spot panel (Swap -> Hyperliquid spot) goes through Sotto Connect instead: sotto_perpsFund, then
 * sotto_perpsOrder on a spot coin (PerpsService.spotOrder: spot-only checks, sells sized in tokens and capped at the
 * free balance), sotto_perpsCancel, sotto_perpsWithdraw ({ all: true } sells every spot token and returns the USDC).
 *
 * The account is public on Hyperliquid (PERPS_PUBLIC_NOTE); what is bought stays on that account until it is sold
 * and returned with "Withdraw to private balance". Pure logic here (test/hlSpot.test.ts); the services run the steps.
 */
import { type OrderRequest } from './perps.js';
export interface HlSpotStatusLike {
    available?: boolean;
    funding: {
        ok: boolean;
        reason?: string;
    };
    nominals: string[];
    active: {
        index: number;
        address: string;
        headroom: string;
    } | null;
    summary?: {
        perps?: {
            dex: string;
            withdrawable: number;
        }[];
        spot?: {
            coin: string;
            total: number;
            hold: number;
        }[];
    } | null;
}
export type HlSpotStep = {
    kind: 'fund';
    amount: string;
    newAccount: boolean;
} | {
    kind: 'buy';
    coin: string;
    usd: number;
};
export type HlSpotPlan = {
    ok: true;
    steps: HlSpotStep[];
    freeUsdc: number;
    publicNote: string;
} | {
    ok: false;
    reason: string;
    freeUsdc: number;
    publicNote: string;
};
/** a sell up to this much above the free balance (a "max" typed in USD at a moving price) sells the whole balance */
export declare const SPOT_SELL_TOLERANCE = 0.01;
/** free USDC on the account: main perps withdrawable + spot USDC not on hold */
export declare function freeUsdc(st: HlSpotStatusLike): number;
export declare function planHlSpotBuy(st: HlSpotStatusLike, coin: string, usd: number): HlSpotPlan;
/**
 * A Hyperliquid spot coin id: `@<pair index>` (most pairs) or `BASE/QUOTE` (canonical pairs such as PURR/USDC). Perp
 * ids never contain `@` or `/` (main dex `BTC`, HIP-3 `xyz:TSLA`).
 */
export declare const isSpotCoin: (coin: string) => boolean;
export interface HlSpotBalanceRow {
    /** token name as Hyperliquid's spot clearinghouse names it ('USDC', 'HYPE', 'PURR', 'UBTC') */
    coin: string;
    total: number;
    /** on hold for resting sell orders (or buy orders, for USDC) */
    hold: number;
    /** total - hold */
    free: number;
    /** at the pair's mid price (USDC = 1) */
    usdValue: number;
    /** the coin id of the token's USDC market ('@107'), null when it has none (it cannot be sold here) */
    pair: string | null;
}
export interface HlSpotView {
    /** the one-time account (public on Hyperliquid), null before the first funding */
    account: string | null;
    /** USDC on the spot balance */
    usdc: {
        total: number;
        hold: number;
        free: number;
    };
    /** USDC free on the main perps balance (moved to spot when a buy needs it) */
    perpsWithdrawable: number;
    /** what a buy can spend: free spot USDC + free main perps USDC */
    buyingPower: number;
    /** non-USDC tokens, largest value first */
    tokens: HlSpotBalanceRow[];
    /** resting spot orders only */
    openOrders: {
        coin: string;
        oid: number;
        side: 'buy' | 'sell';
        limitPx: number;
        size: number;
        origSize: number;
        timestamp: number;
    }[];
    /** USD value of the spot tokens */
    tokensUsd: number;
    exposureUsd: number;
    notionalCapUsd: number;
}
interface SummaryLike {
    address?: string;
    perps?: {
        dex: string;
        withdrawable: number;
    }[];
    spot?: {
        coin: string;
        total: number;
        hold: number;
        usdValue: number;
    }[];
    openOrders?: {
        coin: string;
        oid: number;
        side: 'buy' | 'sell';
        limitPx: number;
        size: number;
        origSize?: number;
        timestamp: number;
        isTrigger?: boolean;
    }[];
    exposureUsd?: number;
}
/**
 * The spot side of an account summary (HlTrader.summary), for the spot panel. `pairOf(token)` names the token's USDC
 * market (HlMarkets.spotPairOf), `isSpot(coin)` tells spot orders from perps orders (default: the coin id's form).
 */
export declare function spotView(summary: SummaryLike | null | undefined, o: {
    account: string | null;
    notionalCapUsd: number;
    pairOf: (token: string) => string | undefined;
    isSpot?: (coin: string) => boolean;
}): HlSpotView;
/**
 * Check a spot order request before anything is signed: spot only, no leverage / TP / SL / reduce-only (perps terms),
 * and a sell no larger than the free token balance. A sell up to SPOT_SELL_TOLERANCE above it ("max" in USD at a price
 * that moved) sells exactly the free balance. Returns the request to place: sells are always sized in tokens.
 * `px` = the price a USD-sized sell is converted at (the limit price, or the current mid).
 */
export declare function checkSpotOrder(r: OrderRequest, m: {
    kind: 'perp' | 'spot';
    name: string;
    base?: string;
}, o: {
    freeBase: number;
    px?: number;
}): OrderRequest;
export {};
