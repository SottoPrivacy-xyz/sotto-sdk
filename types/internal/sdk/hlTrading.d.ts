/**
 * Trading from a funded one-time HyperCore account ("variant A", docs/TRADING-A.md).
 *
 * Every user trades from their OWN one-time Hyperliquid account (a secp256k1 key derived from the Sotto spending key,
 * see hlAccounts.ts), funded privately from the vault by the money path. Hyperliquid margins, liquidates and covers
 * shortfalls itself; Sotto holds no pooled risk. Every action is signed on the device with that account's key (no
 * agent / API wallet), and every request goes to Hyperliquid through our stateless proxy (services/hl-proxy), so
 * Hyperliquid never sees the user's IP.
 *
 *   const hl = new HyperliquidClient({ api: 'https://hl-proxy.example' })        // proxy URL = API base
 *   const markets = await loadMarkets(hl)                                          // main perps + HIP-3 + spot
 *   markets.liquid()                                                               // what the UI lists
 *   const t = new HlTrader({ client: hl, account, markets, builder: { address: BUILDER } })
 *   await t.setup()                                                                // standard mode + builder fee
 *   await t.order({ coin: 'ETH', side: 'buy', size: 0.01, type: 'market', tp: { triggerPx: 4000 } })
 *   await t.summary()                                                              // positions, margin, PnL, orders
 *
 * Our fee is a Hyperliquid builder code: `builder: { b, f }` on every order (f in tenths of a basis point, 25 = 0.025 %),
 * approved once per account with approveBuilderFee. Every order is checked against the per-account notional cap.
 */
import type { Address, Hex } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import { HyperliquidClient, type HlUserSignedType, type Tif } from './hyperliquid.js';
export * from './hlAssetPins.js';
export declare const HL_TRADING: {
    /** our fee: 0.025 % of notional = 2.5 bp = 25 tenths of a basis point (owner decision) */
    readonly builderFeeTenthsBps: 25;
    /** Hyperliquid's caps on builder fees (docs: builder codes): 0.1 % on perps, 1 % on spot, in tenths of a bp */
    readonly builderFeeCapTenthsBps: {
        readonly perp: 100;
        readonly spot: 1000;
    };
    /** per-account notional cap at launch (owner decision); orders that would exceed it are refused */
    readonly notionalCapUsd: 5000;
    /** default slippage bound of market orders and market triggers (the official SDK uses 5 %) */
    readonly slippage: 0.05;
    /**
     * market orders are refused when the mid they are priced from is further than this from the market's markPx or
     * oraclePx (read fresh from metaAndAssetCtxs): a proxy that lies about one of them is caught by the other (M-6)
     */
    readonly maxPriceDeviation: 0.05;
    /** Hyperliquid's minimum order value (orders below are rejected by the exchange) */
    readonly minOrderUsd: 10;
    /** default "liquid" thresholds (OWNER DECISION pending, see docs/TRADING-A.md) */
    readonly liquidity: {
        readonly perpMinDayVolumeUsd: 1000000;
        readonly perpMinOpenInterestUsd: 250000;
        readonly spotMinDayVolumeUsd: 250000;
    };
    /** collateral the UI trades with: USDC only (only USDC leaves Hyperliquid, owner decision) */
    readonly collateral: readonly ["USDC"];
    readonly maxPxDecimals: {
        readonly perp: 6;
        readonly spot: 8;
    };
    readonly spotAssetOffset: 10000;
    readonly hip3AssetOffset: 100000;
    readonly hip3DexStride: 10000;
};
/** "0.025%" for 25 tenths of a bp (the maxFeeRate string of approveBuilderFee) */
export declare const builderFeeRate: (tenthsBps: number) => string;
/** "0.025%" -> 25 */
export declare const parseBuilderFeeRate: (rate: string) => number;
export interface BuilderConfig {
    /** the builder address that receives the fee (OWNER DECISION: must hold >= 100 USDC perps value, standard mode) */
    address: Address;
    /** fee in tenths of a basis point, default 25 (0.025 %) */
    feeTenthsBps?: number;
}
export type MarketKind = 'perp' | 'spot';
/** 'cross' = cross or isolated allowed; 'noCross' and 'strictIsolated' = isolated only (strict: margin cannot be removed) */
export type MarginMode = 'cross' | 'noCross' | 'strictIsolated';
export interface HlMarket {
    kind: MarketKind;
    /** perp dex: '' = Hyperliquid's own (validator-operated) perps, 'xyz' etc. = HIP-3 builder-deployed dex; '' for spot */
    dex: string;
    /** Hyperliquid's coin id (info requests, WebSocket, fills): 'BTC', 'xyz:TSLA', 'PURR/USDC', '@107' */
    coin: string;
    /** display name: 'BTC', 'TSLA', 'HYPE/USDC' */
    name: string;
    /** the `a` / `asset` of exchange actions */
    assetId: number;
    szDecimals: number;
    /** max price decimals = (6 perps | 8 spot) - szDecimals */
    pxDecimals: number;
    /** 1 for spot */
    maxLeverage: number;
    marginMode: MarginMode;
    isolatedOnly: boolean;
    delisted: boolean;
    /** perps: the dex's collateral token; spot: the quote token */
    collateral: string;
    /** spot only */
    base?: string;
    baseTokenId?: Hex;
    quoteTokenId?: Hex;
    markPx: number;
    midPx: number | null;
    prevDayPx: number;
    dayVolumeUsd: number;
    /** perps: open interest in USD at the mark price; spot: 0 */
    openInterestUsd: number;
    /** perps: current hourly funding rate; spot: 0 */
    funding: number;
    /** HIP-3 growth mode (reduced fees) */
    growthMode?: boolean;
}
export interface HlDex {
    /** '' = main */
    name: string;
    /** position in perpDexs (0 = main) */
    index: number;
    collateral: string;
    collateralTokenId?: Hex;
}
export declare const spotAssetId: (spotIndex: number) => number;
/** asset id of a perp: main dex = index in meta; HIP-3 dex i = 100000 + i * 10000 + index in that dex's meta */
export declare const perpAssetId: (dexIndex: number, indexInMeta: number) => number;
interface SpotToken {
    name: string;
    szDecimals: number;
    index: number;
    tokenId: Hex;
    isCanonical?: boolean;
}
/** Parse one perp dex's `metaAndAssetCtxs` answer (perp ctxs are aligned with the universe) */
export declare function parsePerpMarkets(meta: any, ctxs: any[], dex: HlDex): HlMarket[];
/** Parse `spotMetaAndAssetCtxs` (spot ctxs carry their `coin`; they are joined by it) */
export declare function parseSpotMarkets(spotMeta: any, ctxs: any[]): HlMarket[];
export interface LiquidityFilter {
    perpMinDayVolumeUsd?: number;
    perpMinOpenInterestUsd?: number;
    spotMinDayVolumeUsd?: number;
    kinds?: MarketKind[];
    /** perp dexes to include ('' = main); default all */
    dexes?: string[];
    /** accepted collateral / quote tokens, default ['USDC'] */
    collateral?: string[];
}
/** Markets worth listing: not delisted, USDC collateral/quote, 24h volume (and perps: open interest) above thresholds */
export declare function filterLiquid(markets: HlMarket[], f?: LiquidityFilter): HlMarket[];
export declare class HlMarkets {
    readonly list: HlMarket[];
    readonly dexes: HlDex[];
    readonly spotTokens: SpotToken[];
    private byCoin;
    private byName;
    private byAsset;
    readonly loadedAt: number;
    constructor(list: HlMarket[], dexes: HlDex[], spotTokens?: SpotToken[]);
    /** by coin id ('BTC', 'xyz:TSLA', '@107') or display name ('HYPE/USDC'); throws if unknown */
    get(coinOrName: string): HlMarket;
    find(coinOrName: string): HlMarket | undefined;
    asset(assetId: number): HlMarket | undefined;
    dex(name: string): HlDex | undefined;
    /** spot token by name (e.g. 'USDC') */
    token(name: string): SpotToken | undefined;
    /** the USDC spot pair of a base token (to sell spot balances back to USDC) */
    spotPairOf(base: string, quote?: string): HlMarket | undefined;
    liquid(f?: LiquidityFilter): HlMarket[];
}
export interface LoadMarketsOptions {
    /** HIP-3 dexes to load: 'all' (default) or names; the main dex and spot are always loaded */
    dexes?: 'all' | string[];
    /** include HIP-3 dexes whose collateral is not USDC (default false: only USDC leaves Hyperliquid) */
    nonUsdcDexes?: boolean;
    /**
     * the previous load: a coin whose asset id changed since then is refused (asset ids are append-only on Hyperliquid).
     * The shipped pins (hlAssetPins.ts, per network) are always checked.
     */
    previous?: HlMarkets;
}
/** All markets: main perps + HIP-3 dexes + spot, with 24h volume / open interest for the liquidity filter */
export declare function loadMarkets(client: HyperliquidClient, o?: LoadMarketsOptions): Promise<HlMarkets>;
/**
 * A valid order price: at most 5 significant figures and at most pxDecimals decimals; integers are always valid.
 * Rounds to nearest; throws if the price would round to 0.
 */
export declare function tickPrice(px: number, m: Pick<HlMarket, 'pxDecimals'>): string;
/** true if `px` (wire string or number) follows the tick rules of `m` */
export declare function isValidPrice(px: string | number, m: Pick<HlMarket, 'pxDecimals'>): boolean;
/** Size in base units rounded to the market's szDecimals; 'down' (default) never exceeds the requested size */
export declare function lotSize(sz: number | string, szDecimals: number, mode?: 'down' | 'nearest'): string;
/** USD amount string for transfers: floored to 6 decimals (USDC on perps), trailing zeros removed */
export declare function usdAmount(x: number | string): string;
export type OrderTypeWire = {
    limit: {
        tif: Tif;
    };
} | {
    trigger: {
        isMarket: boolean;
        triggerPx: string;
        tpsl: 'tp' | 'sl';
    };
};
export interface OrderWire {
    a: number;
    b: boolean;
    p: string;
    s: string;
    r: boolean;
    t: OrderTypeWire;
    c?: Hex;
}
export type Grouping = 'na' | 'normalTpsl' | 'positionTpsl';
export declare function orderWire(o: {
    assetId: number;
    isBuy: boolean;
    price: string;
    size: string;
    reduceOnly: boolean;
    type: OrderTypeWire;
    cloid?: Hex;
}): OrderWire;
export declare function orderAction(orders: OrderWire[], grouping?: Grouping, builder?: {
    b: Address;
    f: number;
} | null): {
    type: "order";
    orders: OrderWire[];
    grouping: Grouping;
    builder?: {
        b: Address;
        f: number;
    };
};
/** random client order id (16 bytes) */
export declare function newCloid(): Hex;
export type OrderStatus = {
    status: 'resting';
    oid: number;
    cloid?: Hex;
} | {
    status: 'filled';
    oid: number;
    totalSz: string;
    avgPx: string;
    cloid?: Hex;
} | {
    status: 'error';
    error: string;
} | {
    status: 'waiting';
    detail: string;
};
export declare function parseStatus(st: any): OrderStatus;
export declare class HlActionError extends Error {
    readonly response?: unknown | undefined;
    constructor(message: string, response?: unknown | undefined);
}
/** a market order's reference price is too far from Hyperliquid's mark / oracle price (or they could not be read) */
export declare class HlPriceCheckError extends Error {
    constructor(message: string);
}
/** the account data the notional cap is checked against is not plausible (negative, not finite, inconsistent) */
export declare class HlSummaryError extends Error {
    constructor(message: string);
}
export declare class NotionalCapError extends Error {
    readonly capUsd: number;
    readonly currentUsd: number;
    readonly addedUsd: number;
    constructor(capUsd: number, currentUsd: number, addedUsd: number);
}
export interface HlPosition {
    coin: string;
    dex: string;
    name: string;
    side: 'long' | 'short';
    /** absolute size in base units */
    size: number;
    /** signed size (negative = short) */
    szi: number;
    entryPx: number;
    positionValue: number;
    unrealizedPnl: number;
    returnOnEquity: number;
    liquidationPx: number | null;
    leverage: number;
    leverageType: 'cross' | 'isolated';
    marginUsed: number;
    /** funding received (+) / paid (-) since the position opened */
    fundingSinceOpen: number;
    maxLeverage: number;
}
export interface HlPerpBalance {
    dex: string;
    accountValue: number;
    marginUsed: number;
    withdrawable: number;
    notional: number;
    maintenanceMargin: number;
    positions: HlPosition[];
}
export interface HlSpotBalance {
    coin: string;
    tokenIndex: number;
    total: number;
    hold: number;
    usdValue: number;
}
export interface HlOpenOrder {
    coin: string;
    dex: string;
    oid: number;
    cloid?: Hex;
    side: 'buy' | 'sell';
    limitPx: number;
    size: number;
    origSize: number;
    reduceOnly: boolean;
    orderType: string;
    tif: string | null;
    isTrigger: boolean;
    triggerPx: number | null;
    triggerCondition: string | null;
    isPositionTpsl: boolean;
    timestamp: number;
}
export interface HlAccountSummary {
    address: Address;
    perps: HlPerpBalance[];
    spot: HlSpotBalance[];
    openOrders: HlOpenOrder[];
    /** perps account value of all dexes + USD value of spot balances */
    accountValueUsd: number;
    /** sum of |position value| over all perp dexes */
    perpNotionalUsd: number;
    /** USD value of non-USDC spot balances */
    spotExposureUsd: number;
    /** perpNotionalUsd + spotExposureUsd + notional of open orders that could add exposure: what the cap applies to */
    exposureUsd: number;
    unrealizedPnl: number;
}
/**
 * Plausibility of the account data the notional cap is computed from (M-6: it comes through our proxy). Throws
 * HlSummaryError when a number is not finite, an amount that cannot be negative is, the fields contradict each other
 * (|szi| vs size, side vs sign, dex notional vs its positions, hold > total, withdrawable > account value, exposure
 * below positions + spot) or a position / spot balance is valued at a price off by more than 2x from the market's
 * mark price (when `markets` knows it). Values within normal rounding pass.
 */
export declare function assertSaneSummary(s: HlAccountSummary, markets?: HlMarkets): void;
export interface TriggerInput {
    triggerPx: number;
    /** limit price once triggered; omitted = market trigger (slippage bound from triggerPx) */
    limitPx?: number;
}
export interface OrderInput {
    /** coin id or display name */
    coin: string;
    side: 'buy' | 'sell';
    /** base units (rounded down to the lot) */
    size: number | string;
    /** default: 'limit' when `price` is given, else 'market' */
    type?: 'market' | 'limit';
    price?: number;
    /** limit orders: Gtc (default), Alo (post-only), Ioc */
    tif?: Tif;
    reduceOnly?: boolean;
    /** market orders: max distance from the mid, default 5 % */
    slippage?: number;
    cloid?: Hex;
    /** perps: take profit / stop loss children (reduce-only, opposite side, same size; grouping normalTpsl) */
    tp?: TriggerInput;
    sl?: TriggerInput;
    /** reference price for market orders (default: current mid) */
    refPx?: number;
}
export interface PlacedOrder {
    entry: OrderStatus;
    tp?: OrderStatus;
    sl?: OrderStatus;
    /** the signed action (for the activity log; contains no secret) */
    action: unknown;
    nonce: number;
}
export interface HlTraderOptions {
    client: HyperliquidClient;
    /** the one-time account (signs everything locally; never an agent key) */
    account: PrivateKeyAccount;
    markets: HlMarkets;
    /** our builder code, or null for no fee (tests, owner choice). Required so a missing fee is never silent. */
    builder: BuilderConfig | null;
    /** per-account notional cap in USD, default 5000; Infinity disables */
    notionalCapUsd?: number;
    slippage?: number;
    minOrderUsd?: number;
    /** largest distance of a market order's reference price from markPx / oraclePx, default 5 %; Infinity disables */
    maxPriceDeviation?: number;
    /** HIP-3 dexes this account has used (persisted with its record, see hlAccounts.ts); reads query only these + main */
    dexes?: string[];
}
export declare class HlTrader {
    readonly client: HyperliquidClient;
    readonly account: PrivateKeyAccount;
    readonly markets: HlMarkets;
    readonly builder: {
        b: Address;
        f: number;
    } | null;
    readonly notionalCapUsd: number;
    readonly slippage: number;
    readonly minOrderUsd: number;
    readonly maxPriceDeviation: number;
    /** HIP-3 dexes in use (grows when the account trades or funds one) */
    readonly dexes: Set<string>;
    /** coin -> asset id as first seen by this trader: a later market list may not move a coin (M-6) */
    private readonly seenAssets;
    constructor(o: HlTraderOptions);
    get address(): Address;
    private get mainnet();
    /** sign an L1 action with the account key and send it; returns Hyperliquid's `response` (throws on status err) */
    sendL1(action: unknown, o?: {
        expiresAfter?: number;
    }): Promise<{
        response: any;
        nonce: number;
    }>;
    /** sign a user-signed action (EIP-712 HyperliquidTransaction:*) with the account key and send it */
    sendUserSigned(action: Record<string, unknown> & {
        type: HlUserSignedType;
    }): Promise<any>;
    private statuses;
    /** current account abstraction mode ('disabled' = standard: separate spot / perp / per-dex balances) */
    abstraction: () => Promise<string>;
    /** the max builder fee this account approved for our builder, tenths of a bp (0 = none) */
    approvedBuilderFee: () => Promise<number>;
    setAbstraction(abstraction?: 'disabled' | 'unifiedAccount' | 'portfolioMargin'): Promise<any>;
    approveBuilderFee(tenthsBps?: number): Promise<any>;
    /**
     * Make a freshly funded account ready: standard account mode (owner decision: separate perp / spot balances) and
     * the builder fee approval. Idempotent; each step is skipped when already done. Hyperliquid refuses actions from an
     * address that has never received funds, so call this after the money path funded the account.
     */
    setup(o?: {
        standardMode?: boolean;
    }): Promise<{
        abstraction: string;
        builderFeeTenthsBps: number;
        actions: string[];
    }>;
    /**
     * The market an action is signed for: by coin id or display name, checked against the shipped pins of this network
     * and against the asset id this trader first saw for the coin. Throws HlMarketPinError on any mismatch.
     */
    market(coinOrName: string): HlMarket;
    private verified;
    /** mid price of a market (allMids of its dex; spot coins are in the main dex's allMids) */
    mid(coinOrName: string): Promise<number>;
    /**
     * Fresh markPx / oraclePx of one market from metaAndAssetCtxs of its dex (spot: spotMetaAndAssetCtxs, no oracle).
     * Also re-reads the universe: the asset id must still name this coin, else HlMarketPinError.
     */
    assetContext(coinOrName: string): Promise<{
        coin: string;
        markPx: number;
        oraclePx: number | null;
        midPx: number | null;
    }>;
    /**
     * Refuse (HlPriceCheckError) a reference price further than `maxPriceDeviation` (5 %) from the market's fresh
     * markPx or oraclePx. Returns the context it checked against.
     */
    checkReferencePrice(coinOrName: string, px: number): Promise<{
        coin: string;
        markPx: number;
        oraclePx: number | null;
        midPx: number | null;
    }>;
    /** mid price checked against mark / oracle price (what market orders are priced from) */
    checkedMid(coinOrName: string): Promise<number>;
    /**
     * Place an order. Market = IOC limit at refPx ± slippage; limit = Gtc / Alo / Ioc at `price`; optional TP / SL
     * children (perps). Sizes are rounded down to the lot, prices to the tick. Refused before signing when below the
     * $10 minimum or when it would take the account over the notional cap (reduce-only orders are never capped), when
     * the market's asset id contradicts its pin, and (market orders) when refPx is more than 5 % from markPx / oraclePx.
     * Throws HlActionError when the entry order is rejected; TP / SL statuses are returned as they are.
     */
    order(i: OrderInput, o?: {
        summary?: HlAccountSummary;
        expiresAfter?: number;
    }): Promise<PlacedOrder>;
    private triggerWire;
    marketOpen(coin: string, side: 'buy' | 'sell', size: number | string, o?: {
        slippage?: number;
        tp?: TriggerInput;
        sl?: TriggerInput;
        cloid?: Hex;
    }): Promise<PlacedOrder>;
    limitOrder(coin: string, side: 'buy' | 'sell', size: number | string, price: number, o?: {
        tif?: Tif;
        reduceOnly?: boolean;
        tp?: TriggerInput;
        sl?: TriggerInput;
        cloid?: Hex;
    }): Promise<PlacedOrder>;
    /** Close a perp position (all of it, or `size`) with a reduce-only market order */
    closePosition(coin: string, o?: {
        size?: number;
        slippage?: number;
    }): Promise<PlacedOrder>;
    /** TP / SL on the whole current position (grouping positionTpsl: they follow the position size) */
    setPositionTpsl(coin: string, t: {
        tp?: TriggerInput;
        sl?: TriggerInput;
    }): Promise<OrderStatus[]>;
    cancel(coin: string, oid: number): Promise<OrderStatus[]>;
    cancelByCloid(coin: string, cloid: Hex): Promise<OrderStatus[]>;
    /** cancel every open order (incl. triggers) on all used dexes, or only of `coin`; null when there was none */
    cancelAll(coin?: string): Promise<OrderStatus[] | null>;
    /** Replace a resting order (by oid or cloid) with a new limit order (batchModify, as the official SDK) */
    modify(oidOrCloid: number | Hex, i: {
        coin: string;
        side: 'buy' | 'sell';
        size: number | string;
        price: number;
        tif?: Tif;
        reduceOnly?: boolean;
        cloid?: Hex;
    }): Promise<OrderStatus[]>;
    /** leverage + margin mode of one perp (integer 1..maxLeverage; isolated-only markets refuse cross) */
    setLeverage(coin: string, leverage: number, mode?: 'cross' | 'isolated'): Promise<any>;
    /** add (+) or remove (-) USD margin of an isolated position */
    updateIsolatedMargin(coin: string, usd: number): Promise<any>;
    /** dead man's switch: cancel all orders at `atMs` (>= now + 5 s; max 10 triggers a day); null removes it */
    scheduleCancel(atMs: number | null): Promise<any>;
    /** USDC between the spot and the main perp balance */
    usdClassTransfer(usd: number | string, toPerp: boolean): Promise<any>;
    /**
     * Move collateral between perp dexes of this account ('' = main, 'xyz' = HIP-3, 'spot'). In standard mode each HIP-3
     * dex has its own balance, so fund it before trading there. Token = the dex's collateral (USDC by default).
     */
    moveCollateral(fromDex: string, toDex: string, usd: number | string): Promise<any>;
    /** raw clearinghouseState of one perp dex */
    perpState: (dex?: string) => Promise<any>;
    spotState: () => Promise<{
        balances: {
            coin: string;
            token: number;
            total: string;
            hold: string;
            entryNtl?: string;
        }[];
    }>;
    perpBalance(dex?: string): Promise<HlPerpBalance>;
    spotBalances(mids?: Record<string, string>): Promise<HlSpotBalance[]>;
    /** all open orders incl. triggers on the main dex and the used HIP-3 dexes */
    openOrders(): Promise<HlOpenOrder[]>;
    /** everything the trading screen shows, in one call */
    summary(): Promise<HlAccountSummary>;
    positions(): Promise<HlPosition[]>;
    /** fills of this account (newest first; Hyperliquid returns at most 2000) */
    fills: (sinceMs?: number) => Promise<any[]>;
    /** funding payments since `sinceMs` */
    funding: (sinceMs: number, endMs?: number) => Promise<any[]>;
    orderStatus: (oidOrCloid: number | Hex) => Promise<any>;
    /** distance from the mark to the liquidation price per position; `warn` when closer than `warnPct` % */
    liquidationRisk(warnPct?: number): Promise<{
        coin: string;
        side: "long" | "short";
        mark: number;
        liquidationPx: number | null;
        distancePct: number | null;
        warn: boolean;
    }[]>;
    /**
     * Exposure after a new order: current |positions| + spot holdings + open orders that add exposure + the part of the
     * new order that adds exposure (an order against an existing position only adds what exceeds it). Throws
     * NotionalCapError above the cap. `replacingOid` = the order a modify replaces (not counted twice). The account
     * data is checked for plausibility first (assertSaneSummary): absurd data is refused, never trusted to pass the cap.
     */
    checkCap(m: HlMarket, isBuy: boolean, size: number, px: number, summary?: HlAccountSummary, replacingOid?: number): Promise<number>;
}
