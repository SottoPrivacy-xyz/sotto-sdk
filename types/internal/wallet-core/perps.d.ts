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
 * Tabs: every tab of the site runs its own service on ONE store. So nothing of the state is kept in memory between two steps:
 *  - every change reads the store again, changes it and writes it in one turn under a lock (`change`). Such a turn never waits
 *    for a network, so it never holds another tab up;
 *  - what a step found out on the network is stored only if the transfer did not change meanwhile (`settle`);
 *  - work that moves money holds a lease (sdk storeMutex `withLease`): the other tab does not wait, it leaves that work alone.
 *    The lease ends with the tab, which is how an interrupted transfer is told from one that is under way elsewhere.
 *
 * Everything outside the device is injected (`PerpsDeps`), so tests run it against a simulated Hyperliquid, Relay,
 * keeper, vault and chain (test/fakes/perpsBackend.ts).
 */
import { type Address, type Hex } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import { HyperliquidClient, type SottoKeys, type KVStore, type HlMarkets, type HlAccountSummary, type PerpsFundingConfig, type Tif } from '../sdk/index.js';
import { type HlSpotView } from './hlSpot.js';
/**
 * What is and is not private about a perps session, said plainly in every UI that funds or shows one (privacy audit
 * 2026-12-01 #6: the funding is traceable through Relay's public ledger, and positions, sizes and PnL are public).
 */
export declare const PERPS_PUBLIC_NOTE = "This account and its trades are public on Hyperliquid and visibly funded from the Sotto pool. It isn't linked to your wallet.";
/** the private balance (vault), when it is available on this network */
export interface PerpsVault {
    /** `repeatOf`: the account it pays. One for another account is never taken for a second try */
    spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex, o?: {
        repeatOf?: string;
        since?: number;
    }): Promise<Hex>;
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
    /**
     * false: this page cannot keep another tab off the store (a browser without Web Locks). Nothing new is funded then; what is
     * out there can still be traded, closed, returned and recovered
     */
    exclusive?: boolean;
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
    /** tests: see SCAN_PACE */
    scanPace?: Partial<typeof SCAN_PACE>;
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
    /**
     * return: the sendAsset was handed to Hyperliquid (an attempt that ended in 'retry' may still have moved the USDC). false: it
     * certainly was not. Versions before this one left it out while sending
     */
    submitted?: boolean;
    /** return: the nonce of that sendAsset, by which Hyperliquid's ledger tells whether it went through */
    nonce?: number;
    /** return: Hyperliquid answered with a refusal */
    refused?: boolean;
    /** return: tries that failed before anything was handed over, and when the next one is due */
    tries?: number;
    retryAt?: number;
    /** return: this attempt was retried as job `supersededBy`; its record (In forwarder) is kept until that one is through */
    supersededBy?: string;
    /** return: a later attempt that replaced this one went through (the record may be removed) */
    retired?: boolean;
}
/**
 * hl-proxy gives all users together 800 request weight a minute for reads. A search for accounts (recover) takes at most
 * `weight` of it, waits `busyMs` when the proxy is busy, and gives up when that lasts `patienceMs`
 */
declare const SCAN_PACE: {
    weight: number;
    windowMs: number;
    busyMs: number;
    patienceMs: number;
};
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
    /** the lock of this account's state, see `change` */
    private readonly lock;
    private marketCache?;
    private marketLoad?;
    private marketFailAt;
    private marketErr?;
    private traders;
    private setupDone;
    private quotes;
    private previews;
    private endsCache?;
    private lastTick;
    /** what the last step of a transfer failed with (shown, not stored) */
    private stepErrors;
    private ticking?;
    /** last chain fallback read per transfer (see CHAIN_FALLBACK_MS) */
    private chainReadAt;
    /** accounts of ended sessions that could not be read: not again before */
    private lookAgainAt;
    /** what account an open page showed last, by index */
    private lastWorth;
    /** [time, weight] of the last minute's reads of the search for accounts */
    private scanned;
    constructor(d: PerpsDeps);
    get storeKey(): string;
    private get cap();
    private get fundCfg();
    private get info();
    /** the state as it is now. To look at: what is to be changed is changed in `change` */
    private read;
    /**
     * One change: read the store, change, write, all under the lock of this account's state (other tabs included). `fn` cannot
     * wait for anything, and when it throws nothing is written. Resolves once the change survives a crash.
     */
    private change;
    /** hold everything that takes USDC out of account `index` by itself (a return, a gas drop, the end of the session) */
    private moving;
    /** the open session account in use (the one trading and funding use) */
    private active;
    private useFirst;
    /** open account `index` again; the account in use stays in use */
    private reopen;
    /** use another open account (when several hold funds) */
    select(index: number): Promise<void>;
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
    private jobNow;
    private touch;
    fundingAvailability(): {
        ok: true;
    } | {
        ok: false;
        reason: string;
    };
    private bridgeAvailability;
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
    /** the account in use, and how many other ones are open */
    inUse(): Promise<{
        address: Address;
        others: number;
    } | null>;
    /** `account`: the one the user was looking at. Another tab may have switched since: then nothing is done */
    private same;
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
            worth?: {
                usd: number;
                at: number;
            };
            index: number;
            address: `0x${string}`;
            state: "open" | "closing" | "returned";
        }[];
        summary: unknown;
        summaryError: string | undefined;
        jobs: {
            auto?: boolean | undefined;
            actions: JobAction[];
            error?: string;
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
            /** stuck: why */
            reason?: string;
            /**
             * return: the sendAsset was handed to Hyperliquid (an attempt that ended in 'retry' may still have moved the USDC). false: it
             * certainly was not. Versions before this one left it out while sending
             */
            submitted?: boolean;
            /** return: the nonce of that sendAsset, by which Hyperliquid's ledger tells whether it went through */
            nonce?: number;
            /** return: Hyperliquid answered with a refusal */
            refused?: boolean;
            /** return: tries that failed before anything was handed over, and when the next one is due */
            tries?: number;
            retryAt?: number;
            /** return: this attempt was retried as job `supersededBy`; its record (In forwarder) is kept until that one is through */
            supersededBy?: string;
            /** return: a later attempt that replaced this one went through (the record may be removed) */
            retired?: boolean;
        }[];
    }>;
    /** what account `index` held when this wallet last read it; nothing is asked for it */
    private worth;
    summary(): Promise<HlAccountSummary>;
    /** display name of a market ('@107' -> 'HYPE/USDC'), from the pinned market list; undefined when unknown */
    marketName(coin: string): Promise<string | undefined>;
    /** Hyperliquid spot pairs quoted in USDC (liquid: 24h volume >= `minVolume`, default $1M), most traded first */
    spotMarkets(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<MarketRow[]>;
    /**
     * The spot side of the active account: USDC (spot + what a buy can pull from perps), token balances with their USDC
     * market, resting spot orders, plus what the funding / return controls need (from status()).
     */
    spotState(): Promise<HlSpotView & {
        funding: {
            ok: true;
        } | {
            ok: false;
            reason: string;
        };
        publicNote: string;
        nominals: string[];
        headroom: string | null;
        error?: string;
    }>;
    /**
     * A spot order (market = IOC limit at mid ± slippage, limit = GTC by default) from the active account, signed like
     * every order (pins, price vs mark, notional cap, builder code). Spot-only checks first (checkSpotOrder): no
     * leverage / TP / SL / reduce-only, sells sized in tokens and never above the free balance. A buy moves the USDC it
     * needs from the perps balance to the spot balance (usdClassTransfer) before it is placed.
     */
    spotOrder(r: OrderRequest, account?: string): Promise<{
        entry: import("../sdk/index.js").OrderStatus;
        tp: import("../sdk/index.js").OrderStatus | undefined;
        sl: import("../sdk/index.js").OrderStatus | undefined;
        coin: string;
        name: string;
    }>;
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
    private overCap;
    /**
     * Confirm a quote: the transfer is put on record, then the keeper job (it waits for the money), then the private vault
     * transaction. `since`: when the user asked for it (unix ms, default: now), see the SDK's SendOptions
     */
    fund(quoteId: string, o?: {
        since?: number;
    }): Promise<PerpsJob>;
    /** held from before the transfer is on record until it is known what became of the payment */
    private fundLease;
    private fundNow;
    /** `job` in the store; put back, with its account, when a page of an older version wrote over it */
    private onRecord;
    private addAccounts;
    /** the payment of a funding is at its forwarder: it counts for the account's cap */
    private addFunded;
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
    orderPreview(r: OrderRequest, account?: string): Promise<OrderPreview>;
    /** Step 2: place the order the user confirmed (same market, size and reference price; checked again before signing) */
    confirmOrder(id: string): Promise<{
        entry: import("../sdk/index.js").OrderStatus;
        tp: import("../sdk/index.js").OrderStatus | undefined;
        sl: import("../sdk/index.js").OrderStatus | undefined;
        coin: string;
        name: string;
    }>;
    /** place an order in one step (no confirmation; API / tests) */
    order(r: OrderRequest, account?: string): Promise<{
        entry: import("../sdk/index.js").OrderStatus;
        tp: import("../sdk/index.js").OrderStatus | undefined;
        sl: import("../sdk/index.js").OrderStatus | undefined;
        coin: string;
        name: string;
    }>;
    /** orders share the account's trading lease; the end of the session needs it alone (no order may land on a closed account) */
    private placeOrder;
    private placeNow;
    /**
     * Standard account mode keeps balances apart: a HIP-3 dex needs its own margin (moved from the main perps balance)
     * and a spot buy needs USDC in the spot balance.
     */
    private ensureCollateral;
    /** move up to `short` USD (rounded up to the cent) of free spot USDC to the main perps balance; false when there is none */
    private spotToPerps;
    cancel(coin: string, oid: number): Promise<import("../sdk/index.js").OrderStatus[]>;
    cancelAll(): Promise<import("../sdk/index.js").OrderStatus[] | null>;
    closePosition(coin: string, size?: number, account?: string): Promise<import("../sdk/index.js").PlacedOrder>;
    private newReturnJob;
    /**
     * Return `amount` USDC (partial) from an account to the vault. `timing: 'private'` (default) sends it at a random
     * time 5-60 min later (PERPS-A.md 5); 'now' sends it at once. The account keeps trading.
     */
    returnFunds(o: {
        amount: string;
        timing?: 'now' | 'private';
        index?: number;
        account?: string;
    }): Promise<PerpsJob>;
    private sendIfDue;
    /** returns of an account that have not left it yet, and will without the user */
    private pending;
    /**
     * When a return that failed is tried again without the user: only one of which nothing was handed to Hyperliquid. The USDC of
     * an ended session always goes home (its account is not shown any more); see RETRY_OPEN_MS for the others.
     */
    private nextTry;
    /** when the USDC of return `j` left its account, from Hyperliquid's ledger; undefined: it did not */
    private leftAt;
    private went;
    /**
     * End the session: cancel every order, close every position, sell spot tokens, gather the USDC and return it all
     * (privately timed unless 'now'). Without another open account, the next funding uses a fresh one.
     */
    endSession(o?: {
        timing?: 'now' | 'private';
        account?: string;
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
    private closeSession;
    /**
     * Quote, check, register the In forwarder with the keeper, sign the nonce mapping + sendAsset, submit. One at a time per
     * account; a return that another tab is sending, or has sent, is left alone.
     */
    private sendReturn;
    private sendReturnNow;
    /** advance every transfer that is due or in flight. Safe to call often, and from several tabs. */
    tick(): Promise<void>;
    private step;
    /**
     * Nobody is at it any more (the service worker was stopped, the tab or the browser closed): a return stayed 'sending' forever
     * with no action and its USDC reserved (live, mainnet 2026-12-01). The money may or may not have gone out. See
     * `interruptedReturn`; the Out forwarder of a funding is watched as after a payment without an answer.
     */
    private interrupted;
    /**
     * Hyperliquid says whether it went out. If not, and it may have been handed over, it becomes a submitted 'retry': its In
     * forwarder stays watched, and Retry starts a new attempt. If it was not handed over it is tried again by itself.
     */
    private interruptedReturn;
    /**
     * Store what a step made of transfer `was`, unless the transfer changed meanwhile: then another tab was faster, and what this
     * one found out is out of date. `also`: what else changes with it.
     */
    private settle;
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
    /** a return of the account is not through yet */
    private returning;
    /** a return that got no further: not sent, refused, without an answer, or it never arrived */
    private halted;
    /**
     * An ended session whose returns are all through is 'returned', but only if nothing is left on the account. Otherwise (a return
     * took less than there was, or its record is lost) it is open again: an account that is not shown must not hold funds.
     */
    private settleClosing;
    /** a return went through: the attempts it replaced (retries) are retired */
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
    private actionsFor;
    private returnActions;
    /** transfer `id`, if its current stage offers `action` (the same list the UI shows) */
    private offered;
    /** the recovery buttons of a transfer (refund / complete / rescue from the seed-derived helper, gas drops, retry) */
    jobAction(jobId: string, action: JobAction): Promise<void | `0x${string}` | PerpsJob | {
        helper: `0x${string}`;
        minHype: string;
    }>;
    /** the 'cancel' of a return that waits for its next automatic try, and only then: nothing of it was handed to Hyperliquid */
    cancelRetry(id: string): Promise<void>;
    private callOff;
    /** one thing at a time for the helper of a transfer, in all tabs */
    private helping;
    private helperCall;
    private helperOf;
    /** 1 USDC from the one-time account -> native HYPE for the transfer's helper (Relay, PERPS-A.md 4.3) */
    private gasDropFromAccount;
    /**
     * Find this wallet's used one-time accounts from the seed (a restored wallet, a lost record; scan through the proxy) and add
     * them to the book. Those that hold funds are open, also when the book had them as returned, or as closing with no return on
     * its way. The account in use stays in use; without one, an account with positions or orders comes first, then the largest.
     * The proxy sees all accounts of the wallet together, so this runs only when the user asks for it.
     *
     * It takes its time (SCAN_PACE: the proxy is there for everybody). Each account is stored as soon as it is found; after an
     * error, or when the page was closed, the next call goes on from there and reports what was found since the search began.
     */
    recover(o?: {
        gapLimit?: number;
    }): Promise<{
        added: {
            state: "open" | "closing" | "returned";
            index: number;
            address: `0x${string}`;
        }[];
        reopened: {
            index: number;
            address: `0x${string}`;
        }[];
        /** ended sessions whose USDC is on its way back, or will be sent without the user */
        returning: {
            index: number;
            address: `0x${string}`;
        }[];
    }>;
    private scan;
    /** one account of the search: `x` is what it holds (undefined: it was not looked at, its USDC is on its way home) */
    private foundAccount;
    /** wait until the search may ask for `weight` more */
    private scanRoom;
    private pacedFetch;
    private scanMarkets;
    /** the session is ended and its USDC comes home without the user */
    private onItsWay;
    /** what is on account `index` now, on every dex the app can trade on */
    private look;
    /** more than the dust a finished session leaves behind (a return takes 1 USDC, a spot sale 10)? */
    private holdings;
    /** a trader reads and closes only the dexes on record: add every other one (of those the app trades on) the account has something on */
    private findDexes;
}
export {};
