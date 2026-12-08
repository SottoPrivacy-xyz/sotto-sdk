import { type Address, type PublicClient } from 'viem';
import type { Route, RouteExecution } from '../uniswap.js';
import { type V4Launchpad, type V4PoolKey } from './v4.js';
export interface PendingLaunchpad {
    id: string;
    name: string;
    /** the contract to allowlist on both swap adapters; the adapter calls it with the route's calldata */
    target: Address;
    /** target source verified on the Elysium explorer */
    verified: boolean;
    /** what one allowlisting enables, and what it cannot do */
    note: string;
    /** exact-input routes (empty when the token / pair is not this launchpad's) */
    routes(opts: {
        client: PublicClient;
        tokenIn: Address;
        tokenOut: Address;
        amountIn: bigint;
        whype: Address;
    }): Promise<Route[]>;
}
/**
 * The Universal Router bound to the ElysPump PoolManager 0x5fb0...9600 (verified UniversalRouter source, standard
 * Uniswap code, no owner; constructor: Permit2, WHYPE, ElysPump's v2 / v3 factories, v4PoolManager = 0x5fb0...9600).
 * Same calldata as the official UR (V4_SWAP with minHopPriceX36), checked by eth_call round trip on 2026-12-02.
 */
export declare const ELYSPUMP_UNIVERSAL_ROUTER: Address;
export declare const ELYSPUMP_POOL_MANAGER: Address;
/** ElysPump v2 launches: own PoolManager, hook 0xe11c...20cc, native HYPE / token, fee 0, tick spacing 200 (326 pools) */
export declare const ELYSPUMP: V4Launchpad;
/**
 * Nectar (thenectar.fun) graduated coins: Nectar's bonding curve (upgradeable proxy 0x3102...75F4, unverified) graduates
 * a coin into a v4 pool on the ElysPump PoolManager with Nectar's pool hook (0x5307...20Cc); $NECTAR itself trades in a
 * WHYPE pool with hook 0xd2f2...60Cc. Fee 0, tick spacing 200. Only the graduated pools are reachable (same target as
 * ElysPump); the curve is not (docs/LAUNCHPADS.md).
 */
export declare const NECTAR: V4Launchpad;
/** LaunchCraft (uselaunchcraft.xyz): own PoolManager, verified LaunchcraftRouter / LaunchcraftHook / LaunchFactory */
export declare const LAUNCHCRAFT: {
    readonly router: "0x26Ff15e4c3F09F8924a5145e2Ad2108Bef2433ce";
    readonly poolManager: "0xe5bdc9A87b54ac1624cb51095Dc86636378c4fb6";
    readonly hook: "0x56b0c93965Ec2107060dDBE2285f920019bce0cc";
    readonly factory: "0x36Cb8943A1F0c544cd49F47Ad346f76Db6c05b49";
    readonly fee: 0;
    readonly tickSpacing: 200;
    /**
     * The highest hook fee (bps) a trade accepts, passed to the router and the hook. 1% base + up to 9% creator fee =
     * 10%; the anti-snipe fee (99% decaying over the first seconds) is above it, so those swaps revert (no route).
     */
    readonly maxFeeBps: 1000;
};
export declare function launchcraftKey(token: Address): V4PoolKey;
/**
 * LaunchCraft exact-input quote through its router: the router's interface fee (<= 2%, owner-set) comes off the HYPE
 * side (before a buy, after a sell); the pool leg is quoted by the patched V4Quoter on LaunchCraft's PoolManager.
 */
export declare function quoteLaunchcraft(client: PublicClient, token: Address, buy: boolean, amountIn: bigint): Promise<bigint>;
/** adapter execution: buy = native HYPE in (adapter unwraps WHYPE), sell = plain approve of the token, HYPE out */
export declare function launchcraftExecution(token: Address, buy: boolean, amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint): RouteExecution;
/**
 * Obol's current pad (unverified, owner = an EOA): bonding curve `buy(coin, amountIn, minOut, deadline)` (payable,
 * msg.value must equal amountIn) and `sell(coin, amountIn, minOut, deadline)` (pulls the coin with transferFrom, pays
 * native HYPE to msg.sender), quotes `quoteBuy` / `quoteSell`.
 *
 * BUYS CANNOT GO THROUGH THE ADAPTERS: every curve buy refunds 1 wei of HYPE (24 of 24 amounts tried on mainnet state),
 * and the adapter reverts a nativeIn swap that leaves any HYPE behind ("native leftover"). Only sells of coins still
 * on the curve would work after allowlisting. Graduated coins trade in a v4 pool (launchpads.ts, OBOL, integrated).
 */
export declare const OBOL_PAD: Address;
/** 'curve' = an Obol coin still on the bonding curve, 'graduated' = it trades in its v4 pool, null = not an Obol coin */
export declare function obolCoinState(client: PublicClient, token: Address): Promise<'curve' | 'graduated' | null>;
export declare function obolSellExecution(token: Address, amountIn: bigint, minOut: bigint, deadline: bigint): RouteExecution;
/** venues waiting for an owner allowlist (docs/OWNER-ACTIONS-LAUNCHPADS.md), off until `isTarget(target)` is true */
export declare const PENDING_ALLOWLIST_LAUNCHPADS: readonly PendingLaunchpad[];
/** true when `target` is allowlisted on every adapter (one eth_call each, remembered for a minute per client) */
export declare function isAllowlisted(client: PublicClient, target: Address, adapters: readonly Address[]): Promise<boolean>;
/** the pending launchpads whose target is allowlisted on every adapter given */
export declare function enabledPendingLaunchpads(client: PublicClient, adapters: readonly Address[], list?: readonly PendingLaunchpad[]): Promise<PendingLaunchpad[]>;
/** exact-input routes through the enabled pending launchpads (none until the owner allowlists a target), best first */
export declare function pendingLaunchpadRoutes(opts: {
    client: PublicClient;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype?: Address;
    adapters: readonly Address[];
    launchpads?: readonly PendingLaunchpad[];
}): Promise<Route[]>;
