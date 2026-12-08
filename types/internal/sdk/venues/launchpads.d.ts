import { type Address, type PublicClient } from 'viem';
import type { Route } from '../uniswap.js';
import { type LaunchPool, type V4Launchpad } from './v4.js';
import { type PendingLaunchpad } from './pendingLaunchpads.js';
/**
 * Ascend (AscendLaunchpadV5): every coin trades in its own v4 pool whose hook is the launchpad, dynamic fee
 * (0x800000) charged by the hook in the pair asset, tick spacing 200. Pairs: WHYPE (most launches), KNTQ, USDC.
 * Launches come through the escrow factory 0x63f6a8A8d0257c0363251a50cdE8A8b1046e4d19.
 */
export declare const ASCEND: V4Launchpad;
/**
 * Volta (volta.family): Flaunch-derived PositionManager (verified source) as the hook, LP fee 0 in the key (the hook
 * charges the creator's 1-5% swap fee), tick spacing 60. Pairs: native HYPE (most launches), VOLTA, KNTQ, USDC.
 */
export declare const VOLTA: V4Launchpad;
/**
 * Clanker v5 on Elysium (TaxLaunchHook, verified source): single-sided v4 pool against native HYPE, LP fee 0 in the
 * key, tick spacing 200; the hook charges the launch's buy / sell tax (plus a 20 s anti-snipe surcharge, exact-output
 * swaps disabled during it) in the swap itself. Tokens (TaxLaunchToken) have no transfer tax.
 */
export declare const CLANKER: V4Launchpad;
/**
 * Mesa (mesa.cx, open source at github.com/tcatm/mesa, not verified on the explorer): MesaHook as the hook of every
 * launch, whole supply in one v4 pool against native HYPE, LP fee 0 in the key, tick spacing 200; the hook takes the
 * launch's 1-10% fee (plus an optional fading sniper surcharge and builder fee) on the HYPE side through return deltas.
 * Swaps from any router, empty hookData; round trip through UR 2.1.2 checked by eth_call on 2026-12-02.
 * 2,833 launches, but quiet (no swap in the 24 h before 2026-12-02).
 */
export declare const MESA: V4Launchpad;
/**
 * Obol (tryobol.world), graduated coins only: the current Obol pad 0x4De0...aACC is a bonding curve AND the v4 hook of
 * the pool a coin graduates into (native HYPE / coin, LP fee 0, tick spacing 1, official PoolManager). The graduated
 * pool trades through the Universal Router (a UR 2.2.0 swap seen on chain; UR 2.1.2 round trip checked by eth_call).
 * The curve phase before graduation is NOT reachable for buys (pendingLaunchpads.ts, OBOL_CURVE).
 */
export declare const OBOL: V4Launchpad;
/** integrated launchpads (no allowlist change), by 24h activity */
export declare const LAUNCHPADS: readonly V4Launchpad[];
/** Which integrated launchpad launched `token`, and its pools (pair with WHYPE / native HYPE first). On-chain only. */
export declare function recognizeLaunchToken(client: PublicClient, token: Address, launchpads?: readonly V4Launchpad[]): Promise<LaunchPool[]>;
/**
 * exact-input routes through every integrated launchpad, best first. With `adapters` (the swap adapters that will
 * execute: VaultSwapAdapter and TicketSwapAdapter), also through the PENDING_ALLOWLIST_LAUNCHPADS whose target the
 * owner has allowlisted on ALL of them (`isTarget`, read on chain); without `adapters` those stay off.
 */
export declare function launchpadVenueRoutes(opts: {
    client: PublicClient;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype?: Address;
    launchpads?: readonly V4Launchpad[];
    adapters?: readonly Address[];
    pending?: readonly PendingLaunchpad[];
}): Promise<Route[]>;
export * from './v4.js';
export * from './pendingLaunchpads.js';
