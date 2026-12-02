/**
 * PERPS INTEGRATION POINT: Hyperliquid trading from one-time accounts funded privately from the vault ("variant A",
 * docs/TRADING-A.md, docs/PERPS-A.md). Runs in the background service worker only: the one-time account keys and
 * every transfer key are derived here from the private keys (SDK `perpsAccount`, `perpsTransferKeys`) and never leave
 * this context. The popup only sees addresses, balances and job states.
 *
 *   FUND    quote (Relay via the keeper's quote proxy, checked by the SDK) -> keeper job -> vault tx (spendToAdapter)
 *           -> keeper forwards the Out forwarder -> Relay credits the one-time account on HyperCore -> setup()
 *   TRADE   HlTrader through services/hl-proxy (orders carry our builder code, notional cap checked before signing)
 *   RETURN  closeEverything / partial -> (random delay) -> Relay quote -> keeper In job -> signed nonce mapping +
 *           sendAsset -> Relay pays the In forwarder -> keeper `complete` shields it into a one-time note
 *   RECOVER refund / complete / rescueIn from the transfer's seed-derived helper, gas from a gas drop
 *
 * Rotation (owner decision): one account per SESSION. Ending the session closes everything, returns the USDC and the
 * next funding goes to a fresh account. State (account book, transfer counters, jobs) lives in the wallet's
 * encrypted store; it holds addresses, indexes and amounts, never keys.
 *
 * Everything outside the device is injected (`PerpsDeps`), so tests run it against a simulated Hyperliquid, Relay,
 * keeper, vault and chain (test/fakes/perpsBackend.ts).
 */
import { type Address, type Hex } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import { HyperliquidClient, type SottoKeys, type KVStore, type HlMarkets, type PerpsFundingConfig, type Tif } from '../sdk/index';
/**
 * What is and is not private about a perps session, said plainly in every UI that funds or shows one (privacy audit
 * 2026-12-01 #6: the funding is traceable through Relay's public ledger, and positions, sizes and PnL are public).
 */
export declare const PERPS_PUBLIC_NOTE = "This account and its trades are public on Hyperliquid and visibly funded from the Sotto pool. It isn't linked to your wallet.";
/** the private balance (vault), when it is available on this network */
export interface PerpsVault {
    spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex): Promise<Hex>;
    /** relayer fee of a vault transaction, in `token` units */
    fee(token: Address, kind: 'swap' | 'withdraw_gas'): Promise<bigint>;
    /** private -> public with the relayer's gas drop (helper gas for self-service calls) */
    unshield(token: Address, amount: bigint, to: Address, gasDrop: boolean): Promise<Hex>;
}
/** Elysium reads and the helper's own transactions */
export interface PerpsChain {
    erc20Balance(token: Address, holder: Address): Promise<bigint>;
    nativeBalance(holder: Address): Promise<bigint>;
    isForwarded(bridge: Address, forwarder: Address): Promise<boolean>;
    forwarderCodeHash(bridge: Address): Promise<Hex>;
    feeBps(bridge: Address): Promise<bigint>;
    /** send a call from a seed-derived helper (it pays its own gas) and wait for it */
    send(from: PrivateKeyAccount, to: Address, data: Hex): Promise<Hex>;
}
export interface PerpsDeps {
    keys: SottoKeys;
    /** encrypted device store (the SDK's EncryptedStore over chrome.storage.local in the extension) */
    store: KVStore;
    chainId: number;
    /** services/hl-proxy base URL (the Hyperliquid API base for the SDK) */
    hlApi: string;
    /** services/bridge-keeper base URL */
    keeperUrl?: string;
    /** our builder code address; null = orders carry no fee */
    builder: Address | null;
    /** deployment file of the network (`perpsBridge`, `USDC`, `WHYPE`) */
    deployment?: Record<string, unknown>;
    vault?: PerpsVault;
    /** why the vault is not available (shown instead of the funding form) */
    vaultReason?: string;
    chain?: PerpsChain;
    fetch?: typeof fetch;
    now?: () => number;
    /** something changed (job stage, account): open pages refresh */
    onUpdate?: () => void;
    notionalCapUsd?: number;
    /**
     * funding overrides. `nominals` may only name the standard sizes (100 / 500 / 1,000 / 5,000 USDC): a test value
     * such as 12.5 would make every funding of that build stand out (privacy audit #6). Tests set `allowTestNominals`.
     */
    funding?: Partial<PerpsFundingConfig>;
    allowTestNominals?: boolean;
    /** private timing of returns (default PERPS_FUNDING_DEFAULTS.returnDelay: 5 min - 1 h) */
    returnDelay?: {
        minMs: number;
        maxMs: number;
    };
}
export type FundStage = 'submitting' | 'vault-error' | 'vault-sent' | 'relaying' | 'credited' | 'ready' | 'refunded' | 'stuck' | 'failed';
export type ReturnStage = 'scheduled' | 'sending' | 'sent' | 'arrived' | 'done' | 'retry' | 'stuck' | 'rescued';
export type JobAction = 'sendNow' | 'cancel' | 'retry' | 'refund' | 'complete' | 'rescueIn' | 'gasDropVault' | 'gasDropAccount' | 'dismiss';
export interface PerpsJob {
    id: string;
    kind: 'fund' | 'return';
    accountIndex: number;
    account: Address;
    transferIndex: number;
    /** USDC, 6 decimals */
    amount: string;
    stage: FundStage | ReturnStage;
    createdAt: number;
    updatedAt: number;
    /** plan time (unix s) */
    plannedAt?: number;
    /**
     * the forwarder's parameters (BridgeOut / BridgeIn as strings) and its sink data: what self-service refund / complete /
     * rescue calls need (the sink note's ciphertext is randomized, so a plan cannot be rebuilt from the indexes alone)
     */
    struct?: Record<string, string>;
    sinkData?: Hex;
    /** Out forwarder (fund) / In forwarder (return) on Elysium */
    forwarder?: Address;
    /** Out deadline / In openUntil (unix s) */
    deadline?: number;
    helper?: Address;
    fallback?: Address;
    /** least USDC (6 decimals) expected to arrive */
    minArrival?: string;
    expected?: string;
    /** fund: account value before the funding (credit detection) */
    baseline?: string;
    vaultTx?: Hex;
    notBefore?: number;
    sentAt?: number;
    keeperState?: string;
    costs?: Record<string, string>;
    error?: string;
    /** stuck: why */
    reason?: string;
    /** return: the sendAsset was handed to Hyperliquid (an attempt that ended in 'retry' may still have moved the USDC) */
    submitted?: boolean;
    /** return: this attempt was retried as job `supersededBy`; its record (In forwarder) is kept until that one is through */
    supersededBy?: string;
    /** return: a later attempt that replaced this one went through (the record may be removed) */
    retired?: boolean;
}
export interface MarketRow {
    coin: string;
    name: string;
    kind: 'perp' | 'spot';
    /** 'perp' = Hyperliquid's own perps, 'hip3' = builder-deployed dex (stocks, commodities…), 'spot' */
    category: 'perp' | 'hip3' | 'spot';
    dex: string;
    collateral: string;
    markPx: number;
    midPx: number | null;
    changePct: number | null;
    dayVolumeUsd: number;
    openInterestUsd: number;
    funding: number;
    maxLeverage: number;
    isolatedOnly: boolean;
    szDecimals: number;
    pxDecimals: number;
    base?: string;
    baseTokenId?: string;
    growthMode?: boolean;
}
export interface OrderRequest {
    coin: string;
    side: 'buy' | 'sell';
    type: 'market' | 'limit';
    /** amount as typed, in USD (notional) or in coin units */
    size: string;
    sizeIn: 'usd' | 'coin';
    price?: string;
    tif?: Tif;
    reduceOnly?: boolean;
    leverage?: number;
    marginMode?: 'cross' | 'isolated';
    /** trigger prices of market TP / SL children */
    tp?: string;
    sl?: string;
    slippage?: number;
}
/** what the order confirmation shows; `confirmOrder(id)` signs exactly this (market, size, reference price) */
export interface OrderPreview {
    id: string;
    expiresAt: number;
    /** Hyperliquid coin id, display name and the asset id the order is signed for (checked against the pinned ids) */
    coin: string;
    name: string;
    kind: 'perp' | 'spot';
    dex: string;
    assetId: number;
    side: 'buy' | 'sell';
    type: 'market' | 'limit';
    reduceOnly: boolean;
    /** market: the checked mid the order is priced from; limit: the limit price */
    price: number;
    /** market: the worst fill price (mid ± slippage); limit: the limit price */
    worstPrice: number;
    slippage: number | null;
    /** Hyperliquid's mark / oracle price (fresh metaAndAssetCtxs); oracle is null for spot */
    markPx: number;
    oraclePx: number | null;
    /** base units as signed (rounded down to the lot) */
    size: string;
    notional: number;
    leverage?: number;
    marginMode?: 'cross' | 'isolated';
    tp?: string;
    sl?: string;
}
export declare class PerpsService {
    private readonly d;
    readonly client: HyperliquidClient;
    private readonly f;
    private readonly now;
    private state?;
    private book?;
    private queue;
    private marketCache?;
    private marketLoad?;
    private marketFailAt;
    private marketErr?;
    private traders;
    private setupDone;
    private leverage;
    private quotes;
    private previews;
    private endsCache?;
    private lastTick;
    /** returns being sent by this process right now (a 'sending' job not in here was interrupted) */
    private sendingNow;
    private ticking?;
    /** last chain fallback read per transfer (see CHAIN_FALLBACK_MS) */
    private chainReadAt;
    constructor(d: PerpsDeps);
    get storeKey(): string;
    private get cap();
    private get fundCfg();
    private get info();
    /** one state mutation at a time (UI actions, the alarm tick and progress updates interleave) */
    private serial;
    private load;
    private save;
    private bookNow;
    /** the open session account (the one trading and funding use) */
    private active;
    /**
     * A random transfer index for account `index` (CSPRNG, 32 bits), never a counter: two installs of the same seed (or
     * a lost store) must not re-derive the same forwarder signer, fallback, helper and note key (privacy audit #1). The
     * job record keeps it (what refund / complete / rescue need); the return note itself is found by the vault scan.
     */
    private freshTransfer;
    /**
     * The index a NEW one-time account gets: the book's next index, skipping indexes that already have a Hyperliquid
     * ledger (used by another install of the same seed, or before a lost store; privacy audit #1). Asked through
     * hl-proxy, which sees the account anyway once it trades. Indexes stay sequential, so `recover()` still finds every
     * account by its gap scan.
     */
    private unusedAccountIndex;
    private job;
    private touch;
    fundingAvailability(): {
        ok: true;
    } | {
        ok: false;
        reason: string;
    };
    private ends;
    markets(force?: boolean): Promise<HlMarkets>;
    /**
     * Markets for the list: main perps, HIP-3 dexes with USDC collateral (stocks, commodities…) and spot pairs. `liquid`
     * keeps those with 24h volume >= `minVolume` (default $1M; perps also need the SDK's open-interest floor).
     */
    marketRows(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<MarketRow[]>;
    /** mid prices of the main dex (incl. spot `@N`) and the given HIP-3 dexes */
    mids(dexes?: string[]): Promise<Record<string, string>>;
    private trader;
    private activeTrader;
    /** perps account value of the main dex + spot USDC (credit detection before any trading) */
    private accountUsd;
    /** everything the Perps screens show in one call (and advances transfers that are due) */
    status(o?: {
        balances?: boolean;
    }): Promise<{
        funding: {
            ok: true;
        } | {
            ok: false;
            reason: string;
        };
        publicNote: string;
        builder: `0x${string}` | null;
        builderFeePct: string;
        notionalCapUsd: number;
        accountCap: string;
        nominals: string[];
        active: {
            index: number;
            address: `0x${string}`;
            openedAt: number;
            funded: string;
            headroom: string;
            dexes: string[];
        } | null;
        nextIndex: number;
        others: {
            index: number;
            address: `0x${string}`;
            state: "open" | "closing" | "returned";
        }[];
        summary: unknown;
        summaryError: string | undefined;
        jobs: {
            actions: JobAction[];
            id: string;
            kind: "fund" | "return";
            accountIndex: number;
            account: Address;
            transferIndex: number;
            /** USDC, 6 decimals */
            amount: string;
            stage: FundStage | ReturnStage;
            createdAt: number;
            updatedAt: number;
            /** plan time (unix s) */
            plannedAt?: number;
            /**
             * the forwarder's parameters (BridgeOut / BridgeIn as strings) and its sink data: what self-service refund / complete /
             * rescue calls need (the sink note's ciphertext is randomized, so a plan cannot be rebuilt from the indexes alone)
             */
            struct?: Record<string, string>;
            sinkData?: Hex;
            /** Out forwarder (fund) / In forwarder (return) on Elysium */
            forwarder?: Address;
            /** Out deadline / In openUntil (unix s) */
            deadline?: number;
            helper?: Address;
            fallback?: Address;
            /** least USDC (6 decimals) expected to arrive */
            minArrival?: string;
            expected?: string;
            /** fund: account value before the funding (credit detection) */
            baseline?: string;
            vaultTx?: Hex;
            notBefore?: number;
            sentAt?: number;
            keeperState?: string;
            costs?: Record<string, string>;
            error?: string;
            /** stuck: why */
            reason?: string;
            /** return: the sendAsset was handed to Hyperliquid (an attempt that ended in 'retry' may still have moved the USDC) */
            submitted?: boolean;
            /** return: this attempt was retried as job `supersededBy`; its record (In forwarder) is kept until that one is through */
            supersededBy?: string;
            /** return: a later attempt that replaced this one went through (the record may be removed) */
            retired?: boolean;
        }[];
    }>;
    summary(): Promise<import("../sdk/index").HlAccountSummary>;
    fills(): Promise<{
        coin: any;
        name: any;
        side: string;
        px: number;
        sz: number;
        time: number;
        fee: number;
        builderFee: number;
        closedPnl: number;
        dir: any;
    }[]>;
    /**
     * Plan and quote one standard funding of the active account (or a new one), WITHOUT committing anything: the cost
     * breakdown is shown before the user confirms with `fund(id)`.
     */
    fundQuote(amountUsdc: string): Promise<{
        id: string;
        accountIndex: number;
        account: `0x${string}`;
        newAccount: boolean;
        expiresAt: number;
        costs: {
            relayerGasWhype?: string | undefined;
            amount: string;
            vaultOutflow: string;
            bridgeFee: string;
            keeperFee: string;
            relayFee: string;
            expectedCredit: string;
            minCredit: string;
            bridgeFeePct: string;
        };
    }>;
    /** Confirm a quote: keeper job first (it waits for the money), then the private vault transaction. */
    fund(quoteId: string): Promise<PerpsJob>;
    /**
     * Resolve an order request: the market (asset id checked against the pins, HlTrader.market), the reference price
     * (market: the mid, refused when > 5 % from Hyperliquid's mark / oracle price; limit: the user's price) and the size.
     */
    private prepareOrder;
    private capError;
    /**
     * Step 1 of the order ticket: everything the confirmation shows (market name, asset id, price, size, notional),
     * checked like the order itself (pins, price vs mark / oracle, notional cap) but nothing is signed.
     * `confirmOrder(id)` then places exactly this order.
     */
    orderPreview(r: OrderRequest): Promise<OrderPreview>;
    /** Step 2: place the order the user confirmed (same market, size and reference price; checked again before signing) */
    confirmOrder(id: string): Promise<{
        entry: import("../sdk/index").OrderStatus;
        tp: import("../sdk/index").OrderStatus | undefined;
        sl: import("../sdk/index").OrderStatus | undefined;
        coin: string;
        name: string;
    }>;
    /** place an order in one step (no confirmation; API / tests) */
    order(r: OrderRequest): Promise<{
        entry: import("../sdk/index").OrderStatus;
        tp: import("../sdk/index").OrderStatus | undefined;
        sl: import("../sdk/index").OrderStatus | undefined;
        coin: string;
        name: string;
    }>;
    private placeOrder;
    /**
     * Standard account mode keeps balances apart: a HIP-3 dex needs its own margin (moved from the main perps balance)
     * and a spot buy needs USDC in the spot balance.
     */
    private ensureCollateral;
    cancel(coin: string, oid: number): Promise<import("../sdk/index").OrderStatus[]>;
    cancelAll(): Promise<import("../sdk/index").OrderStatus[] | null>;
    closePosition(coin: string, size?: number): Promise<import("../sdk/index").PlacedOrder>;
    private newReturnJob;
    /**
     * Return `amount` USDC (partial) from an account to the vault. `timing: 'private'` (default) sends it at a random
     * time 5-60 min later (PERPS-A.md 5); 'now' sends it at once. The account keeps trading.
     */
    returnFunds(o: {
        amount: string;
        timing?: 'now' | 'private';
        index?: number;
    }): Promise<PerpsJob>;
    /** USDC of returns of an account that have not left it yet */
    private pendingReturns;
    /**
     * End the session: cancel every order, close every position, sell spot tokens, gather the USDC and return it all
     * (privately timed unless 'now'). The next funding uses a fresh one-time account.
     */
    endSession(o?: {
        timing?: 'now' | 'private';
    }): Promise<{
        job: PerpsJob | undefined;
        closed: number;
        sold: number;
        cancelled: number;
        usdc: number;
        leftovers: {
            coin: string;
            size: number;
            usdValue: number;
            reason: string;
        }[];
    }>;
    /** quote, check, register the In forwarder with the keeper, sign the nonce mapping + sendAsset, submit */
    private sendReturn;
    private sendReturnNow;
    /** advance every transfer that is due or in flight. Safe to call often. */
    tick(): Promise<void>;
    /**
     * The keeper's view of a forwarder (GET /v1/jobs/:id): its state plus what it observed (Out: funded / forwarded /
     * refunded; In: arrived / completed / rescued). The keeper watches every forwarder anyway, so this device does not
     * read one-time forwarders from the public RPC on every tick (privacy audit #4). undefined = unknown / unreachable.
     */
    private keeperView;
    /**
     * Chain fallback for a transfer the keeper cannot describe (unknown job, keeper down, or a keeper without the
     * observation fields): a public-RPC read from this device, at most every CHAIN_FALLBACK_MS per transfer.
     */
    private chainDue;
    private keeperPost;
    /** the funding reached the account: its value rose by at least the guaranteed credit, or the ledger shows it */
    private credited;
    private stepFund;
    private stepReturn;
    /** a closing account whose returns are all through is 'returned' */
    private maybeReturned;
    /** a return went through: the attempts it replaced (retries) are retired, then the account may be 'returned' */
    private returnConfirmed;
    /** the retry that replaced `j`, while it is still kept */
    private successor;
    /**
     * A replaced return attempt whose record is no longer needed: its replacement went through, or it never handed
     * its sendAsset to Hyperliquid (nothing can reach its In forwarder).
     */
    private removable;
    private markLive;
    private usdc;
    actionsFor(j: PerpsJob): JobAction[];
    private returnActions;
    /** the recovery buttons of a transfer (refund / complete / rescue from the seed-derived helper, gas drops, retry) */
    jobAction(jobId: string, action: JobAction): Promise<void | `0x${string}` | PerpsJob | {
        helper: `0x${string}`;
        minHype: string;
    }>;
    private helperOf;
    /** 1 USDC from the one-time account -> native HYPE for the transfer's helper (Relay, PERPS-A.md 4.3) */
    private gasDropFromAccount;
    /** a restored wallet: find used one-time accounts from the seed (scan through the proxy) and add them to the book */
    recover(o?: {
        gapLimit?: number;
    }): Promise<{
        added: {
            index: number;
            address: `0x${string}`;
            state: "open" | "closing" | "returned";
        }[];
    }>;
}
