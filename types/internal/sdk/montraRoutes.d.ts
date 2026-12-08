/**
 * Montra launches quoted in an ERC-20 (KNTQ, MONTRA, ...) as ONE private transaction, without KyberSwap:
 *
 *   buy : WHYPE -(Ramses v3 SwapRouter)-> quote token -(Montra LaunchRouter)-> launch
 *   sell: launch -(Montra LaunchRouter)-> quote token -(Ramses v3 SwapRouter)-> WHYPE
 *
 * The adapter runs both legs from one two-leg order (VaultSwapAdapter / TicketSwapAdapter `mid`, `target2`,
 * `callData2`, `amountOffset2`): leg 2 swaps exactly what leg 1 delivered (the adapter writes that amount into
 * callData2), the final output is checked against minOut. Quotes come from ONE eth_call of MontraRouteQuoter
 * (runtime code injected with a state override, never deployed): pool key from Montra's LaunchLens, both legs quoted
 * on-chain, plus the direct Ramses v3 quote of the pair. Works for launches seconds old (no indexer involved).
 * docs/MONTRA.md "Launches quoted in KNTQ / MONTRA".
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import { type PoolKey } from './montra.js';
import type { Route, RouteExecution } from './uniswap.js';
/** Ramses v3 (concentrated liquidity, Uniswap-v3 fork keyed by tick spacing) on Elysium mainnet, verified on-chain */
export declare const RAMSES: {
    /** SwapRouter: exactInputSingle((tokenIn, tokenOut, int24 tickSpacing, recipient, deadline, amountIn, amountOutMinimum, sqrtPriceLimitX96)), WETH9() = WHYPE */
    readonly router: "0x0B4478e810D48B5882D4019D435A2f864Bab4F39";
    /** factory of the WHYPE/KNTQ (ts 50) and WHYPE/MONTRA (ts 100) pools */
    readonly factory: "0x29cd8852FF040CfE74fb20277A121eD1293AFb41";
};
/** Montra quote tokens with Ramses v3 liquidity against WHYPE (the quoter finds any other one with a pool too) */
export declare const MONTRA_QUOTE_TOKENS: {
    readonly KNTQ: "0xe45a355d9e9cAd2aD85F2d03E3eE3102A036acF0";
    readonly MONTRA: "0x063F7Cc5339f92a5FD7BaF3D22233044FdA1F327";
};
/** where the quoter's runtime code is placed for the eth_call (any address without code) */
export declare const MONTRA_ROUTE_QUOTER_ADDRESS: "0x0000000000000000000000000000000000002f02";
/** byte offset of `amountIn` in Ramses `exactInputSingle` calldata: selector + 5 static words */
export declare const RAMSES_AMOUNT_IN_OFFSET: bigint;
/** byte offset of `amountIn` in Montra `LaunchRouter.swapExactIn` calldata: selector + pool key (5) + zeroForOne */
export declare const LAUNCH_ROUTER_AMOUNT_IN_OFFSET: bigint;
export declare const ramsesRouterAbi: readonly [{
    readonly name: "exactInputSingle";
    readonly type: "function";
    readonly stateMutability: "payable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "tokenIn";
        }, {
            readonly type: "address";
            readonly name: "tokenOut";
        }, {
            readonly type: "int24";
            readonly name: "tickSpacing";
        }, {
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "uint256";
            readonly name: "deadline";
        }, {
            readonly type: "uint256";
            readonly name: "amountIn";
        }, {
            readonly type: "uint256";
            readonly name: "amountOutMinimum";
        }, {
            readonly type: "uint160";
            readonly name: "sqrtPriceLimitX96";
        }];
        readonly name: "p";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
        readonly name: "amountOut";
    }];
}];
export declare const montraRouteQuoterAbi: readonly [{
    readonly name: "quote";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "lens";
        }, {
            readonly type: "address";
            readonly name: "launchRouter";
        }, {
            readonly type: "address";
            readonly name: "clFactory";
        }, {
            readonly type: "address";
            readonly name: "whype";
        }];
        readonly name: "v";
    }, {
        readonly type: "address";
        readonly name: "token";
    }, {
        readonly type: "bool";
        readonly name: "buy";
    }, {
        readonly type: "uint256";
        readonly name: "amountIn";
    }];
    readonly outputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "tuple";
            readonly components: readonly [{
                readonly type: "address";
                readonly name: "currency0";
            }, {
                readonly type: "address";
                readonly name: "currency1";
            }, {
                readonly type: "uint24";
                readonly name: "fee";
            }, {
                readonly type: "int24";
                readonly name: "tickSpacing";
            }, {
                readonly type: "address";
                readonly name: "hooks";
            }];
            readonly name: "key";
        }, {
            readonly type: "address";
            readonly name: "quote";
        }, {
            readonly type: "int24";
            readonly name: "tickSpacing";
        }, {
            readonly type: "uint256";
            readonly name: "mid";
        }, {
            readonly type: "uint256";
            readonly name: "out";
        }];
        readonly name: "q";
    }, {
        readonly type: "int24";
        readonly name: "directTickSpacing";
    }, {
        readonly type: "uint256";
        readonly name: "directOut";
    }];
}];
export interface MontraViaQuote {
    key: PoolKey;
    /** quote token of the launch (ZERO = HYPE-quoted or not a Montra launch) */
    quote: Address;
    /** Ramses tick spacing of the WHYPE / quote token pool */
    tickSpacing: number;
    mid: bigint;
    out: bigint;
    /** direct Ramses v3 quote WHYPE <-> token (0 = no pool) */
    directTickSpacing: number;
    directOut: bigint;
}
export interface MontraRouteVenues {
    lens: Address;
    launchRouter: Address;
    clFactory: Address;
    ramsesRouter: Address;
}
/** One eth_call: Montra pool key + quote token, both legs of the two-hop and the direct Ramses quote */
export declare function quoteMontraVia(client: PublicClient, o: {
    token: Address;
    buy: boolean;
    amountIn: bigint;
    whype: Address;
    venues?: MontraRouteVenues;
}): Promise<MontraViaQuote>;
export declare const ramsesCall: (p: {
    tokenIn: Address;
    tokenOut: Address;
    tickSpacing: number;
    recipient: Address;
    deadline: bigint;
    amountIn: bigint;
    minOut: bigint;
}) => Hex;
/** Two-leg execution for the adapter (exported for tests) */
export declare function montraTwoHopExecution(q: MontraViaQuote, o: {
    token: Address;
    buy: boolean;
    amountIn: bigint;
    whype: Address;
    venues?: MontraRouteVenues;
}, minOut: bigint, recipient: Address, deadline: bigint): RouteExecution;
/** Routes from one quote: Montra via the launch's quote token (two legs) and the direct Ramses v3 pool (one leg) */
export declare function routesFromQuote(q: MontraViaQuote, o: {
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype: Address;
    venues?: MontraRouteVenues;
}): Route[];
/** findBestRoute's hook: WHYPE <-> token pairs only */
export declare function montraViaQuoteRoutes(o: {
    client: PublicClient;
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    whype: Address;
    venues?: MontraRouteVenues;
}): Promise<Route[]>;
