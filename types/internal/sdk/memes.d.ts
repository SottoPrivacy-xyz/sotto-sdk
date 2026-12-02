/**
 * Meme terminal data (/meme page): New / Trending / Graduated lists, holder distribution (bubble-map input) and
 * early-buyer ("bundle") analysis for any token.
 *
 * Sources: Montra's public API for lists and token stats, the Elysium explorer's Etherscan-compatible API for
 * holders and first transfers. The indexer serves all of it with caching (`/v1/memes…`); these functions are the
 * same logic and also work in the browser if the sources allow it.
 */
import { type Address } from 'viem';
export declare const EXPLORER_API = "https://elysium.kinetiq.xyz/api";
/** Uniswap v4 PoolManager on Elysium: holds the liquidity of every Montra launch */
export declare const POOL_MANAGER: "0xe2e105d3f7209a9da11f83ccf3e7398a753823f1";
export type MemeList = 'new' | 'trending' | 'graduated';
export interface MemeToken {
    address: Address;
    name: string;
    symbol: string;
    imageUrl: string | null;
    creator: Address | null;
    quoteSymbol: string;
    /** HYPE-, KNTQ- and MONTRA-quoted launches can be traded privately (the latter two through montraRoutes.ts) */
    privateBuy: boolean;
    priceUsd: number | null;
    marketCapUsd: number | null;
    volume24hUsd: number | null;
    volume1hUsd: number | null;
    change24hPct: number | null;
    holders: number;
    traders1h: number;
    swaps: number;
    launchedAt: number;
    lastTradeAt: number | null;
    /** Montra pool fee in % (anti-snipe can be higher right after launch) */
    feePct: number;
    stage: 'new' | 'graduated' | string;
    /** progress to graduation, 0-100 */
    progressPct: number;
    liquiditySealed: boolean;
    trend: number | null;
}
export declare function normalizeMontraToken(t: any): MemeToken;
/** One page of a Montra list (24 per page) */
export declare function memeList(list: MemeList, page?: number, o?: {
    api?: string;
    fetch?: typeof fetch;
}): Promise<{
    tokens: MemeToken[];
    total: number;
    page: number;
    pages: number;
}>;
/** Montra details for one token (null if Montra does not know it) */
export declare function memeDetails(token: Address, o?: {
    api?: string;
    fetch?: typeof fetch;
}): Promise<{
    supply: bigint;
    burned: bigint;
    launchBlock: number | null;
    buys: number | null;
    sells: number | null;
    description: string;
    address: Address;
    name: string;
    symbol: string;
    imageUrl: string | null;
    creator: Address | null;
    quoteSymbol: string;
    /** HYPE-, KNTQ- and MONTRA-quoted launches can be traded privately (the latter two through montraRoutes.ts) */
    privateBuy: boolean;
    priceUsd: number | null;
    marketCapUsd: number | null;
    volume24hUsd: number | null;
    volume1hUsd: number | null;
    change24hPct: number | null;
    holders: number;
    traders1h: number;
    swaps: number;
    launchedAt: number;
    lastTradeAt: number | null;
    /** Montra pool fee in % (anti-snipe can be higher right after launch) */
    feePct: number;
    stage: "new" | "graduated" | string;
    /** progress to graduation, 0-100 */
    progressPct: number;
    liquiditySealed: boolean;
    trend: number | null;
} | null>;
/**
 * `fn` over `items` with at most `limit` calls in flight, results in input order. The meme detail page made up to
 * ~75 explorer / RPC calls one after another (40-57 s on a cold load, live 2026-12-01); bounded parallelism keeps the
 * explorer and RPC load the same per token but cuts the wall time to a few round trips.
 */
export declare function mapLimit<T, R>(items: readonly T[], limit: number, fn: (x: T, i: number) => Promise<R>): Promise<R[]>;
/** in-flight calls per meme lookup step (explorer API + RPC) */
export declare const MEME_LOOKUP_CONCURRENCY = 6;
export type HolderLabel = 'liquidity' | 'burn' | 'creator' | 'sotto' | 'contract' | 'wallet';
export interface Holder {
    address: Address;
    balance: bigint;
    pct: number;
    label: HolderLabel;
}
/** Top holders with labels: the liquidity pool, burn addresses, the creator, Sotto pools, other contracts */
export declare function topHolders(token: Address, supply: bigint, o?: {
    top?: number;
    creator?: Address | null;
    sottoPools?: string[];
    isContract?: (a: Address) => Promise<boolean>;
    explorer?: string;
    fetch?: typeof fetch;
}): Promise<Holder[]>;
export interface EarlyBuyer {
    address: Address;
    bought: bigint;
    block: number;
    secondsAfterLaunch: number;
}
/**
 * Wallets that bought from the pool in the first `windowSeconds` after launch (snipers / bundled launches).
 * Uses the first `maxTransfers` transfers of the token, oldest first.
 */
export declare function earlyBuyers(token: Address, o?: {
    windowSeconds?: number;
    maxTransfers?: number;
    explorer?: string;
    fetch?: typeof fetch;
}): Promise<{
    launchTime: number | null;
    launchBlock: number | null;
    buyers: EarlyBuyer[];
}>;
export interface FundingLink {
    address: Address;
    funder: Address | null;
    kind: 'direct' | 'self-bridged' | 'unknown';
    time: number | null;
}
export interface HolderCluster {
    funder: Address;
    members: Address[];
    pct: number;
}
/** First incoming HYPE transfer of `address` (its funding source) */
export declare function fundingSource(address: Address, o?: {
    explorer?: string;
    fetch?: typeof fetch;
}): Promise<FundingLink>;
/**
 * Links between top holders for the bubble map: each wallet's funding source, clusters of wallets funded by the same
 * address (bundles split over many wallets), and wallets funded by another holder. Busy funders (exchanges, bridges,
 * distributors: nonce above `hubNonce`) are not treated as a common owner.
 */
export declare function holderLinks(holders: {
    address: Address;
    pct: number;
    label: HolderLabel;
}[], o?: {
    explorer?: string;
    fetch?: typeof fetch;
    nonceOf?: (a: Address) => Promise<number>;
    hubNonce?: number;
    cache?: Map<string, FundingLink>;
}): Promise<{
    links: FundingLink[];
    clusters: HolderCluster[];
    hubs: `0x${string}`[];
}>;
export interface MemeRisk {
    token: Address;
    supply: string;
    topHolders: (Omit<Holder, 'balance'> & {
        balance: string;
    })[];
    /** share of supply held by the 10 largest wallets (liquidity, burn and Sotto pools excluded) */
    top10WalletsPct: number;
    creatorPct: number;
    earlyBuyers: {
        count: number;
        boughtPct: number;
        stillHeldPct: number;
        windowSeconds: number;
    };
    /** bubble-map links (only when requested with `links: true`) */
    links?: Awaited<ReturnType<typeof holderLinks>>;
    flags: {
        code: 'CONCENTRATED' | 'BUNDLED' | 'CREATOR_HOLDS' | 'SNIPED' | 'CLUSTER';
        message: string;
    }[];
}
/** Bubble-map + bundle summary for the terminal */
export declare function memeRisk(token: Address, supply: bigint, o?: {
    creator?: Address | null;
    sottoPools?: string[];
    isContract?: (a: Address) => Promise<boolean>;
    balanceOf?: (holder: Address) => Promise<bigint>;
    windowSeconds?: number;
    explorer?: string;
    fetch?: typeof fetch;
    links?: boolean;
    nonceOf?: (a: Address) => Promise<number>;
    linkCache?: Map<string, FundingLink>;
}): Promise<MemeRisk>;
