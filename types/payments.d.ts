/**
 * Incoming private payments.
 *
 * Everybody downloads the same list of the vault's leaves from the indexer; the ones addressed to this wallet are
 * found locally. What counts as a payment: a note somebody encrypted to the wallet's PUBLIC address (hybrid X25519 +
 * ML-KEM-768) whose amount, token and owner match its on-chain commitment. The notes a wallet makes for itself
 * (change, merges, deposits, swap results) are encrypted with another key and are never payments. A payment you send
 * to your own address is one.
 *
 * What is checked before a payment is reported or an invoice is marked paid:
 *  - the note opens to this commitment, for this wallet's own note key (so the wallet can spend it);
 *  - the commitment is in the vault: the Merkle root of ALL leaves up to it is one the vault contract knows. That is
 *    asked of your own RPC (`rpcUrl`), and the question is the same for every client: it does not say which leaf is
 *    yours. A made-up row from the indexer can therefore not become a payment.
 * What still depends on the indexer: that it answers at all; that it does not hide a payment by serving damaged
 * ciphertext (it cannot invent one; `rescan()` reads everything again, e.g. from another indexer); and `hash` /
 * `blockNumber`, which are its word and not covered by the root. Whoever controls your RPC AND the indexer could
 * still show you payments that do not exist: run your own node for large amounts.
 *
 * Finality. By default a payment is reported as soon as it is in a block (`finality: 'latest'`), some
 * minutes before that block is final on Elysium (2 to 10 when measured). A chain reorganisation can drop such a block. The watcher notices that (its last root is
 * not one of the vault's any more), reads again from the last final position, takes the payment out of `list()` and emits
 * 'payment-reversed'; an invoice it had paid is open again ('invoice' with `reversed: true`). Usually the payment comes
 * back in a later block and is reported again with the same id. With `finality: 'finalized'` payments are reported only
 * when their block is final, so none of this happens: the choice for goods that cannot be taken back.
 * Several RPC nodes behind one URL do not agree about the newest block. Each look therefore reads ONE block and asks
 * everything about that block (its number), and a node that is behind what was already checked decides nothing. A payment
 * in a final block is never taken back by itself; only `rescan()` can do that.
 *
 * Not reported: payments in the note format from before 2026-12-03 (encrypted with X25519 only).
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import { type IndexedCommitment, type StreamUpdate, type TokenInfo } from './internal/sdk/index.js';
import { type DurableStore } from './persist.js';
import type { OpenedIncomingKeys } from './incomingKeys.js';
import type { Emitter } from './events.js';
import type { Session } from './session.js';
import type { SottoEvents } from './types.js';
export interface IncomingPayment {
    /** stable id of this payment (derived from its commitment with your viewing key): use it to process each one once */
    id: string;
    /** the token's address: compare THIS, not the symbol (anyone can name a token "USDC") */
    token: Address;
    /** '?' when nobody could tell it */
    symbol: string;
    /** USDC and HYPE: always known; other tokens: as the indexer lists them, absent when it does not */
    decimals?: number;
    /** base units: always right */
    amount: bigint;
    /** whole tokens, as a decimal string; absent when the decimals are not known */
    formatted?: string;
    /** the transaction and its block, as the indexer reports them */
    hash?: Hex;
    blockNumber?: number;
    /** leaf number in the vault (grows with time) */
    index: number;
    /** unix ms when this client first saw it */
    seenAt: number;
}
/** the part of the SDK's IndexerClient the watcher uses */
export interface IncomingIndexer {
    commitmentsPage(pool: string, from: number): Promise<{
        rows: IndexedCommitment[];
        complete: boolean;
    }>;
    tokens(): Promise<TokenInfo[]>;
    stream?(onUpdate: (u: StreamUpdate, event: 'hello' | 'update' | 'head') => void, o?: {
        onError?: (e: unknown) => void;
        retryMs?: number;
    }): {
        close(): void;
    };
}
/** what the watcher needs from the client (the full wallet or a view-only one) */
export interface IncomingDeps extends DurableStore {
    keys: OpenedIncomingKeys;
    /** `sotto:<address>?pk=…` */
    link: string;
    vault: Address;
    tokens: {
        WHYPE: Address;
        USDC: Address;
    };
    client: PublicClient;
    indexer: IncomingIndexer;
    /** one process per store: rejects when another one uses it */
    lock: () => Promise<void>;
    session: Session;
    now: () => number;
    /** pauses before a node is asked again about a block it does not have yet */
    blockRetryMs?: readonly number[];
}
/** 'latest': as soon as it is in a block; 'finalized': when its block can no longer be reorganised (some minutes later) */
export type Finality = 'latest' | 'finalized';
export interface PaymentsStartOptions {
    /** how often to look for new leaves (default 4,000 ms; new ones are also pushed by the indexer) */
    pollMs?: number;
    /** false: no push connection to the indexer, polling only */
    live?: boolean;
    /**
     * only for a store that never watched before: 'start' (default) reports every payment the address ever got, 'now'
     * only the ones from now on
     */
    from?: 'start' | 'now';
    /**
     * when a payment counts (default 'latest'). 'finalized' waits until its block is final: some minutes later (2 to
     * 10 when measured on Elysium), and then it is never reversed. An invoice paid in time is still `paid` then. When
     * `payments` and `invoices` run with different values, 'finalized' is used for both
     */
    finality?: Finality;
}
/** the block one look at the chain is about (`time`: unix ms) */
interface Block {
    number: bigint;
    hash: Hex | null;
    time: number;
}
export declare class PaymentsApi {
    #private;
    /** @internal the invoice book: told after every pass (`complete`: every leaf the chain has was read) and at sync() */
    book?: {
        pass(p: PassInfo): Promise<void>;
        deliver(): Promise<void>;
    };
    /** @internal */
    constructor(d: () => IncomingDeps, events: Emitter<SottoEvents>);
    /**
     * Watch for payments until `stop()` (or the client's `close()`). Each one goes to the `on('payment')` handlers at
     * least once, also across restarts when the client has a persistent store: an event counts as delivered when every
     * handler returned (or its promise resolved), else it comes again. So process each `payment.id` once on your side.
     * Resolves after the first look; problems with the services are reported as 'error' events and retried.
     */
    start(o?: PaymentsStartOptions): Promise<void>;
    stop(): void;
    /**
     * every payment found so far, oldest first, without the reversed ones (no request is made: see `start` and `sync`).
     * `since`: unix ms or Date
     */
    list(o?: {
        since?: number | Date;
    }): Promise<IncomingPayment[]>;
    /**
     * Look once, now, and hand new payments to the handlers (for scripts and cron jobs). Rejects when the indexer or the
     * RPC could not be used. `finality`: see `start` (what was started with 'finalized' stays so)
     */
    sync(o?: {
        finality?: Finality;
    }): Promise<{
        leaves: number;
    }>;
    /**
     * Read every leaf of the vault again. Payments already known keep their id and are not reported twice. For when an
     * indexer may have served damaged data. A known payment that is not in the vault (any more) is taken back, also a final
     * one: only this call does that, so check first that `rpcUrl` is the right chain.
     */
    rescan(o?: {
        finality?: Finality;
    }): Promise<{
        leaves: number;
    }>;
    private deliverAll;
    toJSON(): {
        running: boolean;
        payments: number;
    };
    /** @internal */
    startFor(user: string, o?: PaymentsStartOptions): Promise<void>;
    /** @internal */
    stopFor(user: string): void;
    /** @internal stop everything */
    close(): void;
    /** @internal */
    load(): Promise<void>;
    /** @internal payments from position `from` of the log on (the invoice book reads them in order, each exactly once) */
    logFrom(from: number): LogEntry[];
    /** @internal */
    get logSize(): number;
    /** @internal the amount of a payment that a reorganisation removed and that did not come back; undefined for all others */
    reversed(id: string): bigint | undefined;
    /** @internal a payment that is on chain; `gone`: also a reversed one */
    byId(id: string, o?: {
        gone?: boolean;
    }): Promise<IncomingPayment | undefined>;
    /** @internal the next leaf number on chain, read from the client's own RPC */
    leavesOnChain(b?: Block): Promise<number>;
    /** @internal one look at the chain; concurrent callers run one after the other */
    pass(o?: {
        finality?: Finality;
        fresh?: boolean;
    }): Promise<void>;
    private chunk;
    private read;
    private take;
    private saveHead;
    private push;
    /** leaves from `from` on: what the stream pushed when it reaches far enough, else the indexer's pages */
    private rows;
    private newest;
    /** a read at block `b`; another node behind the same URL may get that block a moment later */
    private ask;
    /** older than the block our leaves were checked against (time first: a reorganised chain may be lower for a moment) */
    private behind;
    /**
     * read and check the new leaves, as of block `b`; true when that was everything the chain has. `fresh`: everything from
     * leaf 0, because the user `asked` or because nothing else fits ('self')
     */
    private scan;
    private base;
    /**
     * Append the leaves up to `to`; kept (and true) only when the vault knows the root at block `b`. `replace`: they take the
     * place of what was read before from this position on ('self': never of final payments)
     */
    private extend;
    /** the tree was checked at this block; stored with the next write of the head */
    private saw;
    /** move the final position on: a root that the vault has in a final block stays */
    private advance;
    /** is this one of the vault's roots, at block `b` or (without it) at the newest final one? */
    private known;
    private idOf;
    private open;
    /**
     * Keep what was read and checked. `replaced`: everything from leaf `from` on was read again. Whether a payment is still
     * there is decided by its commitment in the checked leaves, never by whether the indexer's ciphertext opens.
     */
    private commit;
    /** offer what was not delivered yet to the 'payment' handlers, oldest first; one round at a time */
    private deliver;
    /** what a reorganisation took back; before anything new, because the same payment may have come back */
    private deliverReversed;
    private told;
    /** its reversal has to be told first */
    private waits;
    private deliverNow;
    private view;
    /** @internal symbol and decimals; other tokens from the indexer's full list (asking an RPC would tell it what you hold) */
    tokenMeta(token: Address): Promise<{
        symbol: string;
        decimals?: number;
    }>;
}
/** @internal what the invoice book learns from a look at the chain. `complete`: every leaf up to `startedAt` was read */
export interface PassInfo {
    startedAt: number;
    complete: boolean;
}
/** @internal */
export interface LogEntry {
    seq: number;
    id: string;
    token: Address;
    amount: bigint;
    block?: number;
    index: number;
    at: number;
    gone?: true;
}
export {};
