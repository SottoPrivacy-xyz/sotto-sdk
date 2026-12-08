import { type Address, type Hex, type PublicClient } from 'viem';
import type { Route, RouteExecution } from '../uniswap.js';
/**
 * Uniswap v4 launch pools traded through the Universal Router (command V4_SWAP).
 *
 * Most launchpads on Elysium (Ascend, Volta, ElysPump v3, BOXA v2, ...) do not run a separate bonding-curve contract:
 * a launch is a one-sided Uniswap v4 pool on the official PoolManager whose hook is the launchpad (it owns the
 * liquidity and charges the launch's fees). From the first block such a pool trades through any v4 router, so the
 * SwapAdapter reaches it through the Universal Router, which is already a whitelisted target: no launchpad contract is
 * ever whitelisted, approved or called directly, and the hook only sees the router as the swap sender.
 *
 * Quotes are on-chain (`V4Quoter.quoteExactInputSingle`, eth_call), recognition is on-chain (`PoolManager.extsload` of
 * the pool's slot0 for the launchpad's pool key): no HTTP at click.
 */
export declare const V4: {
    readonly poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1";
    readonly quoter: "0x379F556c5a748BD7Cc9baF0F7A344094Ac1814f5";
    /**
     * Universal Router 2.1.2 (the one uniswap.ts uses; already a whitelisted adapter target). Both URs on Elysium
     * (also 2.2.0 at 0x1B341FDD55d56F8E08409A2C25DDFad93Eb03C1a) are wired to the PoolManager above and decode
     * ExactInputSingleParams WITH the per-hop `minHopPriceX36` field; checked on a mainnet fork for both
     * (scripts/launchpads-fork.ts, UR=... to switch). An encoding without that field only "works" by accident on pools
     * whose currency0 is native HYPE, so never drop it.
     */
    readonly universalRouter: "0xA13f7611115752DEB2B13813BDDE16A5073e4b45";
};
export declare const NATIVE_HYPE: Address;
export interface V4PoolKey {
    currency0: Address;
    currency1: Address;
    fee: number;
    tickSpacing: number;
    hooks: Address;
}
export declare const V4_SWAP = 16;
export declare const SWAP_EXACT_IN_SINGLE = 6;
export declare const SETTLE_ALL = 12;
export declare const TAKE = 14;
/** v4 sorts currencies by address; native HYPE (address 0) is always currency0 */
export declare function sortedKey(a: Address, b: Address, fee: number, tickSpacing: number, hooks: Address): V4PoolKey;
export declare function poolId(key: V4PoolKey): Hex;
/** storage slot of the pool's slot0 (sqrtPriceX96 in the low 160 bits, 0 = not initialized) */
export declare function slot0Slot(id: Hex): Hex;
export declare function isInitialized(client: PublicClient, key: V4PoolKey, poolManager?: Address): Promise<boolean>;
/**
 * Where the V4Quoter runtime code patched for another PoolManager is injected (eth_call state override, never
 * deployed). Launchpads running their own PoolManager (ElysPump / Nectar, LaunchCraft) have no quoter of their own;
 * the official V4Quoter's only PoolManager reference is its immutable `poolManager`, so its code with that address
 * replaced quotes the other PoolManager exactly like the official one (checked on mainnet, 2026-12-02).
 */
export declare const PATCHED_QUOTER_ADDRESS: Address;
/** the official V4Quoter's runtime code with `poolManager` in place of the official PoolManager (one getCode, cached) */
export declare function patchedQuoterCode(client: PublicClient, poolManager: Address): Promise<Hex>;
/** quote options for pools outside the official PoolManager or whose hook reads hookData */
export interface V4QuoteOptions {
    /** PoolManager of the pool (default: the official one; another one is quoted through the patched quoter) */
    poolManager?: Address;
    hookData?: Hex;
}
/** exact-input quote, 0 when the pool reverts (anti-snipe cap, paused launch, no liquidity, ...) */
export declare function quoteExactIn(client: PublicClient, key: V4PoolKey, zeroForOne: boolean, amountIn: bigint, quoter?: Address, opts?: V4QuoteOptions): Promise<bigint>;
/**
 * Universal Router `execute` for one exact-input swap in `key`:
 *   SWAP_EXACT_IN_SINGLE(amountIn, amountOutMinimum = minOut) -> SETTLE_ALL(input, max = amountIn) -> TAKE(output, recipient, all)
 * ERC-20 input is paid by the caller through Permit2 (the SwapAdapter's usePermit2 path); native HYPE input is paid from
 * the call's value. The router ends the call holding nothing: the whole input is settled, the whole output taken.
 */
export declare function v4SwapCall(key: V4PoolKey, zeroForOne: boolean, amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint): Hex;
/** the SwapAdapter execution for a launch-pool swap (`recipient` must be the adapter) */
export declare function v4Execution(key: V4PoolKey, zeroForOne: boolean, amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint, router?: Address): RouteExecution;
/** Launchpad whose launches are Uniswap v4 pools on the official PoolManager, all with one (fee, tickSpacing, hook) shape */
export interface V4Launchpad {
    id: string;
    name: string;
    url: string;
    /** every launch pool uses one of these hooks (current first) */
    hooks: Address[];
    /** pool fee field (0x800000 = dynamic fee set by the hook) */
    fee: number;
    tickSpacing: number;
    /** pair assets the launchpad allows; NATIVE_HYPE = native HYPE */
    quotes: Address[];
    /** PoolManager of the launch pools (default: the official one, V4.poolManager) */
    poolManager?: Address;
    /** Universal Router bound to that PoolManager = the adapter target (default: V4.universalRouter, whitelisted) */
    router?: Address;
}
export interface LaunchPool {
    launchpad: V4Launchpad;
    key: V4PoolKey;
    token: Address;
    quote: Address;
}
/**
 * The launch pools of `token` on `lp` paired with any of `quotes` (on-chain: one extsload per candidate key).
 * Recognition is by pool key, which commits to the launchpad's hook address.
 */
export declare function findLaunchPools(client: PublicClient, lp: V4Launchpad, token: Address, quotes?: Address[]): Promise<LaunchPool[]>;
/** how long "this token has no launch pool" is remembered (found pools: DISCOVERY_TTL_MS) */
export declare const NO_POOL_TTL_MS = 3000;
/**
 * Exact-input routes between `tokenIn` and `tokenOut` through `lp`'s launch pools. WHYPE on our side also matches pools
 * paired with native HYPE (the adapter unwraps / wraps: nativeIn / nativeOut).
 */
export declare function launchpadRoutes(opts: {
    client: PublicClient;
    launchpad: V4Launchpad;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype: Address;
}): Promise<Route[]>;
