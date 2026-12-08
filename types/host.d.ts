import type { Address } from 'viem';
import { type DurableStore, type Mutex } from './persist.js';
import type { Backend } from './sotto.js';
import type { Emitter } from './events.js';
import type { Session } from './session.js';
import type { Amount, SottoEvents, TokenRef } from './types.js';
/** what the money modules (payouts, builder fee, pay) use of a client */
export interface Host extends DurableStore {
    b: Backend;
    events: Emitter<SottoEvents>;
    session: Session;
    ready(): Promise<void>;
    token(t: TokenRef): Address;
    units(t: TokenRef, a: Amount): Promise<bigint>;
    decimals(t: TokenRef): Promise<number>;
    now(): number;
    /** one client per store: rejects when another process or client uses it */
    lock(): Promise<void>;
    /** payouts and settlements go out one after the other (they would compete for the same notes) */
    sends: Mutex;
}
export declare function needPersistent(b: Backend, what: string): void;
/** two tabs that cannot see each other would both send */
export declare function needExclusive(b: Backend, what: string): void;
/** the lock for `what` in this store: the same in every tab and for every client of the account (a test double: per object) */
export declare function lockName(what: string, store: Backend['store'] & {
    scope?: string;
    id?: string;
}): string;
