import { type Address, type Hex, type PublicClient } from 'viem';
import { type V4PoolKey } from './v4.js';
/**
 * Launch detection for sniping (pure RPC reads: eth_getLogs + eth_call, no HTTP).
 *
 * Every supported launchpad opens a launch by initializing a Uniswap v4 pool whose key commits to the launchpad's hook
 * (docs/LAUNCHPADS.md), so one `Initialize` log filter per PoolManager finds them all, in the block they happen:
 *   - integrated (tradable now through the deployed adapters): Montra (LaunchRouter), Ascend, Volta, Clanker, Obol
 *     (graduations: an Obol coin's first DEX liquidity), Mesa;
 *   - pending owner allowlist (`includePending`): ElysPump and Nectar (graduations) on the ElysPump PoolManager, and
 *     LaunchCraft on its own PoolManager.
 *
 *   const launches = await findNewLaunches(client, { fromBlock: last + 1n, toBlock: head })
 *   for (const l of launches) if ((await isLaunchTradable(client, l)).tradable) ... wallet.swap(WHYPE -> l.token)
 *
 * The pool key's pair asset is the launch's quote (NATIVE_HYPE = native HYPE, traded from WHYPE notes: the adapter
 * unwraps). KNTQ / MONTRA / VOLTA-quoted launches are reached from WHYPE by the two-hop routes (docs/MONTRA.md).
 */
export interface LaunchSource {
    /** route venue id ('montra', 'ascend', ...) */
    id: string;
    name: string;
    poolManager: Address;
    hooks: Address[];
    fee: number;
    tickSpacing: number;
    /** pair assets recognised (NATIVE_HYPE = native HYPE) */
    quotes: Address[];
    /** tradable through the deployed adapters with no allowlist change */
    integrated: boolean;
    /** the adapter target that executes its trades */
    target: Address;
    /** how a buy is quoted */
    quoter: 'v4' | 'montra' | 'launchcraft';
    /**
     * false: it is NOT established that only the launchpad can initialise a pool with this hook, so anyone could emit
     * a look-alike `Initialize` (a spoofed "launch"). Such sources stay trading venues but are left out of the launch
     * feed unless `includeUngated` (review SDK-1 L8: Mesa, Obol)
     */
    initGated?: boolean;
}
/** launchpads whose hooks are not shown to gate pool initialisation (spoofable launch events) */
export declare const UNGATED_LAUNCHPADS: readonly string[];
export declare const MONTRA_LAUNCH_SOURCE: LaunchSource;
export declare const LAUNCHCRAFT_LAUNCH_SOURCE: LaunchSource;
/** integrated launch sources (Montra + launchpads.ts LAUNCHPADS) */
export declare const LAUNCH_SOURCES: readonly LaunchSource[];
/** launch sources waiting for an owner allowlist (pendingLaunchpads.ts) */
export declare const PENDING_LAUNCH_SOURCES: readonly LaunchSource[];
export interface Launch {
    /** LaunchSource.id */
    launchpad: string;
    name: string;
    token: Address;
    /** pair asset (NATIVE_HYPE = native HYPE) */
    quote: Address;
    poolKey: V4PoolKey;
    poolId: Hex;
    poolManager: Address;
    /** adapter target of its trades */
    target: Address;
    /** tradable with no allowlist change */
    integrated: boolean;
    blockNumber: bigint;
    txHash: Hex;
    logIndex: number;
}
export declare const INITIALIZE_EVENT: {
    readonly name: "Initialize";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "id";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "currency0";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "currency1";
        readonly indexed: true;
    }, {
        readonly type: "uint24";
        readonly name: "fee";
    }, {
        readonly type: "int24";
        readonly name: "tickSpacing";
    }, {
        readonly type: "address";
        readonly name: "hooks";
    }, {
        readonly type: "uint160";
        readonly name: "sqrtPriceX96";
    }, {
        readonly type: "int24";
        readonly name: "tick";
    }];
};
/**
 * New launches of the supported launchpads in [fromBlock, toBlock] (default toBlock: latest), oldest first.
 * One eth_getLogs per PoolManager per `maxBlockRange` blocks (default 50,000, ~1.5 h on Elysium; a range the RPC
 * refuses is split in halves). `includePending` adds ElysPump / Nectar / LaunchCraft (Launch.integrated = false).
 */
export declare function findNewLaunches(client: PublicClient, opts: {
    fromBlock: bigint;
    toBlock?: bigint;
    includePending?: boolean;
    /** also launchpads whose initialisation is not gated (Mesa, Obol): their launch events can be spoofed */
    includeUngated?: boolean;
    sources?: readonly LaunchSource[];
    maxBlockRange?: bigint;
}): Promise<Launch[]>;
export interface LaunchTradability {
    /** a buy of `amountIn` of the pair asset quotes > 0 AND the adapters may call the target */
    tradable: boolean;
    /** launch tokens out for `amountIn` (after the launchpad's fees / taxes; 0 = no liquidity, anti-snipe cap, not open) */
    amountOut: bigint;
    /** integrated, or the pending target is allowlisted on every adapter given */
    allowlisted: boolean;
    reason?: string;
}
/**
 * Whether a launch can be bought now: the launch pool (or LaunchRouter / LaunchCraft router) quotes a buy of `amountIn`
 * of its pair asset (default 0.01 HYPE / KNTQ / ..., 1 USDC) above 0, uncached (one eth_call, plus the isTarget reads for
 * a pending launchpad when `adapters` is given). This is the "first liquidity" check: a v4 launch pool has its liquidity
 * from the launch transaction; a quote of 0 means one-sided / not yet open / an anti-snipe limit below `amountIn`.
 */
export declare function isLaunchTradable(client: PublicClient, launch: Launch, opts?: {
    amountIn?: bigint;
    adapters?: readonly Address[];
}): Promise<LaunchTradability>;
