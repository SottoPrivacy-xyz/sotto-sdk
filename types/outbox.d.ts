/**
 * One private payment that must never go out twice (payouts, builder-fee settlements, `pay(link)`).
 *
 * The order of things:
 *  1. the caller stores the payment as "sending" (durable), then calls `sendOnce`;
 *  2. the wallet builds the proof. Right before the proof goes to the relayer it calls `beforeRelay` with the public
 *     fingerprints of the transaction (its nullifiers and output commitments); they are stored (durable) and only then
 *     is anything submitted;
 *  3. the result is stored.
 * A crash before 2 therefore proves that nothing was sent. After 2 only the chain decides. Whatever the relayer answered
 * ("refused", an error, nothing), it HAS the proof and may submit it later, and so may anyone once it was in a block and
 * reverted. A transaction on record is therefore out of the way only when another one spent one of its notes (`dead`).
 *
 * Until then a new transaction of the same payment goes out only if it spends a note of EVERY one on record: the chain
 * accepts at most one of them all. The wallet is told to choose its notes like that (`conflictWith`), and it is checked
 * here before anything is handed out.
 */
import type { Address, Hex } from 'viem';
import { SottoError } from './errors.js';
import type { Host } from './host.js';
import type { Backend } from './sotto.js';
/** the public fingerprints of one transaction, and what is known about it */
export interface SendAttempt {
    nullifiers: Hex[];
    commitments: Hex[];
    /** the hash the relayer named */
    hash?: Hex;
    /** another try may follow without asking (the relayer refused it, or the user said so); it must exclude this one */
    next?: true;
    /** the user accepted that this one AND another may both pay (resolve with force) */
    waived?: true;
}
export interface OutboxRecord {
    /** every transaction of this payment that was (about to be) handed to a relayer and is not known to be dead */
    attempts: SendAttempt[];
}
export type Outcome = {
    status: 'sent';
    hash: Hex;
    blockNumber?: number;
    result?: Awaited<ReturnType<Backend['wallet']['sendTimed']>>; /** the one that landed is not from this call */
    earlier?: boolean;
}
/** no transaction of this payment exists that could still land */
 | {
    status: 'not-sent';
    error: SottoError;
}
/** not on chain, but a relayer has a proof of it: another try (which excludes that one) may follow at any time */
 | {
    status: 'refused';
    error: SottoError;
}
/** handed over and no clear answer: it may be on its way */
 | {
    status: 'unknown';
    error: SottoError;
    hash?: Hex; /** the chain could not be asked */
    blind?: true;
};
export interface SendOnceOptions {
    /** runs twice right before the submission (before and after it is put on record); throwing calls everything off */
    check?: () => void;
    /** upkeep (a settlement): takes no note from the user's prepared trades and never reveals the token for its fee */
    background?: boolean;
    /** pauses before each look at the chain after a lost answer */
    waitMs?: readonly number[];
}
/** a new record for a payment about to be sent */
export declare const newOutbox: () => OutboxRecord;
/** nothing on record forbids another try (which must exclude all of them) */
export declare const mayGoOn: (r: OutboxRecord) => boolean;
/**
 * What became of the transactions on record. 'sent' and 'not-sent' are certain (read from receipts of this client's own
 * RPC). Dead transactions are taken off the record.
 */
export declare function reconcile(b: Backend, r: OutboxRecord, mine?: readonly SendAttempt[]): Promise<Outcome>;
/**
 * Send one payment. `r` must already be stored as "sending"; `save` stores it again and resolves only when that is
 * durable. Never throws; the caller stores the result (and `r`).
 */
export declare function sendOnce(h: Host, p: {
    token: Address;
    to: string;
    amount: bigint;
}, r: OutboxRecord, save: () => Promise<void>, o?: SendOnceOptions): Promise<Outcome>;
/**
 * May this new transaction go out while earlier ones could still land? Only if it spends at least one note of each of
 * them: then the chain accepts at most one.
 */
export declare function conflictsWithAll(a: Pick<SendAttempt, 'nullifiers'>, open: readonly Pick<SendAttempt, 'nullifiers'>[]): boolean;
