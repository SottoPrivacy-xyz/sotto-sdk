import { type Address, type Hex } from 'viem';
import { type SwapOrder } from './montra.js';
/**
 * VaultSwapAdapter.Order (adapterData of a private vault swap). Same as the pool SwapAdapter's ORDER_ABI plus the
 * leg-2 fields of two-leg orders (montraRoutes.ts); a single-leg order leaves them zero / empty.
 */
export declare const VAULT_ORDER_ABI: readonly [{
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
    }, {
        readonly name: "mid";
        readonly type: "address";
    }, {
        readonly name: "target2";
        readonly type: "address";
    }, {
        readonly name: "callData2";
        readonly type: "bytes";
    }, {
        readonly name: "amountOffset2";
        readonly type: "uint256";
    }, {
        readonly name: "usePermit2Leg2";
        readonly type: "bool";
    }];
}];
export interface VaultSwapOrder extends SwapOrder {
    mid?: Address;
    target2?: Address;
    callData2?: Hex;
    amountOffset2?: bigint;
    usePermit2Leg2?: boolean;
}
export declare const encodeVaultOrder: (o: VaultSwapOrder) => Hex;
