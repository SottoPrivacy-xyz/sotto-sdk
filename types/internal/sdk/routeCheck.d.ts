/**
 * Check a swap's router calldata before it is proved (vault swap) or signed (ticket order): the output must go to
 * the adapter that executes the order (VaultSwapAdapter / TicketSwapAdapter / the legacy SwapAdapter), never to a
 * third address a route API or a bug slipped in. The adapter's on-chain minOut check would make such a swap revert,
 * this refuses it before a proof or a signature exists.
 *
 * Known targets: Uniswap Universal Router (every command's recipient: the adapter, MSG_SENDER or ADDRESS_THIS),
 * Montra LaunchRouter.swapExactIn (recipient), KyberSwap MetaAggregationRouterV2 swap / swapSimpleMode
 * (desc.dstReceiver, tokens, no fee receivers) and the local test launchpad (`deployment.launchpad`). Any other target
 * is refused.
 *
 * KyberSwap amountOut: Kyber routes span many DEXs (incl. hooked v4 pools) and there is no single on-chain quoter to
 * re-quote them, so it is not re-checked on chain. It is ranked against the wallet's own on-chain quotes (Uniswap
 * v2/v3, Montra), the build's amountOut must stay above the slippage floor of the quoted amount (kyber.ts), and the
 * adapter enforces the wallet's minOut on chain: an inflated quote can only make the swap revert.
 */
import { type Address } from 'viem';
import type { RouteExecution } from './uniswap.js';
export declare class RouteCheckError extends Error {
    readonly code = "ROUTE_RECIPIENT";
    constructor(message: string);
}
/** Universal Router recipient constants (Constants.MSG_SENDER / ADDRESS_THIS) */
export declare const UR_MSG_SENDER: Address;
export declare const UR_ADDRESS_THIS: Address;
export declare const kyberRouterAbi: readonly [{
    readonly name: "swap";
    readonly type: "function";
    readonly stateMutability: "payable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "callTarget";
        }, {
            readonly type: "address";
            readonly name: "approveTarget";
        }, {
            readonly type: "bytes";
            readonly name: "targetData";
        }, {
            readonly type: "tuple";
            readonly components: readonly [{
                readonly type: "address";
                readonly name: "srcToken";
            }, {
                readonly type: "address";
                readonly name: "dstToken";
            }, {
                readonly type: "address[]";
                readonly name: "srcReceivers";
            }, {
                readonly type: "uint256[]";
                readonly name: "srcAmounts";
            }, {
                readonly type: "address[]";
                readonly name: "feeReceivers";
            }, {
                readonly type: "uint256[]";
                readonly name: "feeAmounts";
            }, {
                readonly type: "address";
                readonly name: "dstReceiver";
            }, {
                readonly type: "uint256";
                readonly name: "amount";
            }, {
                readonly type: "uint256";
                readonly name: "minReturnAmount";
            }, {
                readonly type: "uint256";
                readonly name: "flags";
            }, {
                readonly type: "bytes";
                readonly name: "permit";
            }];
            readonly name: "desc";
        }, {
            readonly type: "bytes";
            readonly name: "clientData";
        }];
        readonly name: "execution";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
        readonly name: "returnAmount";
    }, {
        readonly type: "uint256";
        readonly name: "gasUsed";
    }];
}, {
    readonly name: "swapSimpleMode";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "address";
        readonly name: "caller";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "srcToken";
        }, {
            readonly type: "address";
            readonly name: "dstToken";
        }, {
            readonly type: "address[]";
            readonly name: "srcReceivers";
        }, {
            readonly type: "uint256[]";
            readonly name: "srcAmounts";
        }, {
            readonly type: "address[]";
            readonly name: "feeReceivers";
        }, {
            readonly type: "uint256[]";
            readonly name: "feeAmounts";
        }, {
            readonly type: "address";
            readonly name: "dstReceiver";
        }, {
            readonly type: "uint256";
            readonly name: "amount";
        }, {
            readonly type: "uint256";
            readonly name: "minReturnAmount";
        }, {
            readonly type: "uint256";
            readonly name: "flags";
        }, {
            readonly type: "bytes";
            readonly name: "permit";
        }];
        readonly name: "desc";
    }, {
        readonly type: "bytes";
        readonly name: "executorData";
    }, {
        readonly type: "bytes";
        readonly name: "clientData";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
        readonly name: "returnAmount";
    }, {
        readonly type: "uint256";
        readonly name: "gasUsed";
    }];
}];
export interface RouteCheckContext {
    /** the contract that must receive the output (the adapter executing the order) */
    adapter: Address;
    tokenIn: Address;
    tokenOut: Address;
    /** extra router addresses of this deployment (e.g. deployment.universalRouter / montraRouter) */
    universalRouters?: Address[];
    launchRouters?: Address[];
    kyberRouters?: Address[];
    /** local / test deployments: the TestLaunchpad (deployment.launchpad) */
    launchpad?: Address;
}
/**
 * Throws RouteCheckError unless `exec` pays its output to `ctx.adapter` (see the file comment). A two-leg order
 * (`mid` set) is checked leg by leg: both legs must pay the adapter.
 */
export declare function assertRouteRecipient(exec: Pick<RouteExecution, 'target' | 'callData' | 'mid' | 'target2' | 'callData2'>, ctx: RouteCheckContext): void;
/** extra router addresses a deployment file may name (canary: universalRouter, montraRouter) */
export declare function deploymentRouters(dep: Record<string, unknown>): Pick<RouteCheckContext, 'universalRouters' | 'launchRouters' | 'launchpad'>;
