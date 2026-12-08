/**
 * Payouts: a list of private payments (salaries, rewards, refunds) that survives crashes and restarts and never pays an
 * item twice.
 *
 * Every item is stored as "sending" before anything happens and with the fingerprints of its transaction before that is
 * submitted (see outbox.ts). After a crash the chain says what became of it. When even the chain cannot say it yet (the
 * transaction was handed over, but none of its notes is spent) the item stops as `unknown` and is looked up again at
 * every `start()`. If the relayer had plainly refused it, `start()` also tries it again; after a lost answer only
 * `resolve()` does. Either way the new transaction spends a note of every earlier one, so the chain accepts at most one.
 *
 * Two things only you can prevent: do not run the same payouts from two stores, and do not bring back an OLD copy of the
 * store file (it has forgotten what was sent since).
 */
import { type Address, type Hex } from 'viem';
import { type SottoErrorCode } from './errors.js';
import { type Listener } from './events.js';
import { Cell } from './persist.js';
import { type OutboxRecord } from './outbox.js';
import { type Host } from './host.js';
import type { Amount, TokenRef } from './types.js';
export interface PayoutItem {
    /** your own id of this payment, unique in the run ('alice', 'refund-1042') */
    id: string;
    /** a `sotto1…` address, a `sotto:` payment link or an @name */
    to: string;
    token: TokenRef;
    amount: Amount;
}
/**
 *  - `pending`: not sent yet
 *  - `sending`: being proved or on its way
 *  - `sent`: on chain, confirmed by your own RPC
 *  - `failed`: certainly not sent (no relayer has it); the next `start()` tries it again
 *  - `unknown`: a relayer has it, so it may still land, also when that relayer refused it (`error` says so). Do not pay it
 *    in another way. Looked up again at every `start()`, which also goes on with a refused one; see `resolve()`
 */
export type PayoutItemState = 'pending' | 'sending' | 'sent' | 'failed' | 'unknown';
export interface PayoutItemStatus {
    id: string;
    to: string;
    token: Address;
    /** whole tokens */
    amount: string;
    state: PayoutItemState;
    hash?: Hex;
    blockNumber?: number;
    /** unix ms */
    sentAt?: number;
    /** with `spreadMs`: not before this time (unix ms) */
    scheduledAt?: number;
    /** the last problem; never contains keys */
    error?: {
        code: SottoErrorCode;
        message: string;
    };
    /** true when YOU marked it as sent with resolve() */
    resolvedByHand?: boolean;
}
export interface PayoutStatus {
    id: string;
    /** 'paused': stopped with items left (`reason`); call `start()` to go on */
    state: 'ready' | 'running' | 'paused' | 'done';
    reason?: string;
    createdAt: number;
    counts: {
        total: number;
    } & Record<PayoutItemState, number>;
    items: PayoutItemStatus[];
}
export interface PayoutInput {
    /** your id of the run ('payroll-2026-12'): creating it again with the same items gives the same run back */
    id: string;
    /** 1 - 1,000 payments */
    items: PayoutItem[];
    /** spread the payments randomly over this time (at most 30 days), so that they are not one burst on chain */
    spreadMs?: number;
}
interface StoredItem {
    id: string;
    to: string;
    token: Address;
    decimals: number;
    amount: bigint;
}
interface Definition {
    v: 1;
    id: string;
    createdAt: number;
    spreadMs: number;
    items: StoredItem[];
}
interface ItemState {
    s: PayoutItemState;
    box: OutboxRecord;
    at?: number;
    hash?: Hex;
    block?: number;
    sentAt?: number;
    err?: {
        code: SottoErrorCode;
        message: string;
    };
    hand?: true;
}
interface State {
    v: 1;
    started: boolean;
    items: ItemState[];
}
export declare class PayoutsApi {
    #private;
    /** @internal */
    constructor(h: Host, waitMs?: readonly number[]);
    /**
     * Store a run (nothing is sent before `run.start()`). Every recipient and amount is checked first. The same `id` with
     * the same items returns the existing run with its progress, so a script can simply be started again; the same `id`
     * with different items is refused.
     */
    create(p: PayoutInput): Promise<PayoutRun>;
    private make;
    /** a stored run (after a restart), or undefined */
    get(id: string): Promise<PayoutRun | undefined>;
    /** every stored run, oldest first */
    list(): Promise<PayoutRun[]>;
    /** @internal */
    close(): void;
    toJSON(): {
        runs: number;
    };
    private index;
    /** one object per run, so that two callers can never drive the same run side by side */
    private open;
}
export declare class PayoutRun {
    #private;
    readonly id: string;
    /** @internal use `sotto.payouts.create()` / `get()` */
    constructor(h: Host, def: Definition, state: State, cell: Cell<State>, waitMs?: readonly number[]);
    /** every change of an item; returns the unsubscribe function. For your records rely on `status()`, not on events */
    on(event: 'item', fn: Listener<{
        run: string;
        item: PayoutItemStatus;
    }>): () => void;
    /** a snapshot (plain data, JSON.stringify works on it) */
    status(): PayoutStatus;
    /**
     * Send what is left, one after the other. Resolves with the status when nothing more can be done now: every item is
     * sent, some need you (`failed`, `unknown`), or the run was stopped. Calling it while it runs returns the same
     * promise. Rejects when the wallet cannot start or the store cannot be written; `start()` again is always safe.
     */
    start(): Promise<PayoutStatus>;
    /** stop after the payment that is on its way; resolves when the run stands still */
    stop(): Promise<PayoutStatus>;
    /**
     * Decide about an item whose outcome is `unknown`.
     *  - 'sent': you know that it arrived (the recipient confirmed it): never sent again. Also possible for a `failed` one
     *    you paid in another way.
     *  - 'retry': it is looked up on chain once more and, if it did not land, sent again by `start()`. The new transaction
     *    spends a note of the old one, so that the chain accepts at most ONE of the two; while such a note is not free the
     *    item stays `unknown`. `force: true` skips that rule: the recipient may then be paid twice.
     */
    resolve(itemId: string, as: 'sent' | 'retry', o?: {
        force?: boolean;
    }): Promise<PayoutItemStatus>;
    private decide;
    toJSON(): {
        id: string;
        /** 'paused': stopped with items left (`reason`); call `start()` to go on */
        state: "ready" | "running" | "paused" | "done";
        reason?: string;
        createdAt: number;
        counts: {
            total: number;
        } & Record<PayoutItemState, number>;
    };
    private view;
    private save;
    /** change an item, durably; undone in memory when it could not be stored */
    private change;
    private drive;
    /** the next item to send: the earliest pending one */
    private next;
    private pause;
    /** what became of the payments whose result is missing */
    private lookUp;
    /** send one item; true when it is sent */
    private one;
}
export {};
