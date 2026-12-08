/**
 * State that decides about money (payouts, builder-fee settlements, paid links, invoices), kept in the client's
 * encrypted device store.
 *
 * Two rules: a value that cannot be read is an ERROR, never "empty" (an empty list of payouts would pay everybody
 * again), and a write counts as done only once it is on disk (`flush`: fileStore otherwise writes 50 ms later, and a
 * process killed in between would forget what it was about to send).
 */
import type { KVStore } from './internal/sdk/index.js';
import type { Session } from './session.js';
/** a store whose writes can be forced to disk (fileStore); for other stores `set` itself must be durable */
export interface DurableKVStore extends KVStore {
    flush?(): void | Promise<void>;
}
export interface StoreLike {
    get(k: string): Promise<string | null>;
    set(k: string, v: string): Promise<void>;
    delete(k: string): Promise<void>;
}
export interface DurableStore {
    store: StoreLike;
    /** resolves once everything set so far survives a crash (absent: `set` itself is durable) */
    flush?: () => void | Promise<void>;
    /** a closed client (or one whose lock was lost) writes nothing; close() waits for writes under way */
    session?: Session;
}
/** one JSON value of the store (bigints survive). Writes never overlap and always write the newest state. */
export declare class Cell<T> {
    #private;
    readonly key: string;
    private readonly d;
    constructor(key: string, d: DurableStore);
    read(): Promise<T | null>;
    /** write what `snapshot()` returns when the write runs; `durable`: resolves only when it survives a crash */
    write(snapshot: () => T, o?: {
        durable?: boolean;
    }): Promise<void>;
}
/** one thing at a time, in order */
export declare class Mutex {
    #private;
    run<T>(fn: () => Promise<T>): Promise<T>;
}
export declare const sleep: (ms: number) => Promise<void>;
/** `p`, or a TIMEOUT error after `ms` (a service that never answers must not hold everything else up) */
export declare function within<T>(p: Promise<T>, ms: number, what: string): Promise<T>;
/** wait for `p` to settle, at most `ms` (the timer does not outlive it); never throws */
export declare function atMost(p: Promise<unknown>, ms: number): Promise<void>;
/** a uniform random integer in [0, n) from the system's secure source (n up to 2^48) */
export declare function randomInt(n: number): number;
export declare const randomId: (bytes?: number) => string;
