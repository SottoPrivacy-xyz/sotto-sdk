/**
 * Two-hop routes into v4 launch pools paired with KNTQ or VOLTA (Ascend, Volta), one private transaction, no Kyber:
 *
 *  A. Universal Router only (venue 'v4-2hop', a normal single-leg order, no new adapter target):
 *       buy : HYPE -(bridge pool)-> KNTQ | VOLTA -(launch pool)-> launch      V4_SWAP SWAP_EXACT_IN with a 2-pool path
 *       sell: launch -(launch pool)-> KNTQ | VOLTA -(bridge pool)-> HYPE
 *     Bridge pools are v4 pools on the official PoolManager: native HYPE / KNTQ (no hook, 1%, ~3,750 swaps a day) and
 *     native HYPE / VOLTA (Volta's own pool). The adapter unwraps WHYPE for a buy (nativeIn) and wraps the HYPE of a
 *     sell (nativeOut); launch-token input of a sell goes through Permit2 (usePermit2).
 *  B. Ramses v3 + Universal Router (venue 'ramses-v4-2hop', a two-leg order, docs/MONTRA.md):
 *       buy : WHYPE -(Ramses v3)-> KNTQ | VOLTA -(UR V4_SWAP, Permit2, amount patched)-> launch
 *       sell: launch -(UR V4_SWAP, Permit2)-> KNTQ | VOLTA -(Ramses v3, amount patched)-> WHYPE
 *     Cheaper for KNTQ (Ramses WHYPE/KNTQ 0.16% vs the 1% v4 bridge pool); needs the Ramses router whitelisted.
 *
 * Both compete with everything else by amountOut. Quotes: on-chain only (PoolManager extsload for recognition,
 * V4Quoter for v4 legs, MontraRouteQuoter injection for the Ramses leg).
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import type { Route, RouteExecution } from '../uniswap.js';
import { type V4PoolKey, type V4Launchpad, type LaunchPool } from './v4.js';
export declare const SWAP_EXACT_IN = 7;
/** v4 pool between native HYPE and a launch pair asset (leg WHYPE <-> pair asset of route A) */
export interface V4Bridge {
    symbol: string;
    quote: Address;
    key: V4PoolKey;
}
/** read on-chain 2026-11-30 (Initialize events + 24h Swap counts on the official PoolManager) */
export declare const V4_BRIDGES: readonly V4Bridge[];
/** launchpads whose pair-asset launches get two-hop routes */
export declare const TWO_HOP_LAUNCHPADS: readonly V4Launchpad[];
export interface PathKey {
    intermediateCurrency: Address;
    fee: number;
    tickSpacing: number;
    hooks: Address;
    hookData: Hex;
}
/** multi-hop exact-input quote through the V4Quoter, 0 when a pool reverts */
export declare function quoteExactInPath(client: PublicClient, currencyIn: Address, path: PathKey[], amountIn: bigint, quoter?: Address): Promise<bigint>;
/**
 * Universal Router call for a multi-hop exact-input swap (both URs on Elysium decode ExactInputParams WITH the
 * per-hop `minHopPriceX36` array, checked by eth_call on mainnet; empty = no per-hop floor):
 * SWAP_EXACT_IN{currencyIn, path, [], amountIn, minOut} -> SETTLE_ALL(currencyIn, amountIn) -> TAKE(out, recipient, all)
 */
export declare function v4PathSwapCall(currencyIn: Address, path: PathKey[], amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint): Hex;
/**
 * Universal Router call for leg 2 of a two-leg order: SWAP_EXACT_IN_SINGLE with amountIn left for the adapter to write
 * (returned `amountOffset`), SETTLE_ALL(currencyIn, max = 2^128-1: the Permit2 allowance of exactly the leg-1 output is
 * the real cap), TAKE everything to `recipient`.
 */
export declare function v4SingleSwapLeg2(key: V4PoolKey, zeroForOne: boolean, minOut: bigint, recipient: Address, deadline: bigint): {
    callData: Hex;
    amountOffset: bigint;
};
export interface TwoHopV4Candidate {
    pool: LaunchPool;
    bridge: V4Bridge;
}
/** launch pools of `token` paired with a bridge asset, on the two-hop launchpads (extsload only) */
export declare function findTwoHopPools(client: PublicClient, token: Address, launchpads?: readonly V4Launchpad[]): Promise<TwoHopV4Candidate[]>;
/** the adapter execution of route A for one candidate (exported for tests) */
export declare function v4TwoHopExecution(c: TwoHopV4Candidate, buy: boolean, amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint): RouteExecution;
/** the adapter execution of route B (Ramses leg + Universal Router leg, two-leg order; exported for tests) */
export declare function ramsesV4TwoHopExecution(c: TwoHopV4Candidate, q: {
    tickSpacing: number;
    mid: bigint;
    out: bigint;
}, buy: boolean, amountIn: bigint, whype: Address, minOut: bigint, recipient: Address, deadline: bigint): RouteExecution;
/** WHYPE <-> launch routes via KNTQ / VOLTA for Ascend and Volta launches (A and B), best first */
export declare function v4TwoHopRoutes(opts: {
    client: PublicClient;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype: Address;
    launchpads?: readonly V4Launchpad[];
    /** include route B (needs the Ramses router whitelisted on the adapter; default true) */
    ramses?: boolean;
}): Promise<Route[]>;
