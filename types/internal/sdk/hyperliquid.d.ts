/**
 * Hyperliquid trading from a private (stealth) account: the layer under the terminal's /perps page.
 *
 *   const stealth = stealthAccount(keys, 0)            // the private HL account (funded by the solver / escrow)
 *   const agent = agentAccount(keys, 0)                // trade-only API wallet, also derived from the Sotto seed
 *   const hl = new HyperliquidClient()                 // mainnet; { testnet: true } for testnet
 *   await approveAgent(hl, stealth, agent.address)     // once per account: the stealth key never signs orders
 *   const t = new HyperliquidTrader(hl, stealth.address, agent)
 *   await t.setLeverage('ETH', 3); await t.marketOpen('ETH', true, 0.01); await t.positions(); await t.marketClose('ETH')
 *   subscribe(hl, { type: 'l2Book', coin: 'ETH' }, (book) => …)   // live data straight from the browser
 *
 * The user's public wallet never touches Hyperliquid: orders are signed by the agent key, money moves are signed by
 * the stealth key, both recoverable from the Sotto seed. Signing matches hyperliquid-python-sdk (cross-checked in
 * test/hyperliquid.test.ts against vectors produced by the official SDK). *
 * Variant A (docs/TRADING-A.md) builds on the signing layer here: hlTrading.ts (markets incl. HIP-3 + spot, orders with
 * builder fee, notional cap, reads) and hlAccounts.ts (rotation, recovery, close-and-return). It signs with the one-time
 * account itself, no agent key.
 */
import { type Address, type Hex } from 'viem';
import { type PrivateKeyAccount } from 'viem/accounts';
import { SottoKeys } from './keys.js';
export declare const HL_API: {
    readonly mainnet: "https://api.hyperliquid.xyz";
    readonly testnet: "https://api.hyperliquid-testnet.xyz";
};
export declare const HL_WS: {
    readonly mainnet: "wss://api.hyperliquid.xyz/ws";
    readonly testnet: "wss://api.hyperliquid-testnet.xyz/ws";
};
/** Trade-only agent (API wallet) for stealth account #i: can place/cancel orders, cannot move funds */
export declare function agentAccount(keys: SottoKeys, index: number): PrivateKeyAccount;
export declare function msgpackEncode(value: unknown): Uint8Array;
export interface HlSignature {
    r: Hex;
    s: Hex;
    v: number;
}
/** keccak(msgpack(action) ‖ nonce ‖ vault flag [‖ expiresAfter]) as in the official SDK */
export declare function actionHash(action: unknown, nonce: number, vault?: Address | null, expiresAfter?: number): Hex;
/** Sign an exchange (L1) action: orders, cancels, leverage. Signed by the agent (or the account itself). */
export declare function signL1Action(signer: PrivateKeyAccount, action: unknown, nonce: number, mainnet: boolean, vault?: Address | null, expiresAfter?: number): Promise<HlSignature>;
/** Sign a user action (approveAgent, usdSend, withdraw…). Mutates `action` with signatureChainId + hyperliquidChain. */
export declare function signUserAction(signer: PrivateKeyAccount, action: Record<string, unknown>, types: {
    name: string;
    type: string;
}[], primaryType: string, mainnet: boolean): Promise<HlSignature>;
/**
 * EIP-712 field lists of the user-signed actions ("HyperliquidTransaction:<Name>"), exactly as in
 * hyperliquid-python-sdk utils/signing.py. Checked against vectors from that SDK (test/hlTrading.test.ts).
 */
export declare const HL_USER_SIGNED: {
    readonly usdSend: {
        readonly primaryType: "HyperliquidTransaction:UsdSend";
        readonly types: readonly [{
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
    };
    readonly spotSend: {
        readonly primaryType: "HyperliquidTransaction:SpotSend";
        readonly types: readonly [{
            readonly name: "hyperliquidChain";
            readonly type: "string";
        }, {
            readonly name: "destination";
            readonly type: "string";
        }, {
            readonly name: "token";
            readonly type: "string";
        }, {
            readonly name: "amount";
            readonly type: "string";
        }, {
            readonly name: "time";
            readonly type: "uint64";
        }];
    };
    readonly withdraw3: {
        readonly primaryType: "HyperliquidTransaction:Withdraw";
        readonly types: readonly [{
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
    };
    readonly usdClassTransfer: {
        readonly primaryType: "HyperliquidTransaction:UsdClassTransfer";
        readonly types: readonly [{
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
    };
    readonly sendAsset: {
        readonly primaryType: "HyperliquidTransaction:SendAsset";
        readonly types: readonly [{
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
    };
    readonly approveAgent: {
        readonly primaryType: "HyperliquidTransaction:ApproveAgent";
        readonly types: readonly [{
            readonly name: "hyperliquidChain";
            readonly type: "string";
        }, {
            readonly name: "agentAddress";
            readonly type: "address";
        }, {
            readonly name: "agentName";
            readonly type: "string";
        }, {
            readonly name: "nonce";
            readonly type: "uint64";
        }];
    };
    readonly approveBuilderFee: {
        readonly primaryType: "HyperliquidTransaction:ApproveBuilderFee";
        readonly types: readonly [{
            readonly name: "hyperliquidChain";
            readonly type: "string";
        }, {
            readonly name: "maxFeeRate";
            readonly type: "string";
        }, {
            readonly name: "builder";
            readonly type: "address";
        }, {
            readonly name: "nonce";
            readonly type: "uint64";
        }];
    };
    readonly userSetAbstraction: {
        readonly primaryType: "HyperliquidTransaction:UserSetAbstraction";
        readonly types: readonly [{
            readonly name: "hyperliquidChain";
            readonly type: "string";
        }, {
            readonly name: "user";
            readonly type: "address";
        }, {
            readonly name: "abstraction";
            readonly type: "string";
        }, {
            readonly name: "nonce";
            readonly type: "uint64";
        }];
    };
};
export type HlUserSignedType = keyof typeof HL_USER_SIGNED;
/** Sign a user-signed action by its `type` (adds signatureChainId + hyperliquidChain to `action`, like the official SDK) */
export declare function signUserSignedAction(signer: PrivateKeyAccount, action: Record<string, unknown> & {
    type: HlUserSignedType;
}, mainnet: boolean): Promise<HlSignature>;
/** float -> wire string: 8 decimals max, trailing zeros removed ("1.50000000" -> "1.5") */
export declare function floatToWire(x: number | string): string;
/** price: 5 significant figures (integers always allowed), at most (6 - szDecimals) decimals for perps (8 for spot) */
export declare function roundPrice(px: number, szDecimals: number, spot?: boolean): number;
export declare const roundSize: (sz: number, szDecimals: number) => number;
export interface PerpAsset {
    name: string;
    szDecimals: number;
    maxLeverage: number;
    index: number;
    onlyIsolated?: boolean;
}
/** waits between retries of an /info read the hl-proxy refused as busy (about 25 s in total) */
export declare let INFO_BUSY_BACKOFF_MS: number[];
export declare const setInfoBusyBackoff: (ms: number[]) => void;
export declare class HyperliquidClient {
    readonly api: string;
    readonly ws: string;
    readonly mainnet: boolean;
    private metaCache?;
    constructor(o?: {
        testnet?: boolean;
        api?: string;
        ws?: string;
        fetch?: typeof fetch;
    });
    private fetchImpl;
    info<T = any>(body: unknown): Promise<T>;
    /**
     * POST /exchange and return Hyperliquid's JSON as is ({ status: 'ok' | 'err', response }). Throws only on transport
     * errors or a non-JSON answer. `expiresAfter` (ms) makes Hyperliquid reject the action after that time.
     */
    exchangeRaw(action: unknown, signature: HlSignature, nonce: number, vaultAddress?: Address | null, expiresAfter?: number): Promise<any>;
    /** POST /exchange; throws on any error, including per-order errors */
    exchange(action: unknown, signature: HlSignature, nonce: number, vaultAddress?: Address | null): Promise<any>;
    meta(): Promise<PerpAsset[]>;
    asset(coin: string): Promise<PerpAsset>;
    allMids: () => Promise<Record<string, string>>;
    l2Book: (coin: string) => Promise<{
        coin: string;
        levels: [{
            px: string;
            sz: string;
            n: number;
        }[], {
            px: string;
            sz: string;
            n: number;
        }[]];
    }>;
    userState: (user: Address) => Promise<any>;
    openOrders: (user: Address) => Promise<any[]>;
    userFills: (user: Address) => Promise<any[]>;
    userFunding: (user: Address, startTime: number, endTime?: number) => Promise<any[]>;
    /** spot balances (USDC sent to a new account can land here) */
    spotState: (user: Address) => Promise<{
        balances: {
            coin: string;
            total: string;
            hold: string;
        }[];
    }>;
    /** registered agents (API wallets) of an account */
    extraAgents: (user: Address) => Promise<{
        name: string;
        address: Address;
        validUntil: number;
    }[]>;
}
/** strictly increasing ms timestamps (Hyperliquid rejects reused nonces) */
export declare const nextNonce: () => number;
/** Let `agent` trade for `account` (cannot withdraw). Signed once by the stealth account. */
export declare function approveAgent(hl: HyperliquidClient, account: PrivateKeyAccount, agent: Address, name?: string): Promise<any>;
/** USDC transfer on HyperCore from the stealth account (e.g. back to the solver for a Sotto return) */
export declare function usdSend(hl: HyperliquidClient, account: PrivateKeyAccount, destination: Address, amount: string): Promise<any>;
/** Move USDC between the spot and perps balances of the stealth account */
export declare function usdClassTransfer(hl: HyperliquidClient, account: PrivateKeyAccount, amount: string, toPerp: boolean): Promise<any>;
export type Tif = 'Gtc' | 'Ioc' | 'Alo';
export interface OrderResult {
    oid: number;
    status: 'resting' | 'filled';
    filledSize?: string;
    avgPx?: string;
}
export interface Position {
    coin: string;
    size: number;
    side: 'long' | 'short';
    entryPx: number;
    positionValue: number;
    unrealizedPnl: number;
    returnOnEquity: number;
    liquidationPx: number | null;
    leverage: number;
    leverageType: 'cross' | 'isolated';
    marginUsed: number;
    fundingSinceOpen: number;
}
export declare class HyperliquidTrader {
    readonly hl: HyperliquidClient;
    readonly user: Address;
    readonly agent: PrivateKeyAccount;
    constructor(hl: HyperliquidClient, user: Address, agent: PrivateKeyAccount);
    private send;
    /** Limit order (tif Gtc / Ioc / Alo = post-only). Sizes in coin units, prices in USD; rounded to the market's rules. */
    order(o: {
        coin: string;
        isBuy: boolean;
        size: number;
        price: number;
        tif?: Tif;
        reduceOnly?: boolean;
        cloid?: Hex;
    }): Promise<OrderResult>;
    /** Market order = aggressive IOC limit at mid ± slippage (default 5%, like the official SDK) */
    marketOpen(coin: string, isBuy: boolean, size: number, slippage?: number): Promise<OrderResult>;
    /** Close the whole position (or `size` of it) with a reduce-only market order */
    marketClose(coin: string, size?: number, slippage?: number): Promise<OrderResult>;
    cancel(coin: string, oid: number): Promise<any>;
    /** cancel every open order (optionally only one coin) */
    cancelAll(coin?: string): Promise<any>;
    setLeverage(coin: string, leverage: number, isCross?: boolean): Promise<any>;
    /** account equity, free margin, used margin (USD) */
    account(): Promise<{
        equity: number;
        withdrawable: number;
        marginUsed: number;
        positionValue: number;
    }>;
    positions(): Promise<Position[]>;
    /** distance from the mark (mid) to the liquidation price, per position; `warn` when closer than `warnPct` */
    liquidationRisk(warnPct?: number): Promise<{
        coin: string;
        side: "long" | "short";
        mark: number;
        liquidationPx: number | null;
        distancePct: number | null;
        warn: boolean;
    }[]>;
    openOrders: () => Promise<any[]>;
    fills: () => Promise<any[]>;
    funding: (sinceMs: number) => Promise<any[]>;
}
export type HlSubscription = {
    type: 'allMids';
} | {
    type: 'l2Book';
    coin: string;
} | {
    type: 'trades';
    coin: string;
} | {
    type: 'userFills';
    user: Address;
} | {
    type: 'orderUpdates';
    user: Address;
} | {
    type: 'webData2';
    user: Address;
} | {
    type: 'userFundings';
    user: Address;
} | {
    type: 'candle';
    coin: string;
    interval: string;
};
/** Subscribe to a Hyperliquid WebSocket feed; returns `close()`. Reconnects automatically. */
export declare function subscribe(hl: HyperliquidClient, subscription: HlSubscription, onData: (data: any) => void, onError?: (e: unknown) => void): () => void;
