import { type Address, type Hex, type PublicClient } from 'viem';
/** Uniswap on Elysium mainnet (developers.uniswap.org deployments + Uniswap/sdks#782) */
export declare const UNISWAP: {
    readonly universalRouter: "0xA13f7611115752DEB2B13813BDDE16A5073e4b45";
    readonly permit2: "0x000000000022D473030F116dDEE9F6B43aC78BA3";
    readonly v2Factory: "0xBbBcC62853a5fA27b93d6Bab3E6F7ce841E25Df2";
    readonly v2Router: "0xE783DE89a7F0408687f051e3E6D0BEb62719EbAd";
    readonly v3Factory: "0x1707327F626496A7b5b3872e7E4d2879Df7d7a9f";
    readonly v4PoolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1";
    readonly v4Quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5";
};
export declare const WHYPE_MAINNET: "0xbA876237B0F021A6c6D852d6c26E107997cC5E81";
export declare const USDC_MAINNET: "0xb47c4C8F73F009CC0C0d3f92B388d13E293F0B65";
export type Venue = 'montra' | 'uniswap-v2' | 'uniswap-v3' | 'kyberswap' | 'montra-2hop' | 'ramses-v3' | 'v4-2hop' | 'ramses-v4-2hop';
/** What the SwapAdapter needs to execute a leg (matches SwapAdapter.Order, minus the note fields) */
export interface RouteExecution {
    target: Address;
    callData: Hex;
    nativeIn: boolean;
    nativeOut: boolean;
    usePermit2: boolean;
    /**
     * Two-leg orders (montraRoutes.ts): leg 1 = target/callData (tokenIn -> mid), leg 2 = target2/callData2
     * (mid -> tokenOut); the adapter writes leg 1's exact output into callData2 at amountOffset2. Absent = single leg.
     */
    mid?: Address;
    target2?: Address;
    callData2?: Hex;
    amountOffset2?: bigint;
    /** leg 2 pays `mid` through Permit2 (Universal Router) instead of a plain approve */
    usePermit2Leg2?: boolean;
}
export interface Route {
    venue: Venue;
    description: string;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    amountOut: bigint;
    /** builds the call for the adapter; `recipient` must be the SwapAdapter */
    build(minOut: bigint, recipient: Address, deadline: bigint): RouteExecution;
    /**
     * quote this exact route again (same venue, pool / path and amount; usually one quoter call), null when it has no
     * output now. The QuoteBook re-quotes only the best route between full venue scans. Absent: no cheap re-quote.
     */
    requote?(): Promise<Route | null>;
}
/**
 * EIP-1167 clone of Montra's token master and quoted in HYPE? The Montra API lookup goes through our quote proxy
 * when `o.quoteProxyUrl` is set (services/bridge-keeper `/v1/swap/montra/tokens/:address`, privacy audit #4), with
 * the SDK's transport hook `o.fetchImpl`; else to Montra directly.
 */
export declare function isMontraHypeLaunch(client: PublicClient, token: Address, o?: {
    quoteProxyUrl?: string;
    fetchImpl?: typeof fetch;
    api?: boolean;
}): Promise<boolean>;
/**
 * Best exact-input route between two ERC-20s for the SwapAdapter. Venues:
 *  - Montra LaunchRouter for HYPE-quoted Montra launches (WHYPE side becomes native HYPE)
 *  - Uniswap v2 (direct, or via WHYPE) and v3 (all fee tiers, direct or via WHYPE) through the Universal Router
 * `v3Quoter`: deployed SottoV3Quoter (Elysium's official QuoterV2 address is not published).
 */
export declare function findBestRoute(opts: {
    client: PublicClient;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    v3Quoter?: Address;
    whype?: Address;
    /** quote the Montra-via-quote-token and Ramses v3 routes (default: on Elysium mainnet, chain 99901) */
    montraTwoHop?: boolean;
    /** Montra API lookups through our quote proxy (see isMontraHypeLaunch) */
    quoteProxyUrl?: string;
    fetchImpl?: typeof fetch;
    /** false: no Montra API lookup (a clone of the token master is quoted on its HYPE pool; a revert = no route) */
    montraApi?: boolean;
}): Promise<Route[]>;
