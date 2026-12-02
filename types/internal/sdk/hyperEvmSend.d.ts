/**
 * Private send to HyperEVM (chain 999): USDC leaves the vault on Elysium and Relay delivers it to any address on
 * HyperEVM. The same money path as perps funding (docs/PERPS-A.md), only the Relay order's destination differs:
 *
 *   vault tx (spendToAdapter: amount + keeper fee + bridge fee -> the ElysiumBridge, which funds a one-time Out
 *   forwarder) -> the keeper forwards the forwarder's USDC into Relay with the deposit the one-time signer authorised
 *   -> Relay pays `recipient` on HyperEVM. Refund (Relay never filled, or the window passed): back into a one-time
 *   note of this wallet.
 *
 * On chain nothing changes: BridgeBase.forward checks the target is an allowed Relay contract, the exact amount and the
 * one-time signer's signature; WHERE the money goes is inside the Relay order, which `checkHyperEvmSendQuote` verifies
 * before the signer signs (recipient, currency, minimum, no destination calls, refunds only back to us).
 *
 * Privacy: the payout is public on HyperEVM (recipient, amount). Nothing on chain links it to the wallet: the money
 * comes out of the shared vault through a one-time forwarder. The amount should be rounded (vault exitPreview) so it
 * does not repeat an exact private amount.
 */
import type { Address, Hex } from 'viem';
import type { SottoKeys } from './keys';
import { type BridgeOut, type BridgeTransferKeys } from './bridge';
import { type CheckedFundingQuote, type PerpsEnds, type RelayOrderPolicy } from './perpsFunding';
export declare const HYPEREVM: {
    readonly chainId: 999;
    readonly relaySlug: "hyperevm";
    /** USDC on HyperEVM (Relay's currency there, 6 decimals) */
    readonly usdc: `0x${string}`;
};
export interface HyperEvmSendConfig {
    /** keeper fee of the Out forwarder (USDC, 6 decimals) */
    keeperFee: bigint;
    /** the bridge's feeBps (read it from the ElysiumBridge) */
    bridgeFeeBps: bigint;
    /** seconds the Out forwarder may be forwarded (then it refunds into the note) */
    forwardWindow: number;
    /** least payout accepted: bps of the amount minus a slack (Relay's fee on a USDC -> USDC route is small) */
    minArrivalBps: bigint;
    minArrivalSlack: bigint;
    /** smallest send (USDC, 6 decimals): below it the fixed fees eat too much */
    minAmount: bigint;
}
export declare const HYPEREVM_SEND_DEFAULTS: HyperEvmSendConfig;
export interface HyperEvmSendPlan {
    kind: 'hyperevm-send';
    /** random 32-bit transfer index (one-time keys of this send: signer, fallback, refund note) */
    transferIndex: number;
    recipient: Address;
    /** USDC (6 decimals) that goes into Relay */
    amount: bigint;
    out: BridgeOut;
    outAddress: Address;
    outSinkData: Hex;
    keys: BridgeTransferKeys;
    /** what leaves the private balance: amount + keeper fee + bridge fee */
    vaultAmount: bigint;
    adapterData: Hex;
    elysiumBridge: Address;
    /** least USDC (6 decimals) the recipient must receive on HyperEVM */
    minArrival: bigint;
}
/** plan one private send of `amount` USDC to `recipient` on HyperEVM */
export declare function planHyperEvmSend(keys: SottoKeys, ends: PerpsEnds, p: {
    transferIndex: number;
    amount: bigint;
    recipient: Address;
    /** unix seconds */
    now: number;
    config?: Partial<HyperEvmSendConfig>;
}): HyperEvmSendPlan;
/** Relay quote body: Elysium USDC from the Out forwarder -> HyperEVM USDC to the recipient */
export declare function hyperEvmSendQuoteRequest(plan: HyperEvmSendPlan): {
    user: `0x${string}`;
    recipient: `0x${string}`;
    refundTo: `0x${string}`;
    originChainId: number;
    destinationChainId: 999;
    originCurrency: `0x${string}`;
    destinationCurrency: `0x${string}`;
    amount: string;
    tradeType: "EXACT_INPUT";
};
/** check Relay's (untrusted) answer before the one-time signer authorises it; minOut / expectedOut are USDC 6 decimals */
export declare function checkHyperEvmSendQuote(quote: any, plan: HyperEvmSendPlan, allowedTargets?: Address[], policy?: RelayOrderPolicy): CheckedFundingQuote;
/** the one-time signer authorises exactly the checked Relay deposit */
export declare const signHyperEvmSend: (plan: HyperEvmSendPlan, q: CheckedFundingQuote) => Promise<Hex>;
/** keeper job (services/bridge-keeper POST /v1/jobs): the same Out job as a perps funding */
export declare function hyperEvmSendKeeperJob(plan: HyperEvmSendPlan, q: CheckedFundingQuote, signature: Hex, notBefore?: number): {
    kind: "out";
    out: {
        [k: string]: any;
    };
    sinkData: `0x${string}`;
    target: `0x${string}`;
    data: `0x${string}`;
    signature: `0x${string}`;
    relayRequestId: `0x${string}`;
    notBefore: number;
};
/** cost breakdown shown before the user confirms (USDC, 6 decimals) */
export declare function hyperEvmSendCosts(plan: HyperEvmSendPlan, q: CheckedFundingQuote): {
    vaultOutflow: bigint;
    bridgeFee: bigint;
    keeperFee: bigint;
    relayFee: bigint;
    expectedArrival: bigint;
    minArrival: bigint;
};
