/**
 * The public Sotto client: private balances, sends, swaps, quick meme trades, withdrawals, perps on Hyperliquid from
 * fresh accounts, private sends to HyperEVM, a client-side order engine and launch watching.
 *
 * Keys never leave the process: proofs are made here, the relayer only receives finished proofs. See docs /docs/sdk.
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import type { ActionResult, Amount, Balance, Quote, SottoEvents, Timing, TokenRef, WithdrawResult } from './types.js';
import { OrderEngine, type OrderEngineOptions, type OrderSpec } from './internal/wallet-core/orders.js';
import { type Launch, type SendOptions, type SpendFingerprints, type SpendOutcome } from './internal/sdk/index.js';
import { checkRecipient } from './recipient.js';
import { type Listener } from './events.js';
import { BuilderApi, type BuilderOptions, type Relayed } from './builder.js';
import { InvoicesApi } from './invoices.js';
import { PaymentsApi, type IncomingDeps } from './payments.js';
import { PayoutsApi } from './payouts.js';
import { type IncomingKeys } from './incomingKeys.js';
import type { PaymentRequest } from './paymentRequest.js';
export { checkRecipient };
type Mark = {
    op: string;
    mark: string;
    at: number;
    hash?: string;
    blockNumber?: number;
    reason?: string;
};
type Timed = {
    op?: string;
    timeline?: {
        mark: string;
        at: number;
    }[];
    relayer?: Timing['relayer'];
    blockNumber?: number;
    retryReason?: string;
};
type ActO = {
    since?: number;
    onMark?: (m: Mark) => void;
    onRelay?: (e: Relayed) => void;
};
/** the private wallet the client drives (wallet-core VaultWalletAdapter) */
export interface WalletLike {
    start(o?: {
        warmup?: boolean;
    }): Promise<void>;
    /** the ML-KEM key in the indexer's key directory: 'published' | 'unknown' | 'not published: <reason>' */
    readonly pqKeyStatus?: string;
    /** publish the ML-KEM key now if the directory does not serve it yet (start() does it once by itself) */
    ensurePqKeyPublished?(): Promise<boolean>;
    balances(): Promise<{
        token: Address;
        symbol: string;
        decimals: number;
        balance: bigint;
        notes: number;
    }[]>;
    quote(tokenIn: Address, tokenOut: Address, amountIn: bigint): Promise<{
        amountOut: bigint;
        route: string;
        amountIn: bigint;
    }>;
    sendTimed(token: Address, to: string, amount: bigint, o?: ActO & SendOptions): Promise<{
        hash: Hex;
    } & Timed>;
    unshieldTimed(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean, o?: ActO): Promise<{
        hash: Hex;
    } & Timed>;
    swap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
        minOutPer?: {
            out: bigint;
            per: bigint;
        };
    } & ActO): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path?: string;
    } & Timed>;
    buyFast(token: Address, amountWhype: bigint, o?: ActO): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path: string;
    } & Timed>;
    sellFast(token: Address, fractionBps: number, o?: ActO & {
        slippageBps?: number;
    }): Promise<{
        hash: Hex;
        viaTicket: boolean;
        path: string;
    } & Timed>;
    sellFastSlip?: never;
    exitPreview(token: Address, amount: bigint, kind: 'withdraw' | 'swap'): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: {
            code: string;
            message: string;
        }[];
    }>;
    fee(token: Address, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
    quickSet(token: Address, sel: {
        buy?: bigint | null;
        sellBps?: number | null;
        slippageBps?: number;
    }): unknown;
    quickStatus(token: Address): {
        token: Address;
        buy: unknown;
        sell: unknown;
    };
    quickStop(token?: Address): void;
    quickRenew(token?: Address): number;
    watchToken(token: Address): void;
    unwatchToken(token: Address): void;
    tickets(): Promise<{
        kind: 'buy' | 'sell';
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
    }[]>;
    provisionTickets(): Promise<string[]>;
    warm(): Promise<void>;
    prepareSend(token: Address, to: string, amount: bigint): {
        id: string;
    };
    prepareUnshield(token: Address, amount: bigint, to: Address, gasDrop?: boolean): {
        id: string;
    };
    prepareSwap(tokenIn: Address, tokenOut: Address, amountIn: bigint, o?: {
        slippageBps?: number;
    }): {
        id: string;
    };
    preparedInfo(id: string): Record<string, unknown> | undefined;
    preparedReady(id: string): Promise<Record<string, unknown>>;
    submitPrepared(id: string, o?: ActO): Promise<{
        hash: Hex;
        reproved: boolean;
        amountIn: bigint;
    } & Timed>;
    cancelPrepared(id: string): boolean;
    cancelAllPrepared?(): void;
    onMark(fn: (m: Mark) => void): () => void;
    /** every action awaits `beforeRelay` before each hand-over (the order engine relies on it) */
    readonly recordsHandover?: boolean;
    /** asked right before anything is handed to the relayer; throwing calls that submission off */
    relayGate?: () => void;
    unshield(token: Address, amount: bigint, to: Address | undefined, gasDrop?: boolean): Promise<Hex>;
}
/** the SDK vault wallet underneath (fresh addresses, deposits) */
export interface CoreLike {
    freshAddress(): Promise<{
        address: Address;
        index: number;
    }>;
    withdrawAccount(index: number): {
        address: Address;
    };
    freshAccounts?(): Promise<{
        index: number;
        address: Address;
    }[]>;
    scanFreshAccounts?(o?: {
        gapLimit?: number;
        laneProbe?: number;
        lanes?: number[];
        client?: PublicClient;
        record?: boolean;
    }): Promise<{
        index: number;
        address: Address;
    }[]>;
    /** what became of a submitted transaction, from receipts of the client's own RPC (payouts, settlements, pay) */
    spendOutcome?(a: SpendFingerprints & {
        hash?: Hex;
    }): Promise<SpendOutcome>;
    /** the wallet's own encrypted history (order reconciliation, fresh indexes) */
    localHistory?(): Promise<{
        time: number;
        type: string;
        token: Address;
        tokenOut?: Address;
        amount: string;
        hash: string;
        counterparty?: string;
    }[]>;
}
/** Hyperliquid perps from fresh one-time accounts (wallet-core PerpsService) */
export interface PerpsLike {
    marketRows(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    mids(dexes?: string[]): Promise<Record<string, string>>;
    status(o?: {
        balances?: boolean;
    }): Promise<unknown>;
    summary(): Promise<unknown>;
    fills(): Promise<unknown>;
    fundQuote(amountUsdc: string): Promise<{
        id: string;
        account: Address;
        costs: Record<string, string>;
        expiresAt: number;
    }>;
    fund(quoteId: string, o?: {
        since?: number;
    }): Promise<unknown>;
    order(r: Record<string, unknown>): Promise<unknown>;
    cancel(coin: string, oid: number): Promise<unknown>;
    cancelAll(): Promise<unknown>;
    closePosition(coin: string, size?: number): Promise<unknown>;
    returnFunds(o: {
        amount: string;
        timing?: 'now' | 'private';
        index?: number;
    }): Promise<unknown>;
    endSession(o?: {
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    tick(): Promise<void>;
    recover?(o?: {
        gapLimit?: number;
    }): Promise<{
        added: {
            index: number;
            address: Address;
            state: string;
        }[];
        reopened: {
            index: number;
            address: Address;
        }[];
        returning?: {
            index: number;
            address: Address;
        }[];
    }>;
    /** Hyperliquid spot on the same one-time account (wallet-core perps.ts) */
    spotMarkets?(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    spotState?(): Promise<unknown>;
    spotOrder?(r: Record<string, unknown>): Promise<unknown>;
}
export interface HyperEvmLike {
    quote(amountUsdc: string, recipient: Address, o?: {
        asset?: 'USDC' | 'HYPE';
    }): Promise<{
        id: string;
        costs: Record<string, string>;
        feeVisible?: boolean;
        asset?: string;
    }>;
    /** payout assets it can quote now */
    assets?(): string[];
    send(quoteId: string, o?: {
        allowVisibleFee?: boolean;
        since?: number;
    }): Promise<unknown>;
    jobs(): Promise<unknown[]>;
}
export interface Backend {
    wallet: WalletLike;
    core: CoreLike;
    client: PublicClient;
    deployment: {
        WHYPE: Address;
        USDC: Address;
        vaultSwapAdapter?: Address;
        ticketSwapAdapter?: Address;
        [k: string]: unknown;
    };
    /** the encrypted device store (orders) */
    store: {
        get(k: string): Promise<string | null>;
        set(k: string, v: string): Promise<void>;
        delete(k: string): Promise<void>;
    };
    /** resolves once everything written to the store survives a crash (absent: `set` itself is durable) */
    flush?: () => void | Promise<void>;
    /** take the store for this client alone; rejects when another client of the account uses it */
    lock?: () => Promise<void>;
    /** throws when the store was taken away from this client (another tab) */
    checkLock?: () => void;
    /** let the next client have the store: called when nothing of this one is under way any more */
    unlock?: () => void;
    /** false: other tabs cannot be kept out of the store (no Web Locks), so payouts and settlements refuse */
    exclusive?: boolean;
    /** what received payments are read with (absent: payments and invoices are not available) */
    incoming?: () => Pick<IncomingDeps, 'keys' | 'vault' | 'tokens' | 'client' | 'indexer'>;
    /** the view-only keys for `watchPayments` */
    incomingKeys?: () => IncomingKeys;
    privateAddress: string;
    /** `sotto:<address>`, with `?pk=<ML-KEM key>` when `withKey` */
    paymentLink?: (withKey: boolean) => string;
    /** the read-only keys of an auditor (viewing key, self-note key, ML-KEM key seed) */
    auditorKeys?: () => AuditorKeys;
    publicAddress?: Address;
    /**
     * the device store survives a restart (a file / IndexedDB store). false = memory only: fresh-address indexes,
     * orders and perps money jobs would be lost at exit, so those features refuse or warn
     */
    persistent?: boolean;
    /** public -> private deposit from the connected key (absent for read-only signers) */
    deposit?: (token: Address, amount: bigint) => Promise<Hex>;
    perps?: () => PerpsLike;
    hyperevm?: () => HyperEvmLike;
    /** release timers / sockets */
    close?: () => void;
}
/** what an auditor needs to read every note of the wallet (no spending key: they cannot move funds) */
export interface AuditorKeys {
    /** x25519 viewing key: old notes and the x25519 half of hybrid notes */
    viewingKey: Hex;
    /** symmetric self-note key: the notes the wallet made for itself */
    selfNoteKey: Hex;
    /** 64-byte ML-KEM-768 KeyGen seed: the post-quantum half of the notes others sent to the wallet */
    pqKeySeed: Hex;
}
export interface RetryOptions {
    /** total attempts for an action that failed BEFORE it was submitted (default 2) */
    attempts?: number;
    /** pause between attempts (default 1,500 ms) */
    delayMs?: number;
}
export interface SottoOptions {
    retry?: RetryOptions;
    /** default slippage of swaps / buys / sells in bps (default 300 = 3 %) */
    slippageBps?: number;
    /** order engine tuning (jitter, sizes...) */
    orders?: Partial<Pick<OrderEngineOptions, 'jitterMs' | 'scheduleJitter' | 'sizeJitter' | 'maxFailures' | 'priceIntervalMs'>>;
    /**
     * your app's own fee on swaps, buys and sells, ON TOP of Sotto's fees: `{ address: 'sotto1…', feeBps: 20 }` = 0.2 %, at
     * most 100 bps. It is added up locally and paid to you as private payments (see `sotto.builder`). It is collected by
     * your app's code, not enforced by a contract, and you must show it to your users (`quote().builderFee`)
     */
    builder?: BuilderOptions;
    now?: () => number;
    /** @internal tests: pauses before each look at the chain after a lost answer */
    outcomeWaitMs?: readonly number[];
}
declare const INSPECT: unique symbol;
export declare class Sotto {
    #private;
    /** connect with a seed, a private key or a signer (see ConnectOptions) */
    static connect: (o: import('./connect.js').ConnectOptions) => Promise<Sotto>;
    /**
     * your private (shielded) address: `sotto1` + note key + x25519 key + SHA3-256 of your ML-KEM-768 key, 198
     * characters. Give it to people who pay you privately; `paymentLink({ withKey: true })` also carries the key.
     */
    readonly address: string;
    /** the public EVM address of the key you connected with (deposits come from it); undefined for some signers */
    readonly publicAddress?: Address;
    readonly perps: PerpsApi;
    /** Hyperliquid spot (buy / sell tokens) on the perps session's one-time account */
    readonly spot: SpotApi;
    readonly hyperevm: HyperEvmApi;
    readonly launches: LaunchApi;
    readonly prepare: PrepareApi;
    readonly quick: QuickApi;
    readonly tickets: TicketApi;
    /** private payments others sent to this address: `payments.start()`, `on('payment')`, `payments.list()` */
    readonly payments: PaymentsApi;
    /** ask for an exact amount and learn when it was paid: `invoices.create()`, `on('invoice')` */
    readonly invoices: InvoicesApi;
    /** many private payments that survive crashes and are never sent twice */
    readonly payouts: PayoutsApi;
    /** the app's own fee (`Sotto.connect({ builder })`): what is owed and its settlement */
    readonly builder: BuilderApi;
    private readonly decimalsCache;
    private ordersEngine?;
    private bg?;
    private started?;
    private offMark;
    /** @internal use `Sotto.connect()`; tests build one over a fake backend */
    constructor(backend: Backend, opts?: SottoOptions);
    /** what console.log / util.inspect / JSON show: public addresses only, never keys, seeds or options */
    [INSPECT](): string;
    toJSON(): {
        publicAddress?: `0x${string}` | undefined;
        address: string;
    };
    /** subscribe; returns the unsubscribe function */
    on<K extends keyof SottoEvents>(event: K, fn: Listener<SottoEvents[K]>): () => void;
    /** @internal */
    emit<K extends keyof SottoEvents>(event: K, e: SottoEvents[K]): void;
    /** a token reference → its address ('HYPE' and 'WHYPE' are the vault's WHYPE) */
    token(t: TokenRef): Address;
    /** decimals of a token (cached; WHYPE 18, USDC 6 without a read) */
    decimals(t: TokenRef): Promise<number>;
    /** an Amount → base units of `token` ('0.1' → 100000000000000000n for WHYPE) */
    units(t: TokenRef, amount: Amount): Promise<bigint>;
    /**
     * Load the prover and sync the private state (restores the device cache first, then syncs the delta). Every action
     * calls it on first use; call it yourself to pay the start-up cost up front.
     */
    ready(): Promise<void>;
    /**
     * Keep the fast paths warm in the background: relayer keep-alive, the ticket stock for quick buys / sells, perps
     * jobs (fundings, returns), and the settlement of the builder fee. Bots call this once; `close()` stops it.
     */
    startBackground(o?: {
        warmMs?: number;
        ticketsMs?: number;
        perpsMs?: number;
        builderMs?: number;
    }): void;
    /**
     * Stop background work, the order engine, watching, payouts and prepared transactions. At once: nothing new starts and
     * nothing more is submitted (a payment that is still being proved is called off). The promise resolves when what was
     * already handed to the relayer has its result on record; only then can another client use the store, so
     * `await sotto.close()` before you connect again. It takes at most `waitMs` (default 30 seconds), also when a relayer
     * never answers: what is still open then is on record as handed over, and the next client looks it up before it sends
     * anything (payouts, pay(link), the builder fee). A 'payment' or 'invoice' event whose handler is running right now comes
     * again in the next client. A closed client stays closed.
     */
    close(o?: {
        waitMs?: number;
    }): Promise<void>;
    /**
     * The way out when every action fails with "the record of open transactions on this device is damaged". Starts a new record.
     * The old one knew which earlier payments may still go through, so FIRST check which of your last payments arrived, and how
     * they left the balance: one that is still open can go through next to a new one. True: there is a new record. False: the
     * record was fine, and nothing was changed.
     */
    resetOpenRecord(o: {
        earlierPaymentsChecked: true;
    }): Promise<boolean>;
    /** @internal run one action: typed errors; retried only when it never reached the relayer. `since`: when the user called */
    act<R>(fn: (o: ActO) => Promise<R>, since?: number): Promise<R>;
    /** no builder-fee settlement goes out while a user's action runs */
    private busy;
    private actNow;
    private result;
    /** private balances (only this wallet can see them) */
    balances(): Promise<Balance[]>;
    balance(t: TokenRef): Promise<bigint>;
    /** best route for a private swap of `amount` of `from` (after the 0.3 % swap fee); `builderFee` = the app's own fee on top */
    quote(from: TokenRef, to: TokenRef, amount: Amount): Promise<Quote>;
    /** relayer fee of one action, in `token` base units */
    fee(t: TokenRef, kind: 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap'): Promise<bigint>;
    /**
     * Move tokens from your public address into your private balance. PUBLIC on chain: the depositing address, token
     * and amount are visible. Native HYPE is wrapped to WHYPE first.
     */
    deposit(t: TokenRef, amount: Amount): Promise<{
        hash: Hex;
    }>;
    /** alias of deposit() */
    makePrivate(t: TokenRef, amount: Amount): Promise<{
        hash: Hex;
    }>;
    /**
     * Send privately: amount, token and both parties stay hidden. `to` is a `sotto1…` address (the recipient's ML-KEM
     * key comes from the key directory, checked against the address), a `sotto:` payment link (its key is used
     * directly, also checked) or an @name from the on-chain name registry (NAME_UNAVAILABLE when nobody registered it or
     * it has no post-quantum key yet; never a weaker fallback). The note to the recipient is hybrid X25519 + ML-KEM-768.
     *
     * One call pays at most once, whatever the relayer does. After RELAYER_REFUSED or OUTCOME_UNKNOWN the relayer may still
     * have the payment and send it later. The same send() again (recipient, token, exact amount) excludes it, or fails once with
     * ALREADY_PAID when it landed. That also holds after a crash, but only with the same persistent store. Any other send() is a
     * new payment. `payouts` and `pay(link)` know a payment by its id or link instead of its amount.
     */
    send(to: string, t: TokenRef, amount: Amount): Promise<ActionResult>;
    /**
     * Pay a payment request (`inv.link` of an invoice): exactly its token and amount, privately. It is paid ONCE: calling
     * it again for the same link (a second click, a retry, after a restart with a persistent store) does not pay again but
     * fails with ALREADY_PAID and the hash of the payment. OUTCOME_UNKNOWN: it may still land. Call pay() again at any time: it
     * looks first (ALREADY_PAID when it landed) and then goes on with the same payment, so that at most one transaction of it
     * can land. After ANY error try again with pay(), never with send(): a relayer that refused the payment still has it.
     * `again: true` pays once more, but only a link that was known as paid before the call; until then it changes nothing.
     * Without a persistent
     * store (or in a browser without Web Locks, with the link open in two tabs) that is not remembered. Show the user `parsePaymentRequest(link)` before you call this.
     */
    pay(link: string, o?: {
        again?: boolean;
    }): Promise<ActionResult & {
        request: PaymentRequest;
    }>;
    /**
     * `sotto:<address>`, or with `withKey` `sotto:<address>?pk=<your ML-KEM-768 public key, base64url>` (about 1,790
     * characters): a sender with the key-carrying link needs no key directory. The link holds public keys only.
     */
    paymentLink(o?: {
        withKey?: boolean;
    }): string;
    /**
     * Whether the indexer's key directory serves your ML-KEM key, so senders can pay your address: 'published',
     * 'unknown' (not checked yet) or 'not published: <reason>'. The wallet publishes the key when it starts (ready()),
     * through the configured transport (`fetch`); it is an HTTP request, never a transaction.
     */
    pqKeyStatus(): string;
    /** publish your ML-KEM key now if the directory does not serve it yet (ready() does it once by itself) */
    ensurePqKeyPublished(): Promise<boolean>;
    /**
     * SENSITIVE. The read-only keys an auditor needs to see every note of this wallet (history and balances, never to
     * spend): the viewing key, the self-note key and the ML-KEM key seed. Whoever holds them can read your whole
     * private history, now and later. Hand them over only to someone you would show your statements to.
     */
    exportAuditorKeys(): AuditorKeys;
    /**
     * SENSITIVE. View-only keys for a server that must see incoming payments and cannot spend: `watchPayments({ keys })`.
     * They hold the address, the x25519 viewing key and the ML-KEM key seed; no spending key and no self-note key. Whoever
     * has them sees every payment OTHERS send to this address (amount, token, time), past and future. Your own notes (change,
     * deposits, swap results) made since 2026-12-03 are encrypted with another key and stay hidden; OLDER own notes were
     * encrypted to the viewing key and can be read with it, so for an account used before that day these keys also reveal
     * its balances and trades of that time. Recommended: a fresh account for a shop server (another `accountIndex`, or a new
     * seed). Also: the device store of a wallet is encrypted with a key made from the viewing key, so never put the wallet's
     * own store file where these keys are. `watchPayments` does not report payments in the note format from before 2026-12-03.
     * `JSON.stringify(keys)` is the form to store; console.log hides them.
     */
    exportIncomingKeys(): IncomingKeys;
    /**
     * Swap inside the private balance (in -> out, the result lands back in it). The trade itself is public on the venue
     * ("the Sotto adapter swapped X for Y"); who traded is not. WHYPE buys of a standard size use a pre-proved ticket.
     * While an earlier swap of the same pair may still go through, one within 3 % of its amount counts as the same swap (also
     * buy() and sell()): it excludes the earlier one, or fails once with ALREADY_PAID when that one landed.
     */
    swap(p: {
        from: TokenRef;
        to: TokenRef;
        amount: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /**
     * Quick private buy of `token` with `amountHype` WHYPE from the private balance. Fastest when a ticket of that size
     * is ready (`tickets`) or the token is watched with `quick.watch()` (a swap proved ahead); otherwise it proves at the
     * call. `result.path` says which ran, `result.timing` how long it took.
     */
    buy(t: TokenRef, amountHype: Amount, x?: {
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /**
     * Quick private sell back to WHYPE: `{ share: 0.5 }` sells half the position (ticket / prepared path), `{ amount }`
     * sells an exact amount (plain private swap).
     */
    sell(t: TokenRef, how?: {
        share?: number;
        amount?: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<ActionResult>;
    /** the most a sale of this share can spend (the bound of the builder fee when USDC itself is sold) */
    private shareOf;
    /**
     * Withdraw to a public address. PUBLIC on chain: token, amount and recipient. By default it goes to a FRESH
     * one-time address of your seed and the relayer drops a little HYPE there for gas (`gasDrop`), so the recipient is
     * not one of your known addresses. Amounts are rounded under the privacy policy (see `exitPreview`).
     * While an earlier withdrawal to the same recipient (or to any fresh address) may still go through, one within 3 % of its
     * amount counts as the same: it excludes the earlier one, or fails once with ALREADY_PAID when that one landed.
     */
    withdraw(p: {
        token: TokenRef;
        amount: Amount;
        to?: Address;
        fresh?: boolean;
        gasDrop?: boolean;
    }): Promise<WithdrawResult>;
    /** what a withdrawal / swap of `amount` really sends (privacy rounding) and its privacy warnings */
    exitPreview(t: TokenRef, amount: Amount, kind?: 'withdraw' | 'swap'): Promise<{
        amount: bigint;
        requested: bigint;
        rounded: boolean;
        leftover: bigint;
        warnings: {
            code: string;
            message: string;
        }[];
    }>;
    /**
     * The account behind fresh address `index` (from `withdraw().freshIndex`). Its private key stays in this process;
     * use it to move what the fresh address received.
     */
    freshAccount(index: number): {
        address: Address;
    };
    /** every fresh one-time address this store handed out (index + address): keep them with your records */
    freshAccounts(): Promise<{
        index: number;
        address: Address;
    }[]>;
    /**
     * Run ONCE when restoring a seed without its store, or when adding an install (device, bot) to an existing seed:
     * finds the fresh addresses already used (the start of every lane, `laneProbe` default 32) and records them so new
     * withdrawals never reuse them. It reads them ALL from one place (about 8,200 addresses, ~4 reads each): pass
     * `client` (your own RPC or a proxy) to choose who sees that list. Missing addresses: rerun with a larger
     * `laneProbe`. Normal withdrawals never read the chain for fresh addresses. Addresses from before
     * 2026-12-02 used random indexes and are only in the old store.
     */
    scanFreshAccounts(o?: {
        gapLimit?: number;
        laneProbe?: number;
        lanes?: number[];
        client?: PublicClient;
    }): Promise<{
        index: number;
        address: Address;
    }[]>;
    /**
     * The client-side order engine (limit, TP / SL / trailing, DCA, TWAP, snipe, withdraw in waves). Levels and
     * schedules stay in this process's encrypted store; each part is submitted as an ordinary private action after a
     * random delay. Call `orders.start()` to run it (orders only execute while this process runs). Every open tab may run it:
     * one of them at a time, so each part goes out once. A browser page without Web Locks (not served over https) is refused.
     */
    get orders(): OrderEngine;
    /** create an order with amounts given as Amount (strings in whole tokens or bigints) */
    order(spec: OrderInput): Promise<Awaited<ReturnType<OrderEngine['create']>>>;
}
/** an order spec with friendly amounts (see OrderSpec for every field) */
export type OrderInput = DistributiveOmit<OrderSpec, 'token' | 'payToken' | 'amount' | 'total'> & {
    token: TokenRef;
    payToken?: TokenRef;
    amount?: Amount;
    total?: Amount;
};
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
/** swaps / sends / withdrawals proved ahead: submit at the click (sub-second) */
export declare class PrepareApi {
    private readonly s;
    constructor(s: Sotto);
    private handle;
    send(to: string, t: TokenRef, amount: Amount): Promise<PreparedHandle>;
    withdraw(p: {
        token: TokenRef;
        amount: Amount;
        to: Address;
        gasDrop?: boolean;
    }): Promise<PreparedHandle>;
    swap(p: {
        from: TokenRef;
        to: TokenRef;
        amount: Amount;
        slippage?: number;
        slippageBps?: number;
    }): Promise<PreparedHandle>;
}
export interface PreparedHandle {
    id: string;
    /** state ('preparing' | 'ready' | 'failed' | 'submitting' | 'submitted' | 'cancelled' | 'expired'), amounts, quote */
    info(): Record<string, unknown> | undefined;
    /** resolves once the proof is ready */
    ready(): Promise<Record<string, unknown>>;
    /** relay it now (re-proved transparently if the tree moved) */
    submit(): Promise<ActionResult & {
        reproved: boolean;
        amountIn: bigint;
    }>;
    /** release its notes */
    cancel(): boolean;
}
/** keep a quick buy / sell of a token proved ahead while you watch it */
export declare class QuickApi {
    private readonly s;
    constructor(s: Sotto);
    /** prove ahead the quick buy of `buy` WHYPE and / or the quick sell of `sellShare` (0-1) of `token` */
    watch(t: TokenRef, sel: {
        buy?: Amount;
        sellShare?: number;
        slippage?: number;
        slippageBps?: number;
    }): Promise<unknown>;
    /** renew the prepared quotes (call every ~20 s while watching; startBackground does not do it) */
    renew(t?: TokenRef): number;
    status(t: TokenRef): {
        token: Address;
        buy: unknown;
        sell: unknown;
    };
    stop(t?: TokenRef): void;
}
/** pre-proved tickets for the fastest meme buys / sells */
export declare class TicketApi {
    private readonly s;
    constructor(s: Sotto);
    /** ready tickets (kind, size, health) */
    stock(): Promise<{
        kind: "buy" | "sell";
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
    }[]>;
    /** one round of upkeep (one proof at most); startBackground() runs it on a timer */
    provision(): Promise<string[]>;
}
/**
 * Hyperliquid perps from FRESH one-time accounts funded privately from the vault. The account and its trades are
 * public on Hyperliquid; the link to your wallet is not. Keys of these accounts are derived from your seed and stay
 * in this process; every Hyperliquid request goes through the Sotto proxy (Hyperliquid never sees your IP).
 * TP / SL are Hyperliquid's own trigger orders on that account (public on Hyperliquid, like the position).
 */
export declare class PerpsApi {
    private readonly s;
    constructor(s: Sotto);
    private svc;
    private run;
    /** liquid markets (perps, HIP-3, spot) with prices, volume, funding, max leverage */
    markets(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    mids(): Promise<Record<string, string>>;
    /** the active account, its positions, balances and running money jobs */
    status(): Promise<unknown>;
    /** cost breakdown of funding `amountUsdc` (standard sizes only: 100 / 500 / 1,000 / 5,000) */
    fundQuote(amountUsdc: string): Promise<{
        id: string;
        account: Address;
        costs: Record<string, string>;
        expiresAt: number;
    }>;
    /** fund the session's fresh account from the private USDC balance (quote + confirm in one call) */
    fund(amountUsdc: string): Promise<unknown>;
    /**
     * Place an order on the fresh account: market or limit, size in USD or coin, leverage, optional TP / SL trigger
     * prices (Hyperliquid native trigger orders).
     */
    open(o: {
        coin: string;
        side: 'buy' | 'sell' | 'long' | 'short';
        size: string;
        sizeIn?: 'usd' | 'coin';
        type?: 'market' | 'limit';
        price?: string;
        leverage?: number;
        marginMode?: 'cross' | 'isolated';
        tp?: string;
        sl?: string;
        slippage?: number;
        reduceOnly?: boolean;
    }): Promise<unknown>;
    /** close a position (all, or `size` coins) at market */
    close(coin: string, size?: number): Promise<unknown>;
    cancel(coin: string, oid: number): Promise<unknown>;
    cancelAll(): Promise<unknown>;
    /** move USDC back from the fresh account into the private balance ('private' timing = random delay, default) */
    return(o: {
        amount: string;
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    /** close everything and return all funds; the next session uses a new fresh account */
    endSession(o?: {
        timing?: 'now' | 'private';
    }): Promise<unknown>;
    /**
     * Find this seed's one-time accounts on Hyperliquid and put them back into the store: after restoring a seed without its
     * store, or when an account is missing. `reopened`: accounts of ended sessions that still hold something; `returning`: those
     * whose USDC is on its way. Then `status()` shows the account and `endSession()` brings its USDC back. The Sotto proxy sees all
     * accounts of the seed together: call it only when the user asks. It does not find a funding that has not reached Hyperliquid:
     * what that needs is only in the store. With many accounts it takes minutes; after an error a new call goes on where it
     * stopped. `gapLimit` (default 5): stop after so many unused accounts in a row
     */
    recover(o?: {
        gapLimit?: number;
    }): Promise<{
        added: {
            index: number;
            address: Address;
            state: string;
        }[];
        reopened: {
            index: number;
            address: Address;
        }[];
        returning?: {
            index: number;
            address: Address;
        }[];
    }>;
    /** advance money jobs (fundings, returns); startBackground() runs it every 15 s */
    tick(): Promise<void>;
}
/**
 * Hyperliquid spot on the perps session's one-time account: fund it with `perps.fund` (the same fresh account and the
 * same USDC), then buy and sell spot tokens; `perps.return` / `perps.endSession` bring the USDC back (sell the tokens
 * first). A buy moves the USDC it needs from the perps balance to the spot balance itself. Public on Hyperliquid like
 * any trade of that account; nothing links the account to your wallet.
 */
export declare class SpotApi {
    private readonly s;
    constructor(s: Sotto);
    private run;
    /** spot markets (coin id like '@107', name like 'HYPE/USDC', price, 24 h volume) */
    markets(o?: {
        minVolume?: number;
        all?: boolean;
    }): Promise<unknown[]>;
    /** the account's spot balances (USDC and tokens, with their USD value), open spot orders and funding state */
    state(): Promise<unknown>;
    /** buy `size` USD of a spot token (market by default; `type: 'limit'` with `price`) */
    buy(o: {
        coin: string;
        size: string;
        type?: 'market' | 'limit';
        price?: string;
        slippage?: number;
    }): Promise<unknown>;
    /** sell `size` tokens (or `sizeIn: 'usd'` worth); never more than the free balance */
    sell(o: {
        coin: string;
        size: string;
        sizeIn?: 'usd' | 'coin';
        type?: 'market' | 'limit';
        price?: string;
        slippage?: number;
    }): Promise<unknown>;
    private order;
}
/** private sends to HyperEVM (USDC, or native HYPE for the USDC), out of the vault through a one-time forwarder */
export declare class HyperEvmApi {
    private readonly s;
    constructor(s: Sotto);
    private svc;
    /** payout assets available now ('USDC', and 'HYPE' when the Hyperliquid service is set) */
    assets(): string[];
    /** costs of sending `amount` USDC; `asset: 'HYPE'` = the recipient gets native HYPE (Relay converts at its live price) */
    quote(p: {
        to: Address;
        amount: string;
        asset?: 'USDC' | 'HYPE';
    }): Promise<{
        id: string;
        costs: Record<string, string>;
        feeVisible?: boolean;
        asset?: string;
    }>;
    /**
     * send `amount` USDC to `to` on HyperEVM (arrives publicly there; the link to your wallet stays hidden); with
     * `asset: 'HYPE'` the recipient gets native HYPE for it (at least 95% of its worth at Hyperliquid's price). The relayer
     * fee comes from private HYPE; without free private HYPE the send is refused (INSUFFICIENT_BALANCE) unless
     * `allowVisibleFee: true` (the fee is then paid in USDC, which makes the token visible in that transaction)
     */
    send(p: {
        to: Address;
        amount: string;
        asset?: 'USDC' | 'HYPE';
        allowVisibleFee?: boolean;
    }): Promise<unknown>;
    jobs(): Promise<unknown[]>;
}
/** new launches on the supported Elysium launchpads (pure chain reads) */
export declare class LaunchApi {
    private readonly s;
    constructor(s: Sotto);
    /** launches in a block range, oldest first */
    find(o: {
        fromBlock: bigint;
        toBlock?: bigint;
        includePending?: boolean;
    }): Promise<Launch[]>;
    /** whether a launch can be bought privately now (route with liquidity, adapters allowed) */
    tradable(l: Launch, o?: {
        amountIn?: bigint;
    }): Promise<import("./internal/sdk/index.js").LaunchTradability>;
    /**
     * Poll new blocks for launches; `onLaunch` gets each once. Returns stop(). Elysium makes ~10 blocks a second, so the
     * default poll of 1 s covers ~10 blocks per read.
     */
    watch(onLaunch: (l: Launch) => void, o?: {
        pollMs?: number;
        fromBlock?: bigint;
        onError?: (e: unknown) => void;
    }): () => void;
}
