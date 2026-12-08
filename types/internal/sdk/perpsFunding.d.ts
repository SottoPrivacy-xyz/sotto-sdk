/**
 * Perps "variant A": the money path between the vault (Elysium) and the user's own one-time Hyperliquid account
 * (HyperCore). docs/PERPS-A.md has the design; this module is pure SDK (no new contract).
 *
 *   FUND    vault note --(vault tx: recipient = ElysiumBridge, adapterData = Out)--> Out forwarder (Elysium)
 *           --forward (keeper / anyone, one-time signer's signature)--> Relay depository on Elysium
 *           --Relay solver--> USDC on HyperCore, credited straight to the one-time account (chain 1337)
 *           Relay refund / never forwarded --> `refund(Out)` shields it back into a one-time note
 *   RETURN  one-time account signs Relay's NonceMapping + a HyperCore `sendAsset` to Relay's HyperCore depository
 *           (user-signed HyperCore action: no gas, no HYPE) --Relay solver--> In forwarder (Elysium)
 *           --complete (keeper / anyone / the user's own seed-derived helper)--> shielded one-time note
 *           Relay refund --> back to the one-time account on HyperCore (retry)
 *
 * Nothing here can redirect money: the Out / In forwarders only pay their CREATE2-bound sinks (BridgeBase), and the
 * wallet checks every Relay quote before signing it, including recomputing Relay's orderId from the order data, so a
 * quote proxy cannot swap the order behind an honest-looking body.
 *
 * DOMAIN SEPARATION: the one-time Hyperliquid account and every one-time key of this flow derive from the Sotto
 * spending key with tags built from PRODUCT_TAG (domains.ts). Rename BEFORE launch only.
 */
import { type Address, type Hex, type TypedDataDomain } from 'viem';
import { type PrivateKeyAccount } from 'viem/accounts';
import { SottoKeys } from './keys.js';
import { Note } from './note.js';
import { type BridgeIn, type BridgeOut, type BridgeTransferKeys, type RelayQuoteOptions } from './bridge.js';
/** Domain-separation tags of this flow (all from PRODUCT_TAG). Changing them after launch changes every account. */
export declare const PERPS_DOMAINS: {
    /** secp256k1 key of one-time Hyperliquid account i */
    readonly account: "sotto/perps/account/v1";
    /** one-time keys of transfer j of account i (roles signer, fallback, helper, note-index, note-blinding) */
    readonly transfer: "sotto/perps/transfer/v1";
};
/**
 * HyperCore as Relay sees it (GET https://api.relay.link/chains, 2026-11-30): chain 1337 "hyperliquid", vmType hypevm.
 * Currencies are 16-byte ids; USDC (Perps) has 8 decimals in Relay amounts. Verify before launch.
 */
export declare const HYPERCORE: {
    readonly relayChainId: 1337;
    readonly relaySlug: "hyperliquid";
    /** "USDC (Perps)": lands in / leaves from the perps balance */
    readonly perpsUsdc: Hex;
    /** "USDC (Spot)" (HyperCore token index 0) */
    readonly spotUsdc: Hex;
    /** `token` of a USDC sendAsset ("name:tokenId") */
    readonly sendAssetToken: "USDC:0x6d1e7cde53ba9467b783cb7c530ce054";
    /** decimals of Relay amounts on chain 1337 */
    readonly decimals: 8;
    /** Relay's HyperCore depository (`protocol.v2.depository` of chain 1337): the sendAsset destination */
    readonly relayDepository: Address;
    readonly api: "https://api.hyperliquid.xyz";
};
export interface PerpsFundingConfig {
    /** standard funding amounts (USDC, 6 decimals) */
    nominals: bigint[];
    /** most a single one-time account may be funded with through this path, in total (USDC, 6 decimals) */
    accountCap: bigint;
    /** random delay before each funding part's vault transaction (ms) */
    fundDelay: {
        minMs: number;
        maxMs: number;
    };
    /** random delay before a return is sent (ms) */
    returnDelay: {
        minMs: number;
        maxMs: number;
    };
    /** ElysiumBridge.feeBps (0.2%, BRIDGE.md 9.1); read it from the contract when possible */
    bridgeFeeBps: bigint;
    /** keeper fee of the Elysium Out forwarder (funding) and In forwarder (return), USDC 6 decimals */
    keeperFeeOut: bigint;
    keeperFeeIn: bigint;
    /** seconds the Out forwarder may be forwarded (then it refunds into the note) */
    forwardWindow: number;
    /** seconds the return In forwarder shields (then late arrivals go to its fallback) */
    returnOpenWindow: number;
    /** least arrival accepted, as bps of the amount sent, minus `minArrivalSlack` (Relay's default slippage is 2%) */
    minArrivalBps: bigint;
    minArrivalSlack: bigint;
    /**
     * Hyperliquid's new-account fee that Relay takes up front (in its relayer fee) when the recipient HyperCore account
     * does not exist yet: live quotes 2026-11-30 for 100 USDC were 0.17 USDC to an existing account and 1.37 USDC to a
     * fresh one (PERPS-A.md 12.3). Only the plan of a NEW account's funding allows for it (`planPerpsFunding`
     * `newAccount`); a top-up of an account that already exists on HyperCore keeps the full floor.
     */
    newAccountFee: bigint;
}
export declare const PERPS_FUNDING_DEFAULTS: PerpsFundingConfig;
/**
 * One-time Hyperliquid account #i: a plain secp256k1 key (an EOA address on HyperCore). Recoverable from the seed,
 * never linked to the public wallet. Use one per position or per session (rotation).
 */
export declare function perpsAccount(keys: SottoKeys, accountIndex: number): PrivateKeyAccount;
export interface PerpsTransferKeys extends BridgeTransferKeys {
    /** seed-derived Elysium address that can complete / refund this transfer itself (gas from `planGasDrop`) */
    helper: PrivateKeyAccount;
}
/** One-time keys of transfer #j of account #i (fund, return or gas drop: one counter per account) */
export declare function perpsTransferKeys(keys: SottoKeys, accountIndex: number, transferIndex: number): PerpsTransferKeys;
/** the shielded note a funding refund / a return lands in (placeholder amount; the real one is the Shielded event) */
export declare function perpsTransferNote(keys: SottoKeys, accountIndex: number, transferIndex: number, token: Address, expected: bigint): Note;
/** USDC 6 decimals -> Relay HyperCore amount (8 decimals) */
export declare const toHyperCoreUnits: (usdc6: bigint) => bigint;
/** what the account may still receive through this path (0 when the cap is reached) */
export declare function fundingHeadroom(fundedSoFar: bigint, cap?: bigint): bigint;
/** throws unless `amount` is a standard nominal (unless allowed) and stays within the per-account cap */
export declare function assertFundingAllowed(amount: bigint, fundedSoFar: bigint, c?: Partial<PerpsFundingConfig> & {
    allowNonStandard?: boolean;
}): void;
export interface FundingSchedule {
    /** standard parts, largest first, each with its own random send time (ms epoch, increasing) */
    parts: {
        amount: bigint;
        notBefore: number;
    }[];
    /** what does not fit into standard parts (not funded) */
    remainder: bigint;
    /** what the cap cut off (not funded; use another account) */
    overCap: bigint;
}
/**
 * Split a wish into standard parts that fit under the account's cap, each at a random later time (CSPRNG).
 * Run each part with `planPerpsFunding` when its time comes (the Out deadline is set at planning time).
 */
export declare function schedulePerpsFunding(amount: bigint, o?: {
    now?: number;
    fundedSoFar?: bigint;
    config?: Partial<PerpsFundingConfig>;
}): FundingSchedule;
/** random time to send a return (ms epoch) */
export declare const schedulePerpsReturn: (o?: {
    now?: number;
    config?: Partial<PerpsFundingConfig>;
}) => number;
export interface PerpsEnds {
    /** ElysiumBridge address and its forwarderCodeHash() */
    elysiumBridge: Address;
    elysiumCodeHash: Hex;
    elysiumChainId?: number;
    /** Elysium USDC (default: Relay's) */
    usdc?: Address;
}
export interface PerpsFundingPlan {
    kind: 'perps-fund';
    accountIndex: number;
    transferIndex: number;
    /** the one-time Hyperliquid account that receives the USDC on HyperCore */
    account: Address;
    /** USDC (6 decimals) that goes into Relay */
    amount: bigint;
    /** HyperCore balance credited: perps (default) or spot */
    destination: 'perps' | 'spot';
    out: BridgeOut;
    outAddress: Address;
    /** refund note (shield on refund) */
    outSinkData: Hex;
    keys: PerpsTransferKeys;
    /** the vault transaction: withdraw `vaultAmount` of `out.token` to `ends.elysiumBridge` with `adapterData` */
    vaultAmount: bigint;
    adapterData: Hex;
    elysiumBridge: Address;
    /** least HyperCore credit (Relay units, 8 decimals) a quote must guarantee */
    minArrival8: bigint;
    /** planned as the first funding of a fresh account (the floor allows for the new-account fee) */
    newAccount: boolean;
}
/**
 * FUND: plan one standard funding of one-time account #accountIndex. Refuses non-standard amounts (unless
 * `allowNonStandard`) and anything over the account's cap (`fundedSoFar` = what this account already got through
 * this path; the wallet keeps it). `newAccount`: the recipient does not exist on HyperCore yet, so Relay's quote may
 * be lower by Hyperliquid's new-account fee (`newAccountFee`); default: true unless `fundedSoFar` > 0. Pass it
 * explicitly when known (a top-up of an account that was credited before = false; a first funding whose earlier
 * attempt was refunded = true).
 */
export declare function planPerpsFunding(keys: SottoKeys, ends: PerpsEnds, p: {
    accountIndex: number;
    transferIndex: number;
    amount: bigint;
    /** unix seconds */
    now: number;
    fundedSoFar?: bigint;
    /** the account does not exist on HyperCore yet (default: fundedSoFar is 0) */
    newAccount?: boolean;
    destination?: 'perps' | 'spot';
    allowNonStandard?: boolean;
    config?: Partial<PerpsFundingConfig>;
}): PerpsFundingPlan;
export interface PerpsReturnPlan {
    kind: 'perps-return';
    accountIndex: number;
    transferIndex: number;
    account: Address;
    /** USDC (6 decimals) the account sends to Relay */
    amount: bigint;
    /** HyperCore balance it leaves from: perps (default) or spot */
    source: 'perps' | 'spot';
    in: BridgeIn;
    inAddress: Address;
    /** the return note (shield on complete) */
    inSinkData: Hex;
    keys: PerpsTransferKeys;
    elysiumBridge: Address;
}
/**
 * RETURN: plan sending `amount` USDC from one-time account #accountIndex back into a new shielded note.
 * The In forwarder (Elysium) shields whatever Relay delivers (>= minArrival) until `openUntil`; later arrivals go to
 * the transfer's seed-derived fallback address.
 */
export declare function planPerpsReturn(keys: SottoKeys, ends: PerpsEnds, p: {
    accountIndex: number;
    transferIndex: number;
    amount: bigint;
    now: number;
    source?: 'perps' | 'spot';
    minArrival?: bigint;
    config?: Partial<PerpsFundingConfig>;
}): PerpsReturnPlan;
export interface GasDropPlan {
    kind: 'perps-gas';
    accountIndex: number;
    transferIndex: number;
    account: Address;
    /** USDC (6 decimals) the account spends */
    amount: bigint;
    /** seed-derived Elysium address that receives native HYPE (it can then call complete / refund itself) */
    helper: Address;
    /** least HYPE (wei) accepted */
    minHype: bigint;
}
/**
 * Optional, for when no keeper runs: buy a little native HYPE on Elysium for a seed-derived helper address, paid from
 * the one-time account on HyperCore (same Relay flow as a return; no public wallet involved). The helper then sends
 * `perpsCompleteCall` / `perpsRefundCall` itself. Default 1 USDC (~0.015 HYPE; one Elysium call costs ~0.00004 HYPE).
 */
export declare function planGasDrop(keys: SottoKeys, p: {
    accountIndex: number;
    transferIndex: number;
    amount?: bigint;
    minHype?: bigint;
}): GasDropPlan;
/** Relay quote body for a funding: Elysium USDC -> HyperCore USDC credited to the one-time account */
export declare function perpsFundingQuoteRequest(plan: PerpsFundingPlan): {
    user: `0x${string}`;
    recipient: `0x${string}`;
    refundTo: `0x${string}`;
    originChainId: number;
    destinationChainId: 1337;
    originCurrency: `0x${string}`;
    destinationCurrency: `0x${string}`;
    amount: string;
    tradeType: "EXACT_INPUT";
};
/** Relay quote body for a return: HyperCore USDC from the one-time account -> Elysium USDC to the In forwarder */
export declare function perpsReturnQuoteRequest(plan: PerpsReturnPlan): {
    user: `0x${string}`;
    recipient: `0x${string}`;
    refundTo: `0x${string}`;
    originChainId: 1337;
    destinationChainId: number;
    originCurrency: `0x${string}`;
    destinationCurrency: `0x${string}`;
    amount: string;
    tradeType: "EXACT_INPUT";
};
/** Relay quote body for a gas drop: HyperCore USDC -> native HYPE on Elysium for the helper */
export declare function gasDropQuoteRequest(plan: GasDropPlan, elysiumChainId?: number): {
    user: `0x${string}`;
    recipient: `0x${string}`;
    refundTo: `0x${string}`;
    originChainId: 1337;
    destinationChainId: number;
    originCurrency: `0x${string}`;
    destinationCurrency: Address;
    amount: string;
    tradeType: "EXACT_INPUT";
};
/**
 * Fetch a Relay quote for any of the bodies above: through the Sotto proxy (`proxyUrl`, services/bridge-keeper
 * `POST /v1/bridge/quote`: Relay sees the proxy's IP, the API key stays on the server) or directly (`relayApi` +
 * `apiKey`, Relay `/quote/v3`). The answer is untrusted: always pass it through the matching `check…` function.
 */
export declare function fetchPerpsQuote(body: object, opts?: RelayQuoteOptions): Promise<any>;
/**
 * Relay's orderId is the EIP-712 struct hash of the order (`Order`, version "v1", addresses and currencies as bytes).
 * Recomputing it binds what we check (payout, refunds) to what we sign or pay (the deposit id / nonce mapping id).
 * Checked against live quotes for 99901 -> 1337 and 1337 -> 99901 (test/fixtures-relay-hypercore.json).
 */
export declare const RELAY_ORDER_TYPES: {
    readonly Order: readonly [{
        readonly name: "version";
        readonly type: "string";
    }, {
        readonly name: "solverChainId";
        readonly type: "string";
    }, {
        readonly name: "solver";
        readonly type: "address";
    }, {
        readonly name: "salt";
        readonly type: "uint256";
    }, {
        readonly name: "inputs";
        readonly type: "Input[]";
    }, {
        readonly name: "output";
        readonly type: "Output";
    }, {
        readonly name: "fees";
        readonly type: "Fee[]";
    }];
    readonly Input: readonly [{
        readonly name: "payment";
        readonly type: "InputPayment";
    }, {
        readonly name: "refunds";
        readonly type: "InputRefund[]";
    }];
    readonly InputPayment: readonly [{
        readonly name: "chainId";
        readonly type: "string";
    }, {
        readonly name: "currency";
        readonly type: "bytes";
    }, {
        readonly name: "amount";
        readonly type: "uint256";
    }, {
        readonly name: "weight";
        readonly type: "uint256";
    }];
    readonly InputRefund: readonly [{
        readonly name: "chainId";
        readonly type: "string";
    }, {
        readonly name: "recipient";
        readonly type: "bytes";
    }, {
        readonly name: "currency";
        readonly type: "bytes";
    }, {
        readonly name: "minimumAmount";
        readonly type: "uint256";
    }, {
        readonly name: "deadline";
        readonly type: "uint32";
    }, {
        readonly name: "extraData";
        readonly type: "bytes";
    }];
    readonly Output: readonly [{
        readonly name: "chainId";
        readonly type: "string";
    }, {
        readonly name: "payments";
        readonly type: "OutputPayment[]";
    }, {
        readonly name: "deadline";
        readonly type: "uint32";
    }, {
        readonly name: "calls";
        readonly type: "bytes[]";
    }, {
        readonly name: "extraData";
        readonly type: "bytes";
    }];
    readonly OutputPayment: readonly [{
        readonly name: "recipient";
        readonly type: "bytes";
    }, {
        readonly name: "currency";
        readonly type: "bytes";
    }, {
        readonly name: "minimumAmount";
        readonly type: "uint256";
    }, {
        readonly name: "expectedAmount";
        readonly type: "uint256";
    }];
    readonly Fee: readonly [{
        readonly name: "recipientChainId";
        readonly type: "string";
    }, {
        readonly name: "recipient";
        readonly type: "bytes";
    }, {
        readonly name: "currencyChainId";
        readonly type: "string";
    }, {
        readonly name: "currency";
        readonly type: "bytes";
    }, {
        readonly name: "amount";
        readonly type: "uint256";
    }];
};
/** EIP-712 struct hash of a Relay v1 order (throws on anything malformed: such a quote is refused) */
export declare function relayOrderId(order: any): Hex;
/**
 * Limits on a Relay order beyond who gets paid (L-3): a refund must give back (nearly) everything, and the order must
 * settle soon. NOTE: live Relay quotes (test/fixtures-relay-hypercore.json, 2026-11-30) carry refund minimumAmount 0
 * and deadlines about 7 days out, so with these defaults such quotes are refused; relax them only deliberately.
 */
export interface RelayOrderPolicy {
    /** a refund must be at least (100% - this) of what it refunds: input amount (origin) / minimum payout (destination). Default 10,000 (not checked: Relay quotes carry 0) */
    refundMarginBps?: number;
    /** order and refund deadlines at most this far in the future (seconds). Default 8 days (Relay uses ~7) */
    maxDeadlineSec?: number;
    /** unix ms (default Date.now()) */
    now?: number;
}
/**
 * Defaults match what Relay actually signs (live quotes 2026-11-30): order deadlines about 7 days out and refund
 * minimumAmount 0, so a 1 h / 1% policy refused every real quote. What stays enforced: one input of the exact amount,
 * one payout to our recipient in the right currency with at least our minimum, no destination calls, refunds only to
 * the sender (origin) or our recipient (destination) in the expected currencies, deadlines in the future and at most
 * 8 days away. The refund AMOUNT is Relay's to decide (margin 10,000 bps = not checked); tighten per call if wanted.
 */
export declare const RELAY_ORDER_DEFAULTS: {
    readonly refundMarginBps: 10000;
    readonly maxDeadlineSec: number;
};
export interface CheckedFundingQuote {
    target: Address;
    data: Hex;
    requestId: Hex;
    orderId: Hex;
    /** HyperCore credit, Relay units (8 decimals) */
    minOut8: bigint;
    expectedOut8: bigint;
    /** Relay's fee in Elysium USDC (6 decimals), when the quote states it */
    relayFee?: bigint;
}
/**
 * Check a funding quote before the one-time signer authorises the forward. Throws unless: the deposit pays exactly
 * `amount` of Elysium USDC from the Out forwarder into an allowed Relay contract with id = the recomputed orderId;
 * the only payout is USDC (perps or spot as planned) to the one-time account on HyperCore, at least `minArrival8`;
 * no destination calls; refunds go to the Out forwarder (Elysium) or the one-time account (HyperCore).
 */
export declare function checkPerpsFundingQuote(quote: any, plan: PerpsFundingPlan, allowedTargets?: Address[], policy?: RelayOrderPolicy): CheckedFundingQuote;
/** what a Relay quote for an Out forwarder deposit must pay: whom, where, in which currency, at least how much */
export interface ForwarderQuoteExpect {
    out: BridgeOut;
    outAddress: Address;
    /** Relay chain slug of the destination ('hyperliquid', 'hyperevm', 'elysium') */
    destSlug: string;
    recipient: Address;
    destCurrency: Hex | Address;
    /** least payout, in Relay units of the destination currency */
    minOut: bigint;
}
/**
 * Check any quote that an Out forwarder on Elysium pays (perps funding to HyperCore, a private send to HyperEVM):
 * the deposit pays exactly `out.amount` of `out.token` from the Out forwarder into an allowed Relay contract with
 * id = the recomputed orderId; the only payout goes to `recipient` in `destCurrency`, at least `minOut`; no
 * destination calls; refunds go to the Out forwarder (origin) or the recipient (destination).
 */
export declare function checkForwarderQuote(quote: any, plan: ForwarderQuoteExpect, allowedTargets?: Address[], policy?: RelayOrderPolicy): CheckedFundingQuote;
export interface SendAssetAction {
    type: 'sendAsset';
    hyperliquidChain: 'Mainnet' | 'Testnet';
    destination: string;
    sourceDex: string;
    destinationDex: string;
    token: string;
    amount: string;
    fromSubAccount: string;
    nonce: number;
}
export interface CheckedHyperCoreQuote {
    requestId: Hex;
    orderId: Hex;
    /** the HyperCore nonce shared by the nonce mapping and the sendAsset */
    nonce: number;
    /** Relay NonceMapping (authorize step): EIP-712 domain chain id and the /authorize body */
    authorize: {
        domainChainId: number;
        body: Record<string, unknown>;
    };
    /** the exact sendAsset to sign (without signatureChainId) */
    sendAsset: SendAssetAction;
    /** destination units (Elysium USDC 6 decimals, or HYPE wei) */
    minOut: bigint;
    expectedOut: bigint;
}
/**
 * The `sendAsset` dexes a HyperCore-origin quote must use for a plan's source balance: from the perps balance
 * (sourceDex "") into Relay's perps balance (destinationDex ""), as in every live quote (PERPS-A.md 2); from spot
 * ("spot") into Relay's spot balance ("spot"; UNVERIFIED live, no spot-origin quote observed).
 */
export declare const hyperCoreSendDexes: (source: "perps" | "spot") => {
    sourceDex: string;
    destinationDex: string;
};
/**
 * Check a quote whose origin is HyperCore (return or gas drop). Throws unless: the authorize step maps
 * (account, nonce) to the recomputed orderId; the deposit is a sendAsset of exactly `amount8` USDC from the account's
 * own balance (no sub-account) to Relay's HyperCore depository with the same nonce, between exactly the dexes the plan
 * expects (`sourceDex` / `destinationDex`, default `hyperCoreSendDexes(source)`); the only payout is
 * `destCurrency` to `recipient` on the destination chain, at least `minOut`; no destination calls; refunds go back
 * to the account (HyperCore) or to the recipient (destination).
 */
export declare function checkHyperCoreQuote(quote: any, e: {
    account: Address;
    amount8: bigint;
    source: 'perps' | 'spot';
    recipient: Address;
    destinationChainId: number;
    destCurrency: Address;
    minOut: bigint;
    now?: number;
    depositories?: Address[];
    mainnet?: boolean;
    /** the sendAsset dexes the plan expects (default: hyperCoreSendDexes(source)) */
    sourceDex?: string;
    destinationDex?: string;
} & Omit<RelayOrderPolicy, 'now'>): CheckedHyperCoreQuote;
/** checkHyperCoreQuote for a return: payout = Elysium USDC to the In forwarder, at least In.minAmount */
export declare function checkPerpsReturnQuote(quote: any, plan: PerpsReturnPlan, o?: {
    now?: number;
    depositories?: Address[];
} & RelayOrderPolicy): CheckedHyperCoreQuote;
/** checkHyperCoreQuote for a gas drop: payout = native HYPE to the helper */
export declare function checkGasDropQuote(quote: any, plan: GasDropPlan, o?: {
    now?: number;
    elysiumChainId?: number;
} & RelayOrderPolicy): CheckedHyperCoreQuote;
/** exact decimal string -> integer units; throws on more decimals than `d` or anything not a plain number */
export declare function parseDecimal(s: unknown, d: number): bigint;
/** like parseDecimal but drops extra decimals (balances: never round up what can be sent) */
export declare function parseDecimalFloor(s: string, d: number): bigint;
/** EIP-712 chain id for HyperCore user-signed actions: any works; this is the official SDK's (0x66eee) */
export declare const HYPERCORE_SIGNATURE_CHAIN_ID = "0x66eee";
export declare const SEND_ASSET_TYPES: readonly [{
    readonly name: "hyperliquidChain";
    readonly type: "string";
}, {
    readonly name: "destination";
    readonly type: "string";
}, {
    readonly name: "sourceDex";
    readonly type: "string";
}, {
    readonly name: "destinationDex";
    readonly type: "string";
}, {
    readonly name: "token";
    readonly type: "string";
}, {
    readonly name: "amount";
    readonly type: "string";
}, {
    readonly name: "fromSubAccount";
    readonly type: "string";
}, {
    readonly name: "nonce";
    readonly type: "uint64";
}];
export declare const USD_CLASS_TRANSFER_TYPES: readonly [{
    readonly name: "hyperliquidChain";
    readonly type: "string";
}, {
    readonly name: "amount";
    readonly type: "string";
}, {
    readonly name: "toPerp";
    readonly type: "bool";
}, {
    readonly name: "nonce";
    readonly type: "uint64";
}];
export declare const USD_SEND_TYPES: readonly [{
    readonly name: "hyperliquidChain";
    readonly type: "string";
}, {
    readonly name: "destination";
    readonly type: "string";
}, {
    readonly name: "amount";
    readonly type: "string";
}, {
    readonly name: "time";
    readonly type: "uint64";
}];
export interface HyperCoreSignature {
    r: Hex;
    s: Hex;
    v: number;
}
export interface HyperCoreExchangeBody {
    action: Record<string, unknown>;
    nonce: number;
    signature: HyperCoreSignature;
}
/**
 * Sign a HyperCore user-signed action (domain HyperliquidSignTransaction v1, the official SDK's
 * `sign_user_signed_action`). Returns the /exchange body. Mirrors packages/sdk/src/hyperliquid.ts on purpose (that
 * file belongs to the trading SDK); the vectors in test/fixtures-hyperliquid.json cover both.
 */
export declare function signHyperCoreUserAction(signer: PrivateKeyAccount, action: Record<string, unknown>, types: readonly {
    name: string;
    type: string;
}[], primaryType: string, nonce: number, signatureChainId?: string): Promise<HyperCoreExchangeBody>;
export declare const NONCE_MAPPING_TYPES: {
    readonly NonceMapping: readonly [{
        readonly name: "chainId";
        readonly type: "string";
    }, {
        readonly name: "wallet";
        readonly type: "address";
    }, {
        readonly name: "depositor";
        readonly type: "address";
    }, {
        readonly name: "id";
        readonly type: "bytes32";
    }, {
        readonly name: "nonce";
        readonly type: "uint256";
    }];
};
export declare function nonceMappingTypedData(q: CheckedHyperCoreQuote, account: Address): {
    domain: TypedDataDomain;
    types: {
        readonly NonceMapping: readonly [{
            readonly name: "chainId";
            readonly type: "string";
        }, {
            readonly name: "wallet";
            readonly type: "address";
        }, {
            readonly name: "depositor";
            readonly type: "address";
        }, {
            readonly name: "id";
            readonly type: "bytes32";
        }, {
            readonly name: "nonce";
            readonly type: "uint256";
        }];
    };
    primaryType: "NonceMapping";
    message: {
        chainId: "hyperliquid";
        wallet: `0x${string}`;
        depositor: `0x${string}`;
        id: `0x${string}`;
        nonce: bigint;
    };
};
export interface SignedHyperCoreDeposit {
    requestId: Hex;
    /** POST to Relay /authorize?signature=… (or the keeper's /v1/bridge/authorize) FIRST */
    authorize: {
        signature: Hex;
        body: Record<string, unknown>;
    };
    /** then POST to Hyperliquid /exchange (anyone may submit it; valid for ~1 day around the nonce) */
    exchange: HyperCoreExchangeBody;
}
/** The one-time account signs both halves of a checked HyperCore-origin quote. No gas, no HYPE needed. */
export declare function signHyperCoreDeposit(account: PrivateKeyAccount, q: CheckedHyperCoreQuote): Promise<SignedHyperCoreDeposit>;
/** Move USDC between the account's spot and perps balances (e.g. before a return from perps). Signed, not sent. */
export declare function signUsdClassTransfer(account: PrivateKeyAccount, amount6: bigint, toPerp: boolean, nonce: number, mainnet?: boolean): Promise<HyperCoreExchangeBody>;
/** 6-decimal USDC -> Hyperliquid amount string ("12.5") */
export declare function formatUsdc(amount6: bigint): string;
export interface SubmitOptions {
    /** Sotto keeper (`POST /v1/bridge/authorize`): Relay sees the keeper's IP and its API key */
    proxyUrl?: string;
    /** direct Relay (`POST /authorize`), e.g. when the keeper is down */
    relayApi?: string;
    apiKey?: string;
    /** Hyperliquid API base for /exchange; point it at the trading SDK's HL proxy to hide the IP (default api.hyperliquid.xyz) */
    hyperliquidApi?: string;
    fetch?: typeof fetch;
}
/** Post the nonce mapping to Relay, then the sendAsset to Hyperliquid. Throws if either is refused. */
export declare function submitHyperCoreDeposit(s: SignedHyperCoreDeposit, o?: SubmitOptions): Promise<{
    requestId: Hex;
}>;
/** keeper job for a funding (same shape as bridge.ts keeperOutJob: one-time data only) */
export declare function perpsFundingKeeperJob(plan: PerpsFundingPlan, q: CheckedFundingQuote, signature: Hex, notBefore?: number): {
    kind: "out";
    out: Record<string, string>;
    sinkData: `0x${string}`;
    target: `0x${string}`;
    data: `0x${string}`;
    signature: `0x${string}`;
    relayRequestId: `0x${string}`;
    notBefore: number;
};
/** keeper job for a return (In forwarder on Elysium; same shape as bridge.ts keeperInJob) */
export declare function perpsReturnKeeperJob(plan: PerpsReturnPlan): {
    kind: "in";
    in: Record<string, string>;
    sinkData: `0x${string}`;
};
/** The one-time signer authorises exactly the checked Relay deposit for this Out forwarder */
export declare function signPerpsFunding(plan: PerpsFundingPlan, q: CheckedFundingQuote): Promise<Hex>;
/** calldata anyone (keeper, a third party, the helper) can send to the ElysiumBridge */
export declare const perpsForwardCall: (plan: PerpsFundingPlan, q: CheckedFundingQuote, signature: Hex) => {
    to: `0x${string}`;
    data: `0x${string}`;
};
export declare const perpsRefundCall: (plan: PerpsFundingPlan) => {
    to: `0x${string}`;
    data: `0x${string}`;
};
export declare const perpsCompleteCall: (plan: PerpsReturnPlan) => {
    to: `0x${string}`;
    data: `0x${string}`;
};
export declare const perpsRescueInCall: (plan: PerpsReturnPlan) => {
    to: `0x${string}`;
    data: `0x${string}`;
};
export type HyperCoreInfo = (body: unknown) => Promise<any>;
/** default /info reader (pass the trading SDK's proxy instead to keep the IP away from Hyperliquid) */
export declare const hyperCoreInfo: (api?: string, f?: typeof fetch) => HyperCoreInfo;
/** USDC the account can send back now (6 decimals): perps `withdrawable` and free spot USDC */
export declare function perpsAccountBalance(info: HyperCoreInfo, account: Address): Promise<{
    perps: bigint;
    spot: bigint;
}>;
/**
 * Recovery: find the one-time accounts this seed has used (any ledger entry), scanning indexes until `gap`
 * consecutive unused ones. Each query reveals the address to whoever serves `info`: use the trading SDK's proxy.
 */
export declare function scanPerpsAccounts(keys: SottoKeys, info: HyperCoreInfo, o?: {
    gap?: number;
    start?: number;
    max?: number;
}): Promise<{
    index: number;
    address: Address;
}[]>;
export interface PerpsCostBreakdown {
    /** what leaves the vault note (USDC 6 decimals): amount + keeper fee + bridge fee */
    vaultOutflow: bigint;
    bridgeFee: bigint;
    keeperFee: bigint;
    /** Relay's fee (from the quote) */
    relayFee: bigint;
    /** expected HyperCore credit (USDC 6 decimals, from the quote) */
    expectedCredit: bigint;
}
/** funding costs from a plan and its checked quote (the vault relayer's own gas fee comes on top) */
export declare function perpsFundingCosts(plan: PerpsFundingPlan, q: CheckedFundingQuote, bridgeFeeBps?: bigint): PerpsCostBreakdown;
/** the note a return produces: (arrival - keeper fee) minus the bridge fee */
export declare function perpsReturnNoteAmount(arrival: bigint, plan: PerpsReturnPlan, bridgeFeeBps?: bigint): bigint;
