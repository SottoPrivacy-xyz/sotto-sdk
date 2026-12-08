/**
 * Sotto Connect client for the official site (sottoprivacy.xyz): types for every `sotto_*` method and event of the Sotto
 * extension, the error codes, `findSottoProvider()` (EIP-6963 discovery by rdns) and a small typed wrapper.
 * Contract: sotto-connect-api.md. Implementation: apps/extension/src/background/connect.ts.
 *
 *   const found = await findSottoProvider()
 *   if (!found) showInstallCta()
 *   const sotto = new SottoConnectClient(found.provider)
 *   const { balancesShared } = await sotto.connect({ wantBalances: true })
 *   const off = sotto.on('sotto_balancesChanged', () => refresh())
 *
 * Browser-only at runtime (EIP-6963 events on `window`); importing it elsewhere is harmless. No dependencies.
 * Amounts are decimal strings of base units unless the name ends in `Usd` (then a USD number).
 */
/** EIP-6963 `info.rdns` of the Sotto extension (apps/extension/src/brand.ts `rdns`) */
export declare const SOTTO_RDNS = "xyz.sottoprivacy.wallet";
/** error codes of sotto_* requests (`error.code`) */
export declare const SOTTO_ERRORS: {
    /** the user rejected the window */
    readonly userRejected: 4001;
    /** not an official origin, not connected, no session, or balances not shared */
    readonly unauthorized: 4100;
    readonly unsupportedMethod: 4200;
    /** the extension is locked */
    readonly locked: 4900;
    readonly invalidParams: -32602;
    /** resource busy (a connect window is already open) */
    readonly pending: -32002;
    readonly internal: -32603;
    /** session spend cap / kind not allowed in the session / the $5k perps notional cap */
    readonly limitExceeded: 5001;
    /** quote expired or the price moved beyond its minOut: get a new quote */
    readonly quoteExpired: 5002;
    /** relayer / indexer / hl-proxy / keeper unreachable, no route, no USD price */
    readonly serviceUnavailable: 5003;
    /**
     * a trade reached the relayer and may still go through (data.sent 'unknown', data.refused, data.hash), or an earlier equal
     * try went through (data.reason 'EARLIER_LANDED', data.hash): look before trying again
     */
    readonly outcomeUnknown: 5004;
};
export type SottoErrorCode = (typeof SOTTO_ERRORS)[keyof typeof SOTTO_ERRORS];
export type SottoSessionKind = 'swap' | 'ticket' | 'perps';
export interface SottoSession {
    id: string;
    origin: string;
    kinds: SottoSessionKind[];
    maxSpendUsd: number;
    /** USD (at quote time) put into trades so far: buys, swaps, perps funding, perps order margin. Sells are not counted */
    spentUsd: number;
    /** ms since epoch */
    expiresAt: number;
}
/**
 * what the wallet can do on this network. 'hlSpot' (spot orders through sotto_perpsOrder) and 'hyperevm'
 * (sotto_hyperEvmQuote / sotto_hyperEvmSend) arrived with extension 1.0.10: an older wallet lacks them.
 * 'hyperevmHype': sotto_hyperEvmQuote accepts `asset: 'HYPE'` (the recipient gets native HYPE); never send `asset`
 * to a wallet without it (an older one would ignore it and pay out USDC).
 * 'dapp': the small tier of third-party sites (their client is @sottoprivacy/sdk/dapp); never reported to the official site.
 */
export type SottoCapability = 'swap' | 'tickets' | 'perps' | 'perpsFunding' | 'balances' | 'hlSpot' | 'hyperevm' | 'hyperevmHype' | 'dapp';
/** what the recipient gets on HyperEVM (the private balance pays USDC either way) */
export type SottoHyperEvmAsset = 'USDC' | 'HYPE';
export interface SottoConnectResult {
    version: string;
    /** the wallet's selected public account (also granted for eth_accounts) */
    publicAddress: `0x${string}`;
    capabilities: SottoCapability[];
    balancesShared: boolean;
}
export interface SottoState {
    locked: boolean;
    connected: boolean;
    balancesShared: boolean;
    session: SottoSession | null;
    /** connected sites, wallets from extension 1.0.10 on: the Connect version and the capabilities (as sotto_connect) */
    version?: string;
    capabilities?: SottoCapability[];
}
export interface SottoBalance {
    token: `0x${string}`;
    symbol: string;
    decimals: number;
    amount: string;
    /** USD value when the wallet has a fresh price (always for WHYPE / USDC when available) */
    usd?: number;
}
export interface SottoQuoteParams {
    tokenIn: `0x${string}`;
    tokenOut: `0x${string}`;
    amountIn: string;
    /** default 300 (3 %), 1..1000 */
    slippageBps?: number;
}
export interface SottoQuote {
    quoteId: string;
    /**
     * the most that leaves the balance of tokenIn: the requested amount rounded for privacy (privacy audit #3), and the
     * relayer fee when tokenIn pays it (no `gasFee` then); absent from older wallets
     */
    amountIn?: string;
    /** expected output, after the 0.3 % swap fee */
    amountOut: string;
    /** the swap with this quote never returns less */
    minOut: string;
    /** the 0.3 % swap fee, in tokenIn */
    feeAmount: string;
    /** the relayer fee: the MOST the swap pays from a private WHYPE note (absent: it is part of amountIn) */
    gasFee?: string;
    /** how many transactions the swap may take when it is more than one (notes are merged first) */
    transactions?: number;
    route: string;
    /** ms since epoch; a quote can be executed once, until then */
    expiresAt: number;
    /** USD value of amountIn (what a session counts) */
    usd?: number;
}
export type SottoSwapParams = {
    quoteId: string;
} | (SottoQuoteParams & {
    slippageBps: number;
});
export interface SottoSwapResult {
    hash: `0x${string}`;
    /** failures are thrown (v1.1): a returned result was included on chain */
    status: 'included';
    viaTicket: boolean;
    /** the quote the swap ran with (the exact output stays private in your notes; there is no `amountOut`) */
    expectedOut: string;
}
export type SottoTicketParams = {
    side: 'buy';
    token: `0x${string}`;
    amountIn: string;
} | {
    side: 'sell';
    token: `0x${string}`;
    sellAll: true;
}
/** 10000 = 100 %, 5000 = 50 % (the sizes with pre-proved sell tickets) */
 | {
    side: 'sell';
    token: `0x${string}`;
    fractionBps: number;
}
/** converted to a share of the private balance of the token (slower: reads the balance first) */
 | {
    side: 'sell';
    token: `0x${string}`;
    amountIn: string;
};
export interface SottoTicketResult {
    hash: `0x${string}`;
    /** failures are thrown (v1.1): a returned result was included on chain */
    status: 'included';
    /** true = a pre-proved ticket was used (no proof at click) */
    viaTicket: boolean;
    /** time inside the extension, request to inclusion */
    ms: number;
}
/** the standard ticket sizes in WHYPE base units (0.1 / 0.5 / 1 / 5 WHYPE) */
export declare const SOTTO_TICKET_SIZES: readonly ["100000000000000000", "500000000000000000", "1000000000000000000", "5000000000000000000"];
export interface SottoStartSessionParams {
    maxSpendUsd: number;
    /** 60..28800 (8 h) */
    ttlSec: number;
    kinds: SottoSessionKind[];
}
/** one open perp position of the one-time account (hlTrading HlPosition; numbers, USD unless noted) */
export interface SottoPerpsPosition {
    /** Hyperliquid coin id: 'BTC', 'xyz:TSLA' */
    coin: string;
    /** '' = main perps dex, else the HIP-3 dex */
    dex: string;
    /** display name */
    name: string;
    side: 'long' | 'short';
    /** absolute size in coin units */
    size: number;
    /** signed size (negative = short) */
    szi: number;
    entryPx: number;
    positionValue: number;
    unrealizedPnl: number;
    returnOnEquity: number;
    liquidationPx: number | null;
    leverage: number;
    leverageType: 'cross' | 'isolated';
    marginUsed: number;
    fundingSinceOpen: number;
    maxLeverage: number;
}
/** a resting order of the one-time account (hlTrading HlOpenOrder) */
export interface SottoPerpsOpenOrder {
    coin: string;
    dex: string;
    oid: number;
    cloid?: `0x${string}`;
    side: 'buy' | 'sell';
    limitPx: number;
    size: number;
    origSize: number;
    reduceOnly: boolean;
    /** 'Limit', 'Take Profit Market', 'Stop Market', ... */
    orderType: string;
    tif: string | null;
    isTrigger: boolean;
    triggerPx: number | null;
    triggerCondition: string | null;
    isPositionTpsl: boolean;
    timestamp: number;
}
/** a fill of the one-time account (newest first, at most 50) */
export interface SottoPerpsFill {
    coin: string;
    name: string;
    side: 'buy' | 'sell';
    px: number;
    sz: number;
    /** ms since epoch */
    time: number;
    /** USDC, incl. our builder fee */
    fee: number;
    builderFee: number;
    closedPnl: number;
    /** 'Open Long', 'Close Short', ... */
    dir: string;
}
/** a perps money job (vault -> one-time account, or back); `amount` in USDC base units (6 decimals) */
export interface SottoPerpsJob {
    id: string;
    kind: 'fund' | 'return';
    amount: string;
    stage: string;
    createdAt: number;
    updatedAt: number;
    /** why the job failed or is waiting (shown to the user) */
    error?: string;
}
/**
 * sotto_prepareDeposit: the vault call for a deposit PAID BY ANOTHER WALLET (MetaMask, Rabby…) into this Sotto
 * wallet. The paying wallet sends `approve(vault, amount)` (ERC-20) and then `shield(token, amount, notePubkey,
 * blinding, encryptedOutput)` with `notes[0]`, or `shieldTwo(token, notes[0], notes[1])` for a split gas note.
 */
export interface SottoPreparedDeposit {
    chainId: number;
    vault: `0x${string}`;
    token: `0x${string}`;
    amount: string;
    method: 'shield' | 'shieldTwo';
    notes: {
        amount: string;
        notePubkey: string;
        blinding: string;
        encryptedOutput: `0x${string}`;
    }[];
}
/** sotto_exitPreview: what a public exit / swap of `amount` really uses, and the wallet's privacy warnings */
export interface SottoExitPreview {
    amount: string;
    requested: string;
    rounded: boolean;
    leftover: string;
    warnings: {
        code: string;
        level: string;
        message: string;
    }[];
}
export interface SottoPerpsState {
    /** the active one-time Hyperliquid account, or null before the first funding */
    account: `0x${string}` | null;
    /** USD, all dexes + spot */
    accountValue: number;
    /** USD withdrawable from the main perps dex */
    withdrawable: number;
    positions: SottoPerpsPosition[];
    openOrders: SottoPerpsOpenOrder[];
    fills: SottoPerpsFill[];
    /** what the per-account notional cap applies to (positions + spot + orders that could add exposure) */
    exposureUsd: number;
    notionalCapUsd: number;
    /** whether funding from the vault is possible now (e.g. keeper / perps bridge configured) */
    funding: {
        ok: true;
    } | {
        ok: false;
        reason: string;
    };
    jobs: SottoPerpsJob[];
    /**
     * the same account's Hyperliquid spot balances, USDC included (token units; usdValue at the mid). Absent from older
     * wallets. Standard account mode keeps them apart from `withdrawable` (main perps); a spot buy moves USDC over.
     */
    spot?: SottoSpotBalance[];
    /** the account summary could not be read (or was refused as implausible): the numbers above are 0 */
    error?: string;
    /** what is public about the perps account (privacy audit #6), to show next to funding */
    publicNote?: string;
}
/** a Hyperliquid spot balance of the one-time account */
export interface SottoSpotBalance {
    /** token name: 'USDC', 'HYPE', 'PURR' */
    coin: string;
    total: number;
    /** on hold for resting orders */
    hold: number;
    usdValue: number;
}
export interface SottoPerpsOrderParams {
    /**
     * Hyperliquid coin id: 'BTC', 'xyz:TSLA' (perps) or a spot pair '@107', 'PURR/USDC'. A spot order has leverage 1 and
     * no tp / sl / reduceOnly; buys move USDC from the account's perps balance to its spot balance first.
     */
    coin: string;
    isBuy: boolean;
    /** order size in USD (for a spot order with `sizeCoin`: its value, shown in the approval) */
    sizeUsd: number;
    /** spot only: the size in tokens (decimal string), e.g. to sell a whole balance; a sell never exceeds the free balance */
    sizeCoin?: string;
    /** integer 1..100 (clamped to the market's max) */
    leverage: number;
    marginMode: 'cross' | 'isolated';
    type: 'market' | 'limit';
    limitPx?: string;
    tp?: string;
    sl?: string;
    reduceOnly?: boolean;
    /** the account the page shows, see sotto_perpsClose */
    account?: string;
}
export interface SottoPerpsOrderResult {
    status: 'filled' | 'resting' | 'waiting' | string;
    oid?: number;
    filled?: string;
    avgPx?: string;
}
export interface SottoJob {
    jobId: string | null;
    status: string;
}
/** the smallest HyperEVM send: 5 USDC (base units) */
export declare const SOTTO_HYPEREVM_MIN_USDC = "5000000";
export interface SottoHyperEvmQuoteParams {
    /** USDC to send, base units (6 decimals), at least SOTTO_HYPEREVM_MIN_USDC */
    amount: string;
    /** the recipient on HyperEVM (chain 999) */
    to: `0x${string}`;
    /** default 'USDC'; 'HYPE' only with the capability 'hyperevmHype' */
    asset?: SottoHyperEvmAsset;
}
export interface SottoHyperEvmQuote {
    /** single use, until expiresAt (about a minute) */
    quoteId: string;
    /** USDC on Elysium */
    token: `0x${string}`;
    recipient: `0x${string}`;
    requested: string;
    /** what goes into the bridge: `requested` rounded for privacy (so the public payout does not repeat a private amount) */
    amount: string;
    rounded: boolean;
    /** USDC that leaves the private balance in all (amount + bridge and keeper fees, + a USDC relayer fee when visible) */
    spend: string;
    /** what the recipient gets (absent from wallets before HYPE payouts: USDC) */
    asset?: SottoHyperEvmAsset;
    /** decimals of `receive` / `minReceive` (USDC 6, HYPE 18) */
    receiveDecimals?: number;
    /** expected arrival on HyperEVM in `asset` base units, and the least the Relay order accepts */
    receive: string;
    minReceive: string;
    /** USDC base units */
    fees: {
        bridge: string;
        keeper: string;
        relay: string;
    };
    /** the relayer fee of the vault transaction: private HYPE (hidden), or USDC when there is no free private HYPE */
    relayerFee?: {
        amount: string;
        token: 'HYPE' | 'USDC';
        decimals: number;
    };
    /** true: the relayer fee would be paid in USDC (visible in that transaction): send only after the user's explicit yes */
    feeVisible: boolean;
    minAmount: string;
    expiresAt: number;
    warnings: {
        code: string;
        level: string;
        message: string;
    }[];
    /** what is public about the send, to show next to it */
    publicNote: string;
}
export interface SottoHyperEvmSendParams {
    quoteId: string;
    /** required when the quote has feeVisible: the user said yes to paying the relayer fee in USDC */
    allowVisibleFee?: boolean;
    tag?: string;
}
export interface SottoHyperEvmSendResult {
    jobId: string;
    /** 'sent': the private payment is on chain; the bridge forwards it to Relay (sotto_hyperEvmJobs follows it) */
    stage: string;
    recipient: `0x${string}`;
    amount: string;
    asset?: SottoHyperEvmAsset;
    vaultTx?: `0x${string}`;
}
export interface SottoHyperEvmJob {
    id: string;
    recipient: `0x${string}`;
    /** USDC (base units) that went into the bridge */
    amount: string;
    asset?: SottoHyperEvmAsset;
    stage: 'submitting' | 'sent' | 'forwarded' | 'refunded' | 'failed' | string;
    vaultTx?: `0x${string}`;
    error?: string;
    createdAt: number;
    updatedAt: number;
}
/** every method: params and result */
export interface SottoMethods {
    sotto_connect: {
        params: {
            wantBalances?: boolean;
        };
        result: SottoConnectResult;
    };
    sotto_disconnect: {
        params: void;
        result: true;
    };
    sotto_getState: {
        params: void;
        result: SottoState;
    };
    sotto_getBalances: {
        params: void;
        result: SottoBalance[];
    };
    sotto_quote: {
        params: SottoQuoteParams;
        result: SottoQuote;
    };
    sotto_prepareDeposit: {
        params: {
            token: `0x${string}`;
            amount: string;
            from?: `0x${string}`;
        };
        result: SottoPreparedDeposit;
    };
    sotto_exitPreview: {
        params: {
            token: `0x${string}`;
            amount: string;
            kind?: 'withdraw' | 'swap';
            to?: `0x${string}`;
        };
        result: SottoExitPreview;
    };
    sotto_swap: {
        params: SottoSwapParams;
        result: SottoSwapResult;
    };
    sotto_ticket: {
        params: SottoTicketParams;
        result: SottoTicketResult;
    };
    sotto_prepareTickets: {
        params: {
            token: `0x${string}`;
            sizes: (typeof SOTTO_TICKET_SIZES)[number][];
        };
        result: {
            ready: number;
            available: boolean;
        };
    };
    sotto_startSession: {
        params: SottoStartSessionParams;
        result: SottoSession;
    };
    sotto_endSession: {
        params: void;
        result: true;
    };
    sotto_perpsState: {
        params: void;
        result: SottoPerpsState;
    };
    /** amountUsd: a standard amount (100 / 500 / 1000 / 5000) */
    sotto_perpsFund: {
        params: {
            amountUsd: number;
        };
        result: SottoJob;
    };
    sotto_perpsOrder: {
        params: SottoPerpsOrderParams;
        result: SottoPerpsOrderResult;
    };
    sotto_perpsCancel: {
        params: {
            coin: string;
            oid: number;
        };
        result: true;
    };
    /**
     * `account` (here, in sotto_perpsOrder and in sotto_perpsWithdraw): the account the page shows, from sotto_perpsState. The wallet
     * refuses with -32602, reason ACCOUNT_CHANGED, when another one is in use by then. Only with balances shared; older wallets ignore it
     */
    sotto_perpsClose: {
        params: {
            coin: string;
            sizeUsd?: number;
            account?: string;
        };
        result: {
            status: string;
            avgPx?: string;
        };
    };
    /** `all: true` closes every position and order and ends the perps session; timing default 'private' (5-60 min) */
    sotto_perpsWithdraw: {
        params: ({
            amountUsd: number;
        } | {
            all: true;
        }) & {
            timing?: 'now' | 'private';
            account?: string;
        };
        result: SottoJob;
    };
    /** a private send of USDC to HyperEVM: the costs first (needs balance sharing; extension 1.0.10+, else 4200) */
    sotto_hyperEvmQuote: {
        params: SottoHyperEvmQuoteParams;
        result: SottoHyperEvmQuote;
    };
    /** send a quote: always the approval window; a USDC relayer fee only with allowVisibleFee */
    sotto_hyperEvmSend: {
        params: SottoHyperEvmSendParams;
        result: SottoHyperEvmSendResult;
    };
    sotto_hyperEvmJobs: {
        params: void;
        result: SottoHyperEvmJob[];
    };
}
export type SottoMethod = keyof SottoMethods;
/** events (`provider.on(name, fn)`) */
export interface SottoEvents {
    /** no payload: call sotto_getBalances (only sent when balances are shared) */
    sotto_balancesChanged: null;
    /** no payload: call sotto_perpsState (only sent when balances are shared) */
    sotto_perpsChanged: null;
    sotto_sessionChanged: SottoSession | null;
    sotto_locked: null;
    accountsChanged: string[];
    chainChanged: string;
}
export type SottoEvent = keyof SottoEvents;
export interface Eip1193Provider {
    request(args: {
        method: string;
        params?: unknown;
    }): Promise<unknown>;
    on(event: string, fn: (data: any) => void): unknown;
    removeListener(event: string, fn: (data: any) => void): unknown;
}
export interface Eip6963ProviderInfo {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
}
export declare class SottoConnectError extends Error {
    readonly code: number;
    readonly data?: unknown | undefined;
    constructor(code: number, message: string, data?: unknown | undefined);
}
/** minimal window-like target (tests pass their own) */
export interface EventHost {
    addEventListener(type: string, fn: (e: any) => void): void;
    removeEventListener(type: string, fn: (e: any) => void): void;
    dispatchEvent(e: Event): boolean;
}
/**
 * Finds the Sotto extension through EIP-6963 (announcements matched by `info.rdns`). Resolves with the first match, or
 * null after `timeoutMs` (default 500) when the extension is not installed (show "Install Sotto to trade").
 */
export declare function findSottoProvider(o?: {
    timeoutMs?: number;
    host?: EventHost;
    rdns?: string;
}): Promise<{
    info: Eip6963ProviderInfo;
    provider: Eip1193Provider;
} | null>;
/** typed wrapper: every error becomes a SottoConnectError with the spec's code */
export declare class SottoConnectClient {
    readonly provider: Eip1193Provider;
    constructor(provider: Eip1193Provider);
    request<M extends SottoMethod>(method: M, ...params: SottoMethods[M]['params'] extends void ? [] : [SottoMethods[M]['params']]): Promise<SottoMethods[M]['result']>;
    /** subscribe; returns the unsubscribe function */
    on<E extends SottoEvent>(event: E, fn: (data: SottoEvents[E]) => void): () => void;
    connect: (p?: {
        wantBalances?: boolean;
    }) => Promise<SottoConnectResult>;
    disconnect: () => Promise<true>;
    getState: () => Promise<SottoState>;
    getBalances: () => Promise<SottoBalance[]>;
    quote: (p: SottoQuoteParams) => Promise<SottoQuote>;
    swap: (p: SottoSwapParams) => Promise<SottoSwapResult>;
    ticket: (p: SottoTicketParams) => Promise<SottoTicketResult>;
    prepareTickets: (p: SottoMethods["sotto_prepareTickets"]["params"]) => Promise<{
        ready: number;
        available: boolean;
    }>;
    startSession: (p: SottoStartSessionParams) => Promise<SottoSession>;
    endSession: () => Promise<true>;
    perpsState: () => Promise<SottoPerpsState>;
    perpsFund: (p: {
        amountUsd: number;
    }) => Promise<SottoJob>;
    perpsOrder: (p: SottoPerpsOrderParams) => Promise<SottoPerpsOrderResult>;
    perpsCancel: (p: {
        coin: string;
        oid: number;
    }) => Promise<true>;
    perpsClose: (p: SottoMethods["sotto_perpsClose"]["params"]) => Promise<{
        status: string;
        avgPx?: string;
    }>;
    perpsWithdraw: (p: SottoMethods["sotto_perpsWithdraw"]["params"]) => Promise<SottoJob>;
    hyperEvmQuote: (p: SottoHyperEvmQuoteParams) => Promise<SottoHyperEvmQuote>;
    hyperEvmSend: (p: SottoHyperEvmSendParams) => Promise<SottoHyperEvmSendResult>;
    hyperEvmJobs: () => Promise<SottoHyperEvmJob[]>;
}
/**
 * Whether the connected wallet can do `cap`: 'yes', 'update' (a wallet from before extension 1.0.10: its state carries
 * no capabilities, or a method answered 4200), or 'no' (a current wallet that cannot on this network, e.g. a service
 * is not configured). `state` is sotto_getState's answer; `connectCaps` the capabilities sotto_connect returned, if any.
 */
export declare function sottoSupports(cap: SottoCapability, state: Pick<SottoState, 'capabilities'> | null | undefined, connectCaps?: readonly SottoCapability[] | null): 'yes' | 'update' | 'no';
/** true when an error means "this wallet does not have this method" (an older extension): ask for an update */
export declare const isSottoUnsupported: (e: unknown) => boolean;
