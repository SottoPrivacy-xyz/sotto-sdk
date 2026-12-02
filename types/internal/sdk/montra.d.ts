import { type Address, type Hex } from 'viem';
/** Montra (montramarkets.xyz) on Elysium mainnet, read from its registry 0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7 */
export declare const MONTRA: {
    readonly registry: "0xF1E2FA75422F889e565F3142bdbf60B28dce2aa7";
    readonly factory: "0x38D3ef3A06D18fA3286Fb5dEAfe611be725fcD15";
    readonly launchRouter: "0xc6E9a8E1a99023B67067B8A3605403b8d7B3A157";
    readonly universalRouter: "0xA13f7611115752DEB2B13813BDDE16A5073e4b45";
    readonly lens: "0xb4c202910C40C3A83F6C55683460790AaEc487d4";
    readonly hook: "0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC";
    readonly tokenMaster: "0x10B0292Fb853966d3039D80BbEF98B1A9507F55F";
    readonly api: "https://api.montramarkets.xyz";
};
export declare const NATIVE: "0x0000000000000000000000000000000000000000";
export declare const DYNAMIC_FEE = 8388608;
export declare const TICK_SPACING = 200;
export interface PoolKey {
    currency0: Address;
    currency1: Address;
    fee: number;
    tickSpacing: number;
    hooks: Address;
}
export declare const launchRouterAbi: readonly [{
    readonly name: "quoteExactIn";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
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
        readonly type: "bool";
        readonly name: "zeroForOne";
    }, {
        readonly type: "uint128";
        readonly name: "amountIn";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "swapExactIn";
    readonly type: "function";
    readonly stateMutability: "payable";
    readonly inputs: readonly [{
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
            readonly type: "bool";
            readonly name: "zeroForOne";
        }, {
            readonly type: "uint128";
            readonly name: "amountIn";
        }, {
            readonly type: "uint128";
            readonly name: "minAmountOut";
        }, {
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "uint256";
            readonly name: "deadline";
        }];
        readonly name: "s";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
        readonly name: "amountOut";
    }];
}];
/** Pool key of a HYPE-quoted Montra launch (native HYPE is currency0) */
export declare function hypePoolKey(token: Address, hook?: Address): PoolKey;
export declare function swapExactInCall(key: PoolKey, buy: boolean, amountIn: bigint, minOut: bigint, recipient: Address, deadline: bigint): Hex;
export declare const ORDER_ABI: readonly [{
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "target";
        readonly type: "address";
    }, {
        readonly name: "callData";
        readonly type: "bytes";
    }, {
        readonly name: "nativeIn";
        readonly type: "bool";
    }, {
        readonly name: "nativeOut";
        readonly type: "bool";
    }, {
        readonly name: "usePermit2";
        readonly type: "bool";
    }, {
        readonly name: "tokenOut";
        readonly type: "address";
    }, {
        readonly name: "minOut";
        readonly type: "uint256";
    }, {
        readonly name: "notePubkey";
        readonly type: "uint256";
    }, {
        readonly name: "blinding";
        readonly type: "uint256";
    }, {
        readonly name: "encryptedOutput";
        readonly type: "bytes";
    }];
}];
export interface SwapOrder {
    target: Address;
    callData: Hex;
    nativeIn: boolean;
    nativeOut: boolean;
    usePermit2: boolean;
    tokenOut: Address;
    minOut: bigint;
    notePubkey: bigint;
    blinding: bigint;
    encryptedOutput: Hex;
}
export declare const encodeOrder: (o: SwapOrder) => Hex;
/** SwapAdapter fee (0.3%): amountIn that reaches the router for a given unshielded amount */
export declare const afterAdapterFee: (amount: bigint, feeBps?: bigint) => bigint;
