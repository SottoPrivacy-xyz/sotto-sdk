/**
 * SottoVaultWallet: the wallet for the multi-asset vault (one shielded pool for every token).
 * Same API as SottoWallet (v1 per-token pools):
 *
 *   const w = new SottoVaultWallet({ keys, publicClient, deployment, indexerUrl, relayerUrl,
 *                                    artifacts: vaultArtifactFiles('/circuits') })   // UltraHonk prover files
 *   w.warmup()                                             // load the prover early (trade screen opened)
 *   await w.balances()                                     // every token, from one tree
 *   await w.deposit(walletClient, USDC, 100_000000n)       // public deposit (proofless shield), sent now
 *   await w.send(USDC, '@alice', 40_000000n)               // private: the token is NOT visible on-chain
 *   await w.withdraw(USDC, 10_000000n)                     // to a FRESH one-time address by default
 *   await w.swap(WHYPE, TOKEN, amount)                     // in-vault trade: never delayed, never split
 *
 * Max privacy (default ON) for money that is public when it enters or leaves the vault:
 *   await w.requestWithdrawal(USDC, 1234_000000n)          // standard parts, random delays, fresh addresses
 *   await w.requestDeposit(walletClient, USDC, amount)     // standard parts; later parts scheduled
 *   await w.scheduled(); await w.cancelScheduled(id)       // the client-side queue (never on a server)
 *   await w.runScheduled({ walletClient })                 // send what is due (timer / chrome.alarms)
 *   w.onPrivacy = (warning) => ui.show(warning)            // structured privacy warnings (privacy.ts)
 *
 * Start-up (the browser / extension just started):
 *   w.start()                                              // prover loads; device cache read; only the delta is synced
 *
 * Speed (click -> inclusion):
 *   w.warm()                                               // relayer keep-alive + ticket store + tree counters (~every 2 s)
 *   await w.tickets.watchToken(MEME)                       // background quotes + pre-built calldata (w.quotes, quoteBook.ts)
 *   const r = await w.buyFast(MEME, 10n ** 17n)            // r.timeline: click .. included .. confirmed (timeline.ts)
 *   const p = w.prepareSend(USDC, '@bob', amount)          // prove while the form is edited (cancel() when it changes)
 *   const s = await p.submit()                             // the click only relays; s.reproved if it had to re-prove
 *   await w.sendTimed(...) / w.withdrawTimed(...)          // send / withdraw with their timeline (Hex variants unchanged)
 * Relayer submits are streamed (one request: sent -> included); progress `{ stage: 'included' }` fires at inclusion,
 * the own-RPC receipt is applied right after (mark `confirmed`). Quote reads: constructor option `quoteClient`.
 *
 * Background upkeep (call at random times, see startBackground / nextMaintenanceDelay):
 *   await w.maintain()   // one step: keep a WHYPE gas note, merge notes so one note covers a typical trade
 *
 * Privacy of the data path: the wallet downloads ALL leaves and ALL nullifiers (identical for every user) and checks
 * them locally; token metadata comes from the indexer's full token list; fees from the relayer's shared fee table. It
 * never asks a server about its own notes, nullifiers or tokens. After its own transaction it inserts the new leaves
 * from the receipt logs at once (no wait for the indexer), so a fresh buy can be sold immediately. That receipt comes
 * from the wallet's OWN RPC, never from the relayer: without it nothing is inserted and the indexer fills in later.
 *
 * Relayer fee: paid from a WHYPE "gas note" whenever the wallet has one that is not needed as a main input, so a
 * private transfer reveals nothing about which token moved. Without a free WHYPE note the fee is taken from the
 * main notes and the token of that transaction becomes visible (progress `fee-visible` + warning FEE_VISIBLE).
 */
import { type Address, type Hex, type PublicClient, type WalletClient, type LocalAccount } from 'viem';
import { SottoKeys, type ShieldedAddress } from './keys.js';
import { Note } from './note.js';
import { type VaultArtifacts } from './vaultTx.js';
import { IndexerClient, RelayerClient, type ClientOptions, type VaultKind } from './clients.js';
import { OpTimeline, type MarkEvent, type Timed } from './timeline.js';
import { QuoteBook, type QuoteBookOptions } from './quoteBook.js';
import { PriceGuard, type PriceGuardOptions } from './priceGuard.js';
import { type Route } from './uniswap.js';
import type { Recipient } from './wallet.js';
import { type PrivacyConfig, type PrivacyWarning, type DepositRecord } from './privacy.js';
import { PrivacyQueue, type KVStore, type ScheduledItem, type Executor } from './scheduler.js';
import { TicketDesk, type TicketDeskOptions } from './ticketDesk.js';
import { QuickTrades, type QuickTradeOptions } from './quickTrade.js';
import { FeeGuard, type FeeCapOptions } from './relayGuard.js';
export interface VaultDeployment {
    chainId: number;
    hub: Address;
    registry: Address;
    /** SottoRegistryV2 (ML-KEM key hash of each @name). Unset = @names cannot be paid or registered (clear error) */
    registryV2?: Address;
    vault: Address;
    vaultSwapAdapter: Address;
    WHYPE: Address;
    USDC: Address;
    v3Quoter?: Address;
    /** local / test deployments: the TestLaunchpad that stands in for Montra (never set on mainnet) */
    launchpad?: Address;
    /** pre-proved trade tickets (docs/TICKETS.md); without it buyFast / sellFast use the normal private swap */
    ticketSwapAdapter?: Address;
    sessionFundingAdapter?: Address;
    /**
     * the relayer address the wallet pays (extData.relayer). Without it, the address the relayer reports must be in
     * the wallet's `relayers` allowlist, else every relayed transaction is refused (RELAYER_NOT_TRUSTED).
     */
    relayer?: Address;
    [k: string]: unknown;
}
export type VaultProgress = {
    stage: 'syncing';
} | {
    stage: 'merging';
    token: Address;
    step: number;
    of: number;
} | {
    stage: 'proving';
    token: Address;
} | {
    stage: 'relaying';
    hash?: Hex;
} | {
    stage: 'approving' | 'depositing';
    token: Address;
    hash?: Hex;
} | {
    stage: 'route';
    description: string;
    rejected?: string;
} | {
    stage: 'retrying';
    reason: string;
}
/** no free WHYPE gas note: this transaction pays the relayer in `token`, which makes the token visible */
 | {
    stage: 'fee-visible';
    token: Address;
}
/** a withdrawal / deposit part was put into the client-side queue */
 | {
    stage: 'scheduled';
    item: ScheduledItem;
}
/** a large withdrawal was queued on-chain by the vault (24 h exit delay, see docs/VAULT.md) */
 | {
    stage: 'exit-queued';
    id: number;
    releaseAt: number;
}
/** the relayer sends `amount` wei of native HYPE to the fresh recipient right after the withdrawal (for its gas) */
 | {
    stage: 'gas-drop';
    recipient: Address;
    amount: bigint;
}
/** ticket upkeep in the background (prove / reprove / split / drop) */
 | {
    stage: 'ticket';
    action: string;
    detail?: string;
}
/** a point of an action's click-to-inclusion timeline (timeline.ts) */
 | MarkEvent
/**
 * the relayer reports the transaction included (a UI can show it as done now). The wallet's own state follows from
 * its own RPC receipt right after (mark `confirmed`); a relayer that lied is caught there (the call then throws).
 */
 | {
    stage: 'included';
    hash: Hex;
    blockNumber: bigint;
};
export interface VaultBalance {
    token: Address;
    symbol: string;
    decimals: number;
    balance: bigint;
    notes: number;
}
/** a line of the wallet's local history (kept on the device, encrypted) */
export interface LocalHistoryEntry {
    time: number;
    type: 'deposit' | 'send' | 'withdraw' | 'swap' | 'merge';
    token: Address;
    amount: string;
    hash: Hex;
    counterparty?: string;
    tokenOut?: Address;
}
export interface WithdrawOptions extends RelayOptions {
    /** account index of the fresh address (default: the next unused one) */
    freshIndex?: number;
    /**
     * ask the relayer to send a little native HYPE to the recipient for its gas (paid inside the relayer fee, kind
     * `withdraw_gas`). Default: on for fresh one-time addresses (they start with no HYPE, and funding them from a
     * wallet of your own would link the two), off for an address you name.
     */
    gasDrop?: boolean;
    /** a background spend (an order fill, upkeep): never takes a gas note back from the user's own prepared trades */
    noPreempt?: boolean;
}
export interface RequestPlan {
    token: Address;
    parts: {
        amount: bigint;
        notBefore: number;
        recipient?: Address;
        recipientIndex?: number;
    }[];
    /** what could not be standardized (not sent unless `includeRemainder`) */
    remainder: bigint;
    /** extra relayer fees because of the split, in `token` units when known (withdrawals) */
    extraRelayerFees?: bigint;
    warnings: PrivacyWarning[];
    group: string;
}
/**
 * Standard sizes of the gas note split off a WHYPE deposit (shieldTwo): 0.05 / 0.5 / 5 WHYPE. The split is public, so
 * it is one of these fixed sizes for every client and amount (privacy audit #7: a fee-based or amount-based split,
 * 0.14 / 0.06 in one client and 2/3 : 1/3 in another, fingerprinted the client). The smallest size that covers ten
 * transfer fees at the relayer's (bucketed, same for everyone) fee is used.
 */
export declare const GAS_NOTE_SIZES: readonly [bigint, bigint, bigint];
/** the public fingerprints of one private transaction (they are on chain once it lands) */
export interface SpendFingerprints {
    nullifiers: Hex[];
    commitments: Hex[];
    /**
     * a ticket: the hash of the order's output ciphertext, which is on chain with it. All orders of one ticket share the
     * proof, so the other two cannot tell which of them was executed. Keep it with them
     */
    order?: Hex;
}
/** what one user action hands to the relayer (SottoVaultWallet.onRelay), once per submission, right before it */
export interface RelayedSpend {
    /** the action's id (timeline.ts); none for upkeep such as merges */
    op?: string;
    /** nullifiers of the wallet's own notes in it: whatever hash a relayer names, only a transaction with them is this one */
    nullifiers: Hex[];
    /** a swap: what the wallet's own quote said it brings */
    quotedOut?: bigint;
}
export type SpendOutcome = {
    status: 'landed';
    hash: Hex;
    blockNumber?: number;
} | {
    status: 'dead';
} | {
    status: 'open';
};
export interface SendOptions {
    /**
     * awaited when the proof is ready and BEFORE anything is submitted, once per submitted proof (again when a stale proof
     * is made anew): store the fingerprints to learn later what became of it (spendOutcome). Throwing calls the send off.
     */
    beforeRelay?: (a: SpendFingerprints) => Promise<void>;
    /** awaited right before a merge of own notes that this call needs first is submitted. Throwing calls the whole call off */
    mayRelay?: () => Promise<void>;
    /**
     * earlier transactions of the SAME payment that may still land: this one spends at least one note of every one of them,
     * so that the chain accepts at most one of them all (the proofs this call itself submits always count as well).
     * EARLIER_NOTES_BUSY when that is not possible right now (no other one is made). An entry is the nullifiers of one, or the
     * fingerprints `beforeRelay` gave: then the wallet looks itself, leaves out the ones that can never land any more, and
     * returns the hash of one that did land instead of sending.
     */
    conflictWith?: readonly (readonly Hex[] | SpendFingerprints)[];
    /**
     * with `beforeRelay`: stop waiting when the relayer has not said within this time that it sent the transaction (default
     * 60 s). It may still send it. Without `beforeRelay` there is no limit
     */
    answerMs?: number;
    /** refuse (FEE_TOKEN_VISIBLE) instead of paying the relayer fee in the token, which would reveal it */
    noVisibleFee?: boolean;
    /** upkeep, not a user's action: proofs of clicks go first, no gas note is taken back from a prepared transaction */
    background?: boolean;
    /** refuse (SPEND_OVER_CAP) to pay more than this; see SpendCap */
    cap?: SpendCap;
    /**
     * when the user asked for this action (unix ms, default: now). Give the time of the first try to every further try of one
     * call: when another tab made the same action since then, this one is not sent (MADE_ELSEWHERE)
     */
    since?: number;
}
/** a call whose transactions are put on record, or that continues an earlier one (send, withdraw, swap, buyFast, sellFast) */
export type RelayOptions = Pick<SendOptions, 'beforeRelay' | 'mayRelay' | 'conflictWith' | 'answerMs' | 'since'>;
/** the relayer fees a confirm window showed (spendPreview), all transactions of the call together */
export interface SpendCap {
    feeToken: Address;
    fee: bigint;
    /** at most this many merges of own notes first */
    merges: number;
    /** made from the cached fee table a moment ago: no request for a new one at the click */
    cached?: boolean;
}
/** what a swap of at most a typed amount does (swapPlan) */
export interface SwapPlan {
    /** the public amount that is swapped (rounded) */
    amountIn: bigint;
    /** the most that leaves the balance of tokenIn: amountIn, and the relayer fee when tokenIn pays it */
    spent: bigint;
    cap: SpendCap;
}
/** the numbers the user was shown: the swap is made within them or not at all (SPEND_OVER_CAP, BEYOND_LEVEL) */
export interface SwapLimit extends Pick<SwapPlan, 'amountIn' | 'cap'> {
    minOut: bigint;
}
/** a swap of exactly the amount a confirm window showed */
export interface ExactSwapOptions extends Pick<SendOptions, 'noVisibleFee' | 'cap'> {
    /**
     * amountIn is swapped as it is (the caller rounded it: roundExitAmount) and the fee is paid on top of it
     */
    exactIn?: boolean;
    /** the amount the user asked for, when amountIn was made from it: the same one again is the same swap, whatever the fee */
    typed?: bigint;
}
/** a send / withdrawal result with its timeline (sendTimed, withdrawTimed, prepared submits) */
export interface TimedHash extends Timed {
    hash: Hex;
}
/** a swap / fast trade result with its timeline */
export interface SwapResult extends Timed {
    hash: Hex;
    route: Route;
    amountIn: bigint;
}
/**
 * how a fast trade ran: a pre-proved ticket, a swap prepared while the token was on screen (QuickTrades), or the
 * normal private swap with a proof at the click
 */
export type FastTradePath = 'ticket' | 'prepared' | 'fallback';
export type FastTradeResult = SwapResult & {
    viaTicket: boolean;
    path: FastTradePath;
    /** a prepared swap that had to be proved again at the click (path 'fallback' then; retryReason says why) */
    reproved?: boolean;
};
export type PreparedKind = 'send' | 'withdraw' | 'swap';
export type PreparedState = 'preparing' | 'ready' | 'failed' | 'submitting' | 'submitted' | 'cancelled' | 'expired';
/**
 * A transaction proved ahead of the click (prepareSend / prepareWithdraw / prepareSwap): everything up to the relay
 * is done in the background (rounding, privacy warnings, note selection incl. merges, fee plan, route + calldata for
 * swaps, the proof), and its input notes are reserved (other spends, merges and ticket upkeep leave them alone; the
 * balance still shows them) until submit / cancel / expiry. One per form: when the form changes, cancel() the old
 * one and prepare again (the wallet does not do that for you).
 */
export interface Prepared<R> {
    readonly id: string;
    readonly kind: PreparedKind;
    /** the amount that will leave the notes (rounded for public exits); final once `ready` resolved */
    amountIn: bigint;
    /** swaps: the quoted output of the prepared route */
    amountOut?: bigint;
    /** swaps: the minimum output the proof enforces (the router order's on-chain minimum) */
    readonly minOut?: bigint;
    /** swaps: the prepared route's description */
    readonly route?: string;
    /** swaps: unix ms of the quote the route came from */
    readonly quotedAt?: number;
    /** swaps prepared with `plan`: the amounts and fees the proof keeps to */
    readonly plan?: SwapPlan;
    /** unix ms: after this the reservation ends and submit() prepares again (normal path, `reproved: true`) */
    expiresAt: number;
    readonly state: PreparedState;
    /** why submit() would prove again right now (local checks only, no network), or undefined */
    check(): string | undefined;
    /**
     * why a background refresher should prove it again now (check(), plus: the quote moved beyond half the slippage
     * either way, the root is past 60% of the root history, the expiry is near), or undefined
     */
    stale(): string | undefined;
    /** resolves when the proof is ready (rejects if preparing failed; submit() then runs the normal path) */
    readonly ready: Promise<void>;
    /**
     * relay it (click). No proof at the click unless the prepared one became invalid (inputs spent, root too old, fee
     * changed, swap deadline near or a better quote, relayer rejected it before sending): then it runs the normal
     * method once, transparently, and reports `reproved: true`. Rejects after cancel() or a second submit().
     * `limit` (swaps): a proof outside it is not relayed; the one made instead keeps to it. `since`: see SendOptions.
     */
    submit(limit?: SwapLimit, o?: Pick<SendOptions, 'since'>): Promise<R & {
        reproved: boolean;
        retryReason?: string;
    }>;
    /** release the reserved notes; submit() afterwards rejects */
    cancel(): void;
}
/**
 * A ready quick swap kept on the device (EncryptedStore, `quick/v1/<token>:<side>`), so a click right after a browser /
 * extension restart only relays (prepared at most its TTL ago). It spends only this wallet's own notes into this
 * wallet's own output note through a route fixed in the proof, and like every prepared proof it leaves the device only
 * at the click. On restore it is used only when its expiry is not near, every input note is known, unspent and not
 * held by anything else, and (before it counts as ready) a fresh quote confirms its quote moved less than half the
 * slippage. The relayer re-checks root, nullifiers, fee and the router call as for any proof.
 */
export interface PersistedQuickSwap {
    v: 1;
    tokenIn: Address;
    tokenOut: Address;
    /** the amount the swap was asked for (before fee / rounding): the click's fallback proves this again */
    requested: string;
    includeFee?: boolean;
    sellAll?: boolean;
    slippageBps: number;
    group?: string;
    amountIn: string;
    amountOut: string;
    minOut: string;
    quotedAt: number;
    expiresAt: number;
    route: {
        venue: string;
        description: string;
    };
    /** BuiltSpend: the proof, extData, the input notes (commitments), fee and the tree size of its root */
    built: {
        tx: string;
        spent: string[];
        feeToken: Address;
        feeKind: VaultKind;
        fee: string;
        leaves: number;
    };
}
/**
 * A fast trade's ticket attempt failed. If the order reached the relayer and may have been SENT (the relayer reported
 * a hash, or the connection broke without a definite answer), the outcome is unknown: the trade may still land, so the
 * same call must NOT fall back to a second trade (that could buy / sell twice). Returns the error to throw then, or
 * null when the attempt certainly spent nothing (failed before the relayer, a relayer refusal, an on-chain revert).
 */
/** fresh one-time address indexes below this are scannable after a restore (see freshAddress) */
export declare const FRESH_SCAN_SPACE: number;
/**
 * Fresh indexes live in per-install LANES: index = lane x FRESH_LANE_SIZE + counter. An install picks a random lane
 * (0 .. FRESH_LANES - 1) the first time it needs one and counts up inside it, so two installs of one seed (extension,
 * site, a bot) only meet when they picked the same lane (1 in 256 per pair), never by stepping onto each other's
 * counters (review round 3 R1).
 */
export declare const FRESH_LANES = 256;
export declare const FRESH_LANE_SIZE = 4096;
/** an index handed out but never submitted is handed out again only after this long (another tab may still use it) */
export declare const FRESH_REUSE_AFTER_MS: number;
export declare function ticketOutcomeUnknown(op: Pick<OpTimeline, 'timeline' | 'hash'>, fromMark: number, e: unknown): Error | null;
/**
 * What an action throws when it ends while something it handed to the relayer may still land, whatever stopped it (a
 * refusal, a lost answer, the price, the fee cap). The message never repeats the one of `cause`.
 */
export interface OutcomeUnknownError extends Error {
    code: 'OUTCOME_UNKNOWN';
    /** what may still land */
    open: SpendFingerprints[];
    /** true: the relayer refused every one of them, false: the answer to at least one was lost */
    refused: boolean;
    /** this call handed over nothing: `open` is from an earlier try of the same action */
    repeat?: true;
    /** the transaction, when it is known */
    hash?: Hex;
    /** unix seconds: the relayer refuses its notes until then (it reverted on chain), so the same action fails until then */
    retryAfter?: number;
    cause: unknown;
}
export declare class SottoVaultWallet {
    readonly keys: SottoKeys;
    readonly client: PublicClient;
    readonly dep: VaultDeployment;
    readonly indexer: IndexerClient;
    readonly relayer: RelayerClient;
    readonly artifacts: VaultArtifacts;
    /** privacy policy (max privacy ON by default); change fields freely */
    privacy: PrivacyConfig;
    /** encrypted, device-local storage: queue, deposit records, history, fresh-address counter */
    readonly store: KVStore;
    readonly queue: PrivacyQueue;
    onProgress?: (p: VaultProgress) => void;
    onPrivacy?: (w: PrivacyWarning) => void;
    private readonly openActions;
    /** executors for custom scheduled kinds (e.g. 'fund' for alias / perp funding) */
    readonly executors: Record<string, Executor>;
    private rows;
    private scanned;
    private owned;
    private pending;
    private tokenList?;
    private meta;
    private live?;
    private bg?;
    /** the vault tree, extended incrementally (tree.ts), restored from the device cache at start-up */
    private treeCache;
    /** the synced state on this device (syncCache.ts): leaves, nullifiers, this wallet's notes, the tree */
    private readonly syncCache;
    private restoring?;
    private syncing?;
    private scanning?;
    private started?;
    private saveTimer?;
    /** the state came from the device cache and was not checked against the indexer and the chain yet */
    private fromCache;
    /** swap quote proxy (privacy audit #4) and the transport hook used for quotes */
    private readonly quoteProxyUrl?;
    private readonly quoteFetch?;
    constructor(o: {
        keys: SottoKeys;
        publicClient: PublicClient;
        deployment: VaultDeployment;
        indexerUrl: string;
        relayerUrl: string;
        artifacts: VaultArtifacts;
        onProgress?: (p: VaultProgress) => void;
        onPrivacy?: (w: PrivacyWarning) => void;
        /** partial privacy config merged over the defaults */
        privacy?: Partial<PrivacyConfig>;
        /** publish the ML-KEM key to the key directory at start() (default true: otherwise the address cannot be paid) */
        autoPublishPqKey?: boolean;
        /** device storage (chrome.storage / localStorage adapter from scheduler.ts); encrypted with the keys */
        store?: KVStore;
        /** transport options for indexer + relayer (custom fetch for Tor / OHTTP / proxy, see docs/EXTENSION.md) */
        transport?: ClientOptions;
        /** pre-proved trade tickets: stock targets, privacy delay, slippage (docs/TICKETS.md) */
        tickets?: TicketDeskOptions;
        /**
         * relayer addresses the wallet may pay when the deployment pins none (`deployment.relayer`); the address the
         * relayer reports must be one of them. Ignored (the pinned one is used) when the deployment has `relayer`.
         */
        relayers?: Address[];
        /**
         * independent cap of every relayer fee (relayGuard.ts): own gas price x gas table x `multiplier` (default 2),
         * absolute ceilings `maxWei` (WHYPE, default 0.05) and `perToken` (default: 5 USDC for the deployment's USDC;
         * other tokens never pay a fee). Above it: RELAYER_FEE_TOO_HIGH.
         */
        feeCap?: FeeCapOptions;
        /** how long to wait for the own RPC's receipt of a relayed transaction before leaving it to the indexer (default 20 s) */
        receiptTimeoutMs?: number;
        /**
         * cross-context lock for everything that changes the fresh indexes (several tabs / workers on one store): the site wallet
         * passes a Web Lock `sotto-fresh-<wallet>`. Default: the lock of this store and account (storeMutex), in every tab
         */
        freshLock?: <T>(fn: () => Promise<T>) => Promise<T>;
        /**
         * swap quotes (KyberSwap routes / build, Montra token lookups) through this server (services/bridge-keeper
         * `/v1/swap/*`): the third parties see our server's IP, not the user's, next to amounts that become public in
         * the swap (privacy audit #4). Unset = direct calls (fallback). They use `transport.fetch` when given.
         */
        quoteProxyUrl?: string;
        /**
         * client for EVERY on-chain read of route quoting (quoteRoutes: Uniswap / Montra / launchpad / v4 quoters).
         * Default: publicClient. Wallets should pass the keeper's read-only quote RPC, so the user's IP never reaches the
         * public RPC next to the pair and amount of a coming swap:
         *   createPublicClient({ transport: http(quoteRpcUrl(keeperUrl), { batch: true }) })
         * The proxy accepts only eth_chainId / eth_blockNumber / eth_getCode / eth_call with to, data|input, from, gas,
         * value (what viem readContract / simulateContract / multicall send) and NO state override: the one quote that
         * needs an override (montraRoutes.ts quoteMontraVia, Montra launches quoted in KNTQ / MONTRA + direct Ramses v3)
         * is refused there and that venue then yields no route (KyberSwap still covers those pools).
         */
        quoteClient?: PublicClient;
        /**
         * independent price check of the route a swap / ticket order is built for (priceGuard.ts, security review 3 M-3):
         * on by default whenever `quoteClient` is not `publicClient` (quotes come through the keeper); its reads go through
         * `publicClient` (the user's own RPC) at fixed reference amounts. false = off.
         */
        priceGuard?: false | Partial<Omit<PriceGuardOptions, 'quote' | 'whype' | 'usdc'>>;
        /** background quote book (w.quotes): refresh / max age / concurrency / slippage of pre-built executions */
        quoteBook?: QuoteBookOptions;
        /** quick trades (w.quick): prepared quick buy / sell per visible token, rate limit, TTL */
        quick?: QuickTradeOptions;
    });
    /**
     * quick trades (option F): one swap proved ahead per direction for the token on screen, used by buyFast / sellFast
     * when no ticket is ready (quickTrade.ts)
     */
    readonly quick: QuickTrades;
    /** pre-proved trade tickets (docs/TICKETS.md) */
    readonly tickets: TicketDesk;
    /** background quotes + pre-built router calldata for the click path (quoteBook.ts) */
    readonly quotes: QuoteBook;
    /** on-chain reads of route quoting (constructor option `quoteClient`, default publicClient) */
    readonly quoteClient: PublicClient;
    /** independent check of quoted routes through publicClient (undefined when quotes already come from it) */
    readonly priceGuard?: PriceGuard;
    /** notes reserved by prepared transactions (commitment strings): no other spend uses them */
    private prepReserved;
    /**
     * who holds each reserved note: `<group>#<id>` of a prepared transaction (group '' = none). Two prepared
     * transactions of the same group (the quick buy and quick sell of one token) may share a note (the WHYPE gas note):
     * only one of them is ever relayed, the other one then sees the note spent and is proved again.
     */
    private prepOwners;
    /** notes the relayer just refused as in flight / spent (another device, a lagging view): avoided for a minute */
    private suspect;
    /** told of everything right before it is handed to the relayer (the public SDK binds receipts to its trades with it); throwing calls it off */
    onRelay?: (e: RelayedSpend) => void;
    /** prepared transactions by owner: a user's action may take back a WHYPE gas note a background preparation holds */
    private prepCancel;
    private reserveNotes;
    private releaseNotes;
    /** reserved by a prepared transaction outside `group` (a group's own members may share notes) */
    private heldByOthers;
    /** independent relayer fee cap (relayGuard.ts) */
    readonly feeGuard: FeeGuard;
    private readonly relayers;
    private readonly receiptTimeoutMs;
    private usdcDecimals?;
    /**
     * Load the prover (bb.js WASM, circuit, verification key, SRS) now, so the next send/swap only pays for the
     * proof itself. Call it when a send or trade screen opens; it is shared and loads once.
     */
    warmup(): Promise<void>;
    /**
     * Bring the wallet up right after it is created / unlocked (browser or extension start): the prover starts loading,
     * the synced state is read from the device cache (syncCache.ts) and only what is new since the last run is synced.
     * Resolves when the notes are known (rejects on a sync failure; calling again retries). Idempotent. Background
     * preparations (quick trades, prepared forms) may start from the cached state before it resolves.
     */
    start(o?: {
        warmup?: boolean;
    }): Promise<void>;
    /** the state is ready for background work: restored from the device cache, or synced */
    get stateKnown(): boolean;
    /** read the device cache once (before the first sync); nothing when there is none or it does not check out */
    private restore;
    /** write the synced state to the device cache now (also done a few seconds after each sync) */
    saveSync(): Promise<void>;
    /** what the last save wrote (leaves, nullifiers, live notes) */
    private savedWhat?;
    private scheduleSave;
    /** the restored history continues the chain: the root of every leaf known now is a root the vault knows */
    private checkCachedRoot;
    private emit;
    private warn;
    /** a new action timeline whose marks go out as progress `{ stage: 'mark' }` */
    private newOp;
    /** without the notes a prepared transaction reserved (`group`: except the ones only that group holds) */
    private free;
    /** notes(token) for spending: without notes reserved by prepared transactions */
    private spendable;
    /**
     * this wallet's unspent notes of `token` from what it already knows (no sync, no network): for background checks
     * such as "did the position change since the quick sell was prepared"
     */
    localNotes(token: Address): Note[];
    private localUnspent;
    /** the local balance of `token` (localNotes, no network) */
    localBalance(token: Address): bigint;
    /**
     * Keep the click path warm: the relayer's keep-alive connection (RelayerClient.warm), the ticket store and the
     * vault tree counters (TicketDesk.warm). Call when a trade / send screen opens and every ~2 s while it is open.
     */
    warm(): Promise<void>;
    get vault(): `0x${string}`;
    /** keep leaves and nullifiers updated from the indexer's push stream (same stream for every client) */
    startLiveSync(o?: {
        onError?: (e: unknown) => void;
    }): void;
    stopLiveSync(): void;
    private applyStream;
    /**
     * bring leaves (checked against the on-chain count) and nullifiers up to date. Concurrent callers share one sync.
     * After a restart the device cache is read first (only the delta is downloaded; the cached history is checked
     * against the indexer: its last leaf / nullifier is downloaded again and must match).
     */
    sync(): Promise<void>;
    private syncNow;
    /** forget the synced state (`all`: also the nullifier stream and the device cache: a full sync follows) */
    private resetSync;
    /** try-decrypt only the leaves not seen yet (yields to the event loop every ~30 ms: a cold start decrypts thousands) */
    private scan;
    /**
     * Sync and return ALL this wallet's unspent notes, every token, largest first. `cached`: background work
     * (preparations) does not wait for a sync that is already running (the start-up delta): it uses what is known (the
     * device cache, the last sync); a proof made on it is checked again before it is relayed (spent inputs, root age).
     */
    allNotes(o?: {
        cached?: boolean;
    }): Promise<{
        notes: Note[];
        leaves: bigint[];
    }>;
    /** unspent notes of one token, largest first (`cached`: see allNotes) */
    notes(token: Address, o?: {
        cached?: boolean;
    }): Promise<{
        notes: Note[];
        all: Note[];
        leaves: bigint[];
    }>;
    balance(token: Address): Promise<bigint>;
    /** private balance of every token held, from one sync */
    balances(): Promise<VaultBalance[]>;
    /** the indexer's full token list (same for everyone), refreshed every minute */
    private tokens;
    private tokenMeta;
    /**
     * '@name', a `sotto1…` address (or payment link) or a decoded address -> the recipient, with its ML-KEM key: from
     * the address / link itself, else from the key directory, always checked against the address's key hash.
     */
    resolve(to: Recipient): Promise<ShieldedAddress>;
    private resolveName;
    /**
     * Attach this wallet's ML-KEM key hash to @name (SottoRegistryV2), so it can be paid. Sent from the name's controller
     * (already publicly linked to the name); the wallet publishes the key itself at start (publishPqKey).
     */
    setPqKeyHash(wallet: WalletClient, name: string): Promise<Hex>;
    /**
     * Publish this wallet's ML-KEM-768 key to the key directory (an HTTP request to the indexer through the wallet's
     * transport, not a transaction: no public wallet is linked). start() does it once by itself.
     */
    publishPqKey(): Promise<{
        hash: string;
        added: boolean;
    }>;
    /** true if the key directory serves this wallet's ML-KEM key (i.e. the address can be paid without a payment link) */
    pqKeyPublished(): Promise<boolean>;
    /**
     * Make sure the key directory serves this wallet's ML-KEM key (once per indexer, remembered in the store): a lookup
     * (bucketed, like any sender's), and a publish only if it is missing. Run by start(); errors are kept for the UI
     * (`pqKeyStatus`) and retried at the next start.
     */
    ensurePqKeyPublished(): Promise<boolean>;
    private pqPublishing?;
    private readonly autoPublishPqKey;
    /** 'published', 'unknown' (not checked yet) or 'not published: <reason>' */
    pqKeyStatus: string;
    /**
     * Register @name: SottoRegistry (the name, publicly linked to `wallet` as its controller) and SottoRegistryV2 (the
     * ML-KEM key hash, so the name can be paid). Two transactions from `wallet`. Throws while SottoRegistryV2 is missing.
     */
    register(wallet: WalletClient, name: string): Promise<Hex>;
    /**
     * Relayer fee for `kind`, in units of `token` (WHYPE / USDC from the shared fee table), checked against the
     * wallet's own cap (relayGuard.ts): throws RELAYER_FEE_TOO_HIGH above it, RELAYER_FEE_UNPRICEABLE for a token the
     * wallet cannot bound (then it is not even asked for: asking names the token to the relayer).
     */
    fee(token: Address, kind: VaultKind): Promise<bigint>;
    /**
     * What a gas drop costs and delivers, for the UI before a withdrawal: `drop` = wei of native HYPE the relayer sends
     * the fresh recipient (the same for everybody; 0 when the relayer does not say), `withDrop` / `without` = the
     * relayer fee in `token` units for the withdrawal with / without it (both checked against the wallet's fee cap).
     */
    gasDropQuote(token: Address): Promise<{
        drop: bigint;
        withDrop: bigint;
        without: bigint;
    }>;
    /**
     * One-time EVM account #i for withdrawals, derived from the Sotto spending key (recoverable from the seed):
     * key = keccak256(WITHDRAW_LABEL ‖ spendingKey ‖ i) mod n. Each withdrawal goes to a new one by default.
     */
    withdrawAccount(index: number): LocalAccount;
    /**
     * A new fresh address (reserves it), from THIS DEVICE'S STORE ONLY: no chain read happens here (review SDK-1 N3: a
     * probe of the next address before every withdrawal told the RPC which addresses are coming).
     *  - serialised in this process (N4) and across tabs (round 3 R4);
     *  - an index handed out earlier that never went into a submitted withdrawal, and is older than
     *    FRESH_REUSE_AFTER_MS, is handed out again (N5);
     *  - otherwise the next index of this install's LANE (a random lane, see FRESH_LANES): highest index in the lane
     *    + 1 + a random gap of 0-7 (R1: installs of one seed never step onto each other's indexes).
     * `scanFreshAccounts` finds them again after a restore (the only place that reads the chain for them).
     */
    freshAddress(): Promise<{
        address: Address;
        index: number;
    }>;
    private freshLock;
    private readonly crossFresh;
    /** fresh indexes handed out in this process and not yet in a submitted withdrawal */
    private freshInProcess;
    /** this wallet instance (a tab, the extension worker, a bot process): who handed an index out */
    private readonly freshCtx;
    /** a random integer below n (CSPRNG; tests may replace it to simulate many installs) */
    protected freshRand(n: number): number;
    private freshAddressNow;
    /** the handed-out fresh index of `to`, if it is one */
    private freshIndexOf;
    /** a withdrawal to fresh address `to` is being submitted: from now on its index is never handed out again */
    private freshSubmitting;
    private freshSubmittingNow;
    /** the withdrawal was never handed to the relayer: its index may be handed out again (if the store fails, it stays used) */
    private freshNotSent;
    /** the fresh one-time addresses this device handed out (index + address), in the order they were first handed out */
    freshAccounts(): Promise<{
        index: number;
        address: Address;
    }[]>;
    /**
     * RESTORE ONLY (a seed restored without this device's store): find every fresh address with on-chain history (a
     * nonce, or HYPE / WHYPE / USDC) and record them, and their lanes, so new withdrawals never reuse them. It walks the
     * start of EVERY lane (`laneProbe` indexes, default 32: a lane's first index is below 8, and a refused attempt is
     * retried on the same index by the same context; room for a few unfunded attempts by other contexts) and, in a lane
     * where something is found, on until `gapLimit` (default 128) empty indexes in a row. If addresses are missing, run
     * it again with a larger `laneProbe`. Cost: 256 lanes x 32 = 8,192 addresses for an empty seed, about 4 reads each
     * (32,768 reads, batched by the client), plus up to 128 more addresses per used lane. It is the only place the SDK reads the chain for fresh
     * addresses, and it reads them ALL from one place: pass `client` (your own RPC, or a proxy) to choose who sees that
     * list. Older random 31-bit indexes (before 2026-12-02) are only in the old store.
     */
    scanFreshAccounts(o?: {
        gapLimit?: number;
        laneProbe?: number;
        lanes?: number[];
        client?: PublicClient;
        record?: boolean;
    }): Promise<{
        index: number;
        address: Address;
    }[]>;
    /** public addresses this wallet deposited from (device-local record) */
    depositRecords(): Promise<DepositRecord[]>;
    localHistory(): Promise<LocalHistoryEntry[]>;
    private readonly listLock;
    /** change one value of the store: read, changed and written in one turn, whatever other tabs do */
    private update;
    private recordDeposit;
    /** the transaction is done: a store that cannot be written, or hangs, does not turn it into a failure or hold it up */
    private record;
    /** public deposits of `token` in the vault (anonymity hint from the shared token list) */
    publicDeposits(token: Address): Promise<number | undefined>;
    /** warnings for a withdrawal before the user confirms it (UI: show them; nothing is sent) */
    privacyCheck(x: {
        token: Address;
        amount: bigint;
        recipient?: Address;
        when?: number;
    }): Promise<PrivacyWarning[]>;
    /**
     * Deposit `amount` of `token` now (WHYPE: native HYPE is wrapped automatically) with the proofless shield.
     * WHYPE deposits split off a gas note (about 20 relayer fees, at most a third) when the wallet has no gas note
     * left, so later private transactions can pay the relayer without revealing their token.
     * For max privacy use requestDeposit (standard amounts).
     */
    deposit(wallet: WalletClient, token: Address, amount: bigint): Promise<Hex>;
    /** size of the gas note to split off a WHYPE deposit (0 = the wallet already has a healthy one) */
    /**
     * A deposit made by ANOTHER wallet into this one (MetaMask / Rabby paying, this wallet receiving): the notes to put
     * in `shield` / `shieldTwo`, owned by this wallet's one-time keys (so the public calldata never carries a reused
     * key), with the same standard gas-note split as `deposit`. Only the external wallet signs (approve + the vault
     * call). `from` is recorded like an own deposit, so a later withdrawal back to it is flagged.
     */
    prepareExternalDeposit(token: Address, amount: bigint, from?: Address): Promise<{
        method: 'shield' | 'shieldTwo';
        vault: Address;
        notes: {
            amount: bigint;
            notePubkey: bigint;
            blinding: bigint;
            encryptedOutput: Hex;
        }[];
    }>;
    private gasReserve;
    private hasGasNote;
    /**
     * Max-privacy deposit: the amount is split into standard parts. The first part is sent now; the others are put in
     * the client-side queue at random times (they need `runScheduled({ walletClient })` later, i.e. the user leaves
     * the funds with the wallet / extension). The remainder is reported and only sent with `includeRemainder`.
     */
    requestDeposit(wallet: WalletClient, token: Address, amount: bigint, o?: {
        includeRemainder?: boolean;
        now?: number;
    }): Promise<RequestPlan & {
        hash?: Hex;
    }>;
    /**
     * Private transfer: `amount` arrives in full, the relayer fee is paid on top (from the gas note if possible).
     * One call pays at most once: proofs it makes again exclude the ones before. When it ends with an error although the
     * relayer has one of them, it throws OUTCOME_UNKNOWN (OutcomeUnknownError), and the same payment again (recipient, token,
     * exact amount) excludes it too (EARLIER_LANDED, once, when it landed). Each proof is on record before it is handed over, so
     * that also holds after a crash. It needs this device's store. To tell equal payments apart keep the fingerprints yourself
     * (`beforeRelay`) and pass them to the next try (`conflictWith`).
     */
    send(token: Address, to: Recipient, amount: bigint): Promise<Hex>;
    /** send() that also returns the action's timeline (marks click ... confirmed, relayer timings, block) */
    sendTimed(token: Address, to: Recipient, amount: bigint, o?: SendOptions): Promise<TimedHash>;
    /**
     * Run one action of the user. `id` tells whether a later one is the same: then that one excludes what this one leaves
     * open. Callers that keep the fingerprints themselves (`beforeRelay`, `conflictWith`) decide that on their own.
     * How an earlier one ended is judged at the latest block, not at a final one (that would hold up every repeat for minutes):
     * if the chain is reorganised after that, a transaction taken for dead can land after all.
     */
    private action;
    private actionFailed;
    /** what became of each transaction of these entries of the record */
    private entryEnds;
    /**
     * RECORD_DAMAGED: start a new record of open transactions. Only after the user checked which of the last payments arrived:
     * one that the old record knew can still land next to a new one. False: the record is fine, nothing was changed
     */
    resetOpenRecord(): Promise<boolean>;
    /** the exactly-once options of a call, kept with its action: they hold on every way it may take */
    private startAction;
    /**
     * What became of a transaction that was submitted without a clear answer (SendOptions.beforeRelay gave its
     * fingerprints). 'landed' and 'dead' are read from a receipt of the wallet's OWN RPC, so a lying indexer or relayer
     * cannot cause either: 'landed' = it is on chain; 'dead' = another transaction spent one of its notes, it can never
     * land. 'open' = none of its notes is spent: it may still land (a reverted one too: anyone can submit it again).
     * Throws when a service needed to tell is not available.
     */
    spendOutcome(a: SpendFingerprints & {
        hash?: Hex;
    }): Promise<SpendOutcome>;
    /** spendOutcome for several transactions: what they have in common is looked up once */
    private outcomes;
    private sendWith;
    private recordSend;
    /**
     * Withdraw NOW to a public address. The recipient gets `amount` minus the protocol fee (0.3%). Without
     * `recipient` the money goes to a fresh one-time address (withdrawAccount(i)); withdrawing to an address that
     * deposited from this wallet raises the WITHDRAW_TO_DEPOSITOR warning. A withdrawal above the token's exit
     * threshold is queued by the vault for 24 h (progress `exit-queued`). For max privacy use requestWithdrawal.
     */
    withdraw(token: Address, amount: bigint, recipient?: Address, o?: WithdrawOptions): Promise<Hex>;
    /** withdraw() that also returns the action's timeline (marks click ... confirmed, relayer timings, block) */
    withdrawTimed(token: Address, amount: bigint, recipient?: Address, o?: WithdrawOptions): Promise<TimedHash>;
    /** any new one-time address is the same recipient: a repeat gets another one */
    private withdrawId;
    private withdrawWith;
    /**
     * Withdraw EVERYTHING of `token` to the public `recipient` (leaving the system, e.g. emptying a test wallet): the two
     * largest notes per transaction, the relayer fee taken from them, no change, exact amounts (not rounded: rounding
     * would leave change behind). Stops when the next pair cannot pay its own fee; that rest is `left` (dust in `dust`
     * notes). No merges: a merge costs a fee and gains nothing here. Not a private exit: use withdraw / requestWithdrawal.
     * (2026-12-03 mainnet: "withdraw balance - fee" could not empty a wallet: the fee for the merges it needed first was
     * not counted, and a merge of two dust notes asked for a negative note: "value does not fit".)
     */
    withdrawAll(token: Address, recipient: Address, o?: {
        maxTx?: number;
    }): Promise<{
        hashes: Hex[];
        withdrawn: bigint;
        left: bigint;
        dust: number;
    }>;
    /** everything a withdrawal decides before the proof: rounded amount, recipient (fresh address), warnings, fee kind */
    private withdrawPlan;
    private recordWithdraw;
    private exitChoices;
    /**
     * The amount a public exit of `amount` of `token` uses under the rounding policy (`privacy.roundPublicExits`,
     * default on). The random pick is remembered for 15 minutes, so a quote / preview and the trade that follows use
     * the same amount.
     */
    exitAmount(token: Address, amount: bigint): bigint;
    /**
     * What a swap of at most `amount` of tokenIn does now, so that a screen can show it and the swap keep to it. The cap is
     * the fee now, merges included, with room for a rise. When a private WHYPE note pays it: the rounded amount, and the fee
     * beside it (part of `spent` when tokenIn is WHYPE itself). Else tokenIn pays it, and the fee comes off BEFORE the
     * rounding, so "all" stays payable; only a WHYPE buy keeps its amount
     * (tickets and quick buys are made for it) and has the fee on top, as long as the balance covers both.
     * From the notes known locally; `waitMs` bounds the wait for a first sync. `own`: for a preparation, which cannot use
     * notes another one holds.
     */
    swapPlan(tokenIn: Address, amount: bigint, o?: {
        own?: boolean;
        group?: string;
        waitMs?: number;
    }): Promise<SwapPlan>;
    /** exitAmount for a swap of `amount` that may use at most `max` (its fee comes off): one pick per `amount` while it fits */
    private exitBelow;
    /** amounts of `token` this wallet already made public: its notes' amounts (deposits, swap outputs, returns) + history */
    private publicAmounts;
    /**
     * What a public exit of `amount` of `token` would really use, before anything is signed (show it in the UI):
     * `amount` is rounded under the policy (the same call with the returned amount keeps it: rounding is idempotent),
     * plus a warning when the typed amount equals one of this wallet's public amounts, and LEFTOVER_ONLY for a sell
     * of nothing but an earlier sale's rounding leftover. A withdrawal (`kind` 'withdraw', the default) also gets the
     * deposit checks (`withdrawalWarnings`): an amount close to one of this wallet's deposits, a withdrawal soon after
     * one, a token few people deposited, and `recipient` being an address this wallet deposited from.
     */
    exitPreview(token: Address, amount: bigint, o?: {
        kind?: 'withdraw' | 'swap';
        recipient?: Address;
    }): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: PrivacyWarning[];
    }>;
    /**
     * The deposit checks of a withdrawal of `amount` (the public, rounded amount) of `token`, for the confirm screen:
     * WITHDRAW_TO_DEPOSITOR, AMOUNT_MATCHES_DEPOSIT (within 1%), TIMING_NEAR_DEPOSIT (inside `timingWindowMs`) and
     * LOW_ANONYMITY. LOW_ANONYMITY only when this wallet deposited the token itself: a token bought inside the pool
     * has no deposit of the user's to be traced back to. The standard-amount hints stay with requestWithdrawal.
     * Deposit records are device-local: a wallet restored on a new device starts without them.
     */
    withdrawalWarnings(token: Address, amount: bigint, recipient?: Address): Promise<PrivacyWarning[]>;
    /** rounding leftover of the last sale of `token` (device-local; cleared when the token is bought again) */
    private leftoverOf;
    private setLeftover;
    private leftoverWarning;
    /**
     * After a trade: a "sell all" leaves its rounding leftover on record (selling only that later is refused unless
     * asked for), a buy of the token clears it (privacy audit #3). A partial sale records nothing: the rest is a real
     * position, its later sale is rounded like any other.
     */
    private afterTrade;
    /**
     * Max-privacy withdrawal: standard parts, each to its own fresh address (or all to `recipient`), each sent at a
     * random time inside the delay window and never sooner than `minAfterDeposit` after this wallet's last deposit of
     * the token. Everything waits in the client-side queue; run `runScheduled()` from a timer. With max privacy off
     * it withdraws now. Returns the plan (show parts, remainder and extra fees to the user).
     */
    requestWithdrawal(token: Address, amount: bigint, o?: {
        recipient?: Address;
        includeRemainder?: boolean;
        now?: number;
    }): Promise<RequestPlan & {
        hash?: Hex;
    }>;
    /** the client-side queue (for the UI) */
    scheduled(): Promise<ScheduledItem[]>;
    /** cancel one scheduled item, or every waiting part of a request (by its group id) */
    cancelScheduled(idOrGroup: string): Promise<number>;
    /** send what is due. Deposits need `walletClient` (the depositing account); custom kinds use `executors`. */
    runScheduled(o?: {
        walletClient?: WalletClient;
        now?: number;
    }): Promise<ScheduledItem[]>;
    /** Merge notes of `token` down to at most `maxNotes`. Dust (worth no more than a relayer fee) is left alone. */
    consolidate(token: Address, maxNotes?: number): Promise<Hex[]>;
    /**
     * ONE maintenance step (call it at random times, never right before a spend): keeps a WHYPE gas note and makes
     * every token "trade-ready" (one note covers the balance, so a trade never waits for a merge). Does at most one
     * transaction per call, so the upkeep of one user is spread over time. Returns what it did.
     */
    maintain(): Promise<{
        action: 'none' | 'merge' | 'gas-split';
        token?: Address;
        hash?: Hex;
        skipped?: string;
    }>;
    private maintainOnce;
    /** random wait before the next maintenance step (default 10-60 min) */
    nextMaintenanceDelay(span?: {
        minMs: number;
        maxMs: number;
    }): number;
    /**
     * Pages: run maintain() + the privacy queue at random times while the page is open. Extensions should use
     * chrome.alarms with nextMaintenanceDelay() / queue.nextDueAt() instead (service workers stop when idle).
     */
    startBackground(o?: {
        walletClient?: WalletClient;
        span?: {
            minMs: number;
            maxMs: number;
        };
        onError?: (e: unknown) => void;
    }): void;
    stopBackground(): void;
    /**
     * The routes a private swap would try now, best first (without those the relayer refused in the last minutes). `amountIn`
     * leaves your notes (adapter fee 0.3% included).
     */
    quoteSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint): Promise<Route[]>;
    /**
     * quoteSwap for DISPLAY (a panel's live quote, a price): answered from the QuoteBook's background stream of exactly
     * this swap (QuoteBook.shared), which every caller of the same pair and amount shares (other panels / tabs / sites
     * on the wallet, the quick trade's own watch); the key stays watched ~20 s after the last call. A click quotes with
     * quoteSwap (or the swap's own path) as before. [] when there is no route right now.
     */
    quoteShared(tokenIn: Address, tokenOut: Address, amountIn: bigint): Promise<Route[]>;
    /** routes for `amountIn` swapped by `adapter` (its 0.3% fee comes off first), best first */
    private quoteRoutes;
    /**
     * the on-chain venues of a pair at `net` (already net of the adapter fee), read through `client`. `independent`:
     * the price guard's reads through the wallet's own RPC (no HTTP lookups through the keeper, security review 3 M-3)
     */
    private onChainRoutes;
    /** local / test deployments only: the TestLaunchpad stand-in for Montra (`deployment.launchpad`) */
    private launchpadRoute;
    /**
     * Private swap: `amountIn` of tokenIn from your notes -> tokenOut, shielded straight back into the vault.
     * Tries routes best-first; if the relayer's simulation rejects one, re-proves with the next (which spends a note of all
     * earlier ones: the chain accepts at most one).
     * `includeFee`: when the fee would come out of tokenIn (no gas note), take it out of amountIn ("sell all").
     */
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        routes?: Route[];
        includeFee?: boolean;
        sellAll?: boolean;
        minOutPer?: {
            out: bigint;
            per: bigint;
        };
        noPreempt?: boolean;
    } & RelayOptions & ExactSwapOptions): Promise<SwapResult>;
    /** the swap's amountIn after `includeFee` and the public-exit rounding (what leaves the notes, public) */
    private swapAmount;
    /** routes of a swap: the caller's, else a fresh QuoteBook entry, else quoted now (the book entry is returned too) */
    private swapRoutes;
    /** routes the relayer refused recently (key: pair + venue + description) -> until, reason */
    private badRoutes;
    private routeKey;
    /** the relayer refused `route` in its simulation: do not use it for this pair for BAD_ROUTE_MS */
    private markBadRoute;
    /** `routes` without the ones refused recently (all of them when every route was refused: the best is tried again) */
    private usableRoutes;
    /**
     * After a refusal BEFORE the send: the relayer's fee table is fetched again (a stale cached bucket would be refused
     * again), notes refused as in flight / spent are avoided for a minute (another device, a lagging view), and a
     * route the simulation refused is skipped for this pair for a while.
     */
    private afterRefusal;
    /**
     * The relayer's simulation says an input is already spent (the same seed on another device spent it): before
     * re-proving, the spent set is synced again (everyone's nullifiers from the indexer: nothing about ours is sent),
     * every reservation of a note now known spent is released (prepared transactions holding it re-prove at their
     * submit) and the refused inputs the indexer does not show spent yet stay avoided until it does (a lagging index).
     */
    private resyncSpent;
    /** router calldata + adapterData of a swap through `route` (pre-built by the QuoteBook when it fits) */
    private swapOrder;
    private afterSwap;
    private swapWith;
    /**
     * calldata for `route`, paying out to `adapter`. Decoded and checked before anything is proved or signed: the
     * router must pay the output to `adapter` (routeCheck.ts; swaps and ticket orders both come through here).
     */
    private routeExecution;
    /**
     * Private buy in about a second. Click order: a ready ticket of exactly `amountIn` WHYPE (0.1 / 0.5 / 1 / 5: the
     * click only signs an order), else a swap prepared for this token and size while it was on screen (QuickTrades,
     * `w.quick.set(token, { buy })`: the click only relays), else a normal private swap with a proof at the click.
     * `path` says which ran; `retryReason` why an earlier way was left (a ticket order refused, a prepared proof that
     * became invalid or was refused). `limit`: the numbers shown for this buy; a ticket or a prepared swap outside them
     * is not used.
     */
    buyFast(tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        routes?: Route[];
        noPreempt?: boolean;
        limit?: SwapLimit;
    } & RelayOptions): Promise<FastTradeResult>;
    private buyWith;
    /**
     * Private sell of `fractionBps` (100% / 50% / 25%) of a position. Click order: its sell ticket when one is ready (no
     * proof at the click), else the sell prepared for this share while the token was on screen (QuickTrades), else a
     * normal private swap of that share of the whole balance (rounded like every public exit).
     */
    sellFast(token: Address, fractionBps?: number, o?: {
        slippageBps?: number;
        routes?: Route[];
        allowLeftover?: boolean;
        noPreempt?: boolean;
    } & RelayOptions): Promise<FastTradeResult>;
    private sellWith;
    /**
     * May a normal trade follow a ticket order that did not go through? Returns when it may (it then excludes the order).
     * Not when the outcome is unknown, and not when the relayer lets the order's notes rest (it reverted on chain): the
     * relayer would refuse a trade that excludes the order, and one with other notes could be executed next to it.
     */
    private ticketFailed;
    /** a quick buy / sell through its prepared swap: the click's timeline continues in the prepared submit */
    private fastPrepared;
    private fastDone;
    /**
     * Spend `amount` of `token` from private notes to an adapter with proof-bound instructions (e.g. funding a one-time
     * Hyperliquid account: `spendToAdapter(plan.out.token, plan.vaultAmount, plan.elysiumBridge, plan.adapterData)`,
     * see perpsFunding.ts). The relayer handles it as an adapter call (kind `swap`). `repeatOf`: what this one is for (its
     * final recipient). One for something else is never taken for a second try; `adapterData` is new with every plan.
     */
    spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex, o?: {
        allowVisibleFee?: boolean;
        repeatOf?: string;
        since?: number;
    }): Promise<Hex>;
    /**
     * Prove a private send now, relay it at the click (`submit()`): the click then costs only the relay. See Prepared.
     * Notes for it are reserved until submit / cancel / expiry (default `ttlMs` 5 min).
     */
    prepareSend(token: Address, to: Recipient, amount: bigint, o?: {
        ttlMs?: number;
    }): Prepared<TimedHash>;
    /**
     * Prove a withdrawal now (amount rounded like withdraw(), privacy warnings now, fresh one-time address reserved
     * now), relay it at the click. Same options as withdraw() plus `ttlMs` (default 5 min). See Prepared.
     */
    prepareWithdraw(token: Address, amount: bigint, recipient?: Address, o?: WithdrawOptions & {
        ttlMs?: number;
    }): Prepared<TimedHash>;
    /**
     * Prove a private swap now: amount rounding (and `includeFee`), route (the QuoteBook's when fresh, else quoted),
     * router calldata with a 900 s deadline, adapterData, proof. At the click only the relay is left. It is re-made
     * (normal swap path, all routes) when the relayer rejects it before the send (the refused route is then skipped),
     * its deadline is within 60 s, or (unless `requoteOnBetter: false`) the QuoteBook has a quote for the same swap
     * better by more than half the slippage. Default `ttlMs` 2 min. `group`: prepared swaps of one group may share the
     * WHYPE gas note (QuickTrades: the quick buy and the quick sell of one token). `plan`: amount and fees of swapPlan
     * (instead of `includeFee`). `atLeast`: the minimum a screen shows for that amount; the proof takes it over while the
     * price allows it.
     */
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        routes?: Route[];
        includeFee?: boolean;
        sellAll?: boolean;
        ttlMs?: number;
        group?: string;
        requoteOnBetter?: boolean;
        plan?: boolean;
        atLeast?: {
            amountIn: bigint;
            minOut: bigint;
        };
    }): Prepared<SwapResult>;
    private rootWindow?;
    /** why a prepared proof cannot be relayed as it is (checked locally, no network), or undefined */
    private preparedInvalid;
    /** the root of a prepared proof is past this share of the root history: a background refresher proves it again */
    private preparedRootOld;
    private prepared;
    /**
     * The quick swap kept on the device for `token` / `side` as a ready prepared swap, if it is still usable for exactly
     * `want` (see PersistedQuickSwap); undefined otherwise (it is then removed).
     */
    private quickRecs?;
    private quickWrite;
    /** the kept quick swaps (one store value); with `change`: changed (expired ones dropped) and written back */
    private quickRecords;
    /** the key of this wallet's local position in `token` (its unspent notes), as QuickTrades compares it */
    private positionKey;
    private restoreQuick;
    /** background ticket upkeep: at most `maxProofs` proofs (default 1) per call. Run it from a timer / alarm. */
    provisionTickets(o?: {
        maxProofs?: number;
    }): Promise<string[]>;
    /**
     * split `note` into [first, rest] with a private self-transfer (fee from a gas note, else from the rest). Returns the
     * hash and the commitment of the `first` output (the ticket desk holds that note for its future ticket).
     */
    private splitNote;
    /**
     * Background upkeep (split / merge / gas split) holds its input notes while it proves (a prepared transaction or a
     * click picking the same note would be refused by the relayer as "already being relayed" or spent). Refuses notes a
     * prepared transaction holds: the upkeep then waits for its next round.
     */
    private holding;
    /** notes backing ready tickets are left alone by merges, gas-note picks and (when possible) normal spends */
    private isReserved;
    /** the WHYPE note kept as gas note: the smallest WHYPE note that pays at least a few relayer fees */
    private gasNoteOf;
    /** main notes of a token: for WHYPE, without the reserved gas note (when there is more than one note) */
    private mainNotes;
    private lastGasFee?;
    /**
     * Relayer payment: a WHYPE gas note that is not one of `mainInputs` (asset stays hidden), or null when there is
     * none and the fee has to come from the main notes.
     */
    private gasPlan;
    /** split a big WHYPE note into [rest, gas note] (self-transfer; fee from a gas note if any, else from itself) */
    private splitGas;
    private merge;
    private mergeOnce;
    private feeVisible;
    /** Spend `amount` (+ relayer fee) of `token`. Picks 1-2 notes, merging first if two are not enough. */
    private spend;
    private spendOnce;
    /**
     * Everything of a spend before the relay: note choice (merging first if two notes are not enough), fee plan,
     * proof. `reserve` (owner key `<group>#<id>`): the chosen inputs are reserved for a prepared transaction right
     * after the choice (before the proof; atomically: a note another preparation took meanwhile is never shared, the
     * choice is made again), released again if building fails. `group`: notes held only by prepared transactions of
     * this group may be used (the quick buy / sell of one token share the gas note). `avoid`: commitments not to use
     * (notes the relayer just refused).
     *
     * Note order (privacy-neutral, no network): notes that back nothing first; then notes held for tickets by this
     * device (ready tickets, split-off ticket notes) or ticket-sized WHYPE notes (ticketSizedNote: what a ticket desk,
     * also another device of the same seed, splits off and waits on); any note last (spending a ticket note only
     * kills that ticket).
     */
    /**
     * What became of the transactions this action handed out before? Only asked about one whose note is spent as far as the
     * indexer knows (so a refused route costs no request); decided by a receipt of the own RPC. Dead ones are forgotten;
     * throws LandedEarlier when one is on chain, EARLIER_LANDED (once, whatever its age) when that one is from an earlier
     * try of the user.
     */
    private judgeEarlier;
    /** how long an action waits, once, for a transaction of another device that holds its notes */
    private earlierWaitMs;
    /**
     * Cancel the background preparations that hold the smallest WHYPE note able to pay a `kind` fee (never a ticket's
     * note, never one in flight). True when such a note was freed.
     */
    private preemptGasNote;
    /**
     * How a `kind` transaction of `token` would pay its relayer fee now: from a private WHYPE gas note (the token stays
     * hidden; notes held by background preparations count, a user's action takes them back), or from the token itself
     * (visible). `fee` is in `feeToken` base units. Local + the relayer's fee table; nothing about the user is sent.
     */
    feePreview(token: Address, kind: VaultKind): Promise<{
        via: 'gas-note' | 'token';
        fee: bigint;
        feeToken: Address;
    }>;
    /**
     * feePreview for spending `amount`, with the merges it needs first (one transaction spends at most two notes): `fee` is
     * all of them together. `short`: the notes cannot pay it. Counted on the local notes; SendOptions.cap enforces it.
     * `local`: no sync first; 'free' = without any note a prepared transaction holds, 'gas' = only WHYPE notes for the fee
     * may be held by one (the default), 'all' = any note may be,
     * and refused ones count too: the repeat of an open action spends them.
     */
    spendPreview(token: Address, kind: VaultKind, amount: bigint, o?: {
        local?: 'free' | 'gas' | 'all';
        group?: string;
    }): Promise<{
        via: 'gas-note' | 'token';
        fee: bigint;
        feeToken: Address;
        merges: number;
        short?: boolean;
    }>;
    /** the call's own copy of the cap (its merges are taken off it), and a fresh fee table: a stale one would be refused */
    private startCap;
    /** the fee of `plan`, or SPEND_OVER_CAP before anything is proved */
    private withinCap;
    private buildSpend;
    /**
     * The notes of a retry: one note that EVERY earlier transaction of this payment spends (each retry is chosen like this,
     * so there is one as long as none of them landed) plus what else the amount needs. It is used although the relayer
     * refused it a moment ago; a background preparation that holds it gives it back.
     */
    private chooseConflicting;
    private relayerAddr?;
    /**
     * extData.relayer: `deployment.relayer` when set (and the relayer must report the same address), else the reported
     * address if it is in the `relayers` allowlist. Anything else throws RELAYER_NOT_TRUSTED before a proof is built.
     */
    relayerAddress(): Promise<Address>;
    /** insert our own transaction's leaves / nullifiers from its logs (no wait for the indexer) */
    private applyLogs;
    /** submit, wait for inclusion, then apply the receipt locally (the next trade can use the new notes at once) */
    private relay;
    /**
     * submit through the relayer, wait, then mark the inputs spent and insert the new leaves from the receipt.
     * The relayer's status / logs are only a "done" signal: leaves and nullifiers are inserted from the receipt of the
     * wallet's own RPC. Without that receipt (no RPC, timeout) nothing from the transaction is inserted (the next sync
     * takes it from the indexer); only this wallet's own input nullifiers are marked spent locally.
     *
     * Inclusion comes from the relayer's streamed answer when it streams (no status round trip), else from its long
     * poll. At that moment progress `{ stage: 'included' }` + mark `included` fire (the UI can show the trade); the own
     * receipt is then read at once (it should exist: the relayer just saw the block) with the same bounded polling
     * (`receiptTimeoutMs`), and mark `confirmed` follows once it is applied.
     *
     * `proof`: the fingerprints of the transaction. From the moment it is handed over it stays with the action
     * (`op.earlier`): a relayer that refuses a proof may keep it and submit it later.
     */
    private relayCore;
    /** default of SendOptions.answerMs */
    private relayAnswerMs;
    /** transactions the relayer called included, without a receipt of the own RPC that spends their notes */
    private readonly claimed;
    /**
     * Notes marked as spent on the relayer's word alone are free again when the own RPC does not know the transaction (or it
     * spent other notes). `nullifiers`: only claims about these. An RPC that cannot be reached decides nothing.
     */
    private checkClaimed;
    /**
     * receipt from the wallet's own RPC, or null. Called once the relayer saw the transaction included: the first read
     * usually hits; a lagging node is polled again quickly at first (50 / 100 / 150 ms), then every 200 ms, at most
     * `receiptTimeoutMs` in total.
     */
    private ownReceipt;
}
