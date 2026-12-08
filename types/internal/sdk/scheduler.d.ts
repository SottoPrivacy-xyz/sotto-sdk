import type { SottoKeys } from './keys.js';
/** minimal async key-value store (chrome.storage, localStorage, IndexedDB wrappers, memory) */
export interface KVStore {
    get(key: string): Promise<string | null>;
    set(key: string, value: string): Promise<void>;
    delete(key: string): Promise<void>;
    /**
     * a name for the place where the values are: the same for every object that reads and writes the same values, another one for
     * every other place. A store that does not answer then holds up only its own place. Without it, all nameless stores of an
     * account count as one place
     */
    readonly id?: string;
    /** resolves once everything set so far survives a crash (absent: `set` itself is durable) */
    flush?(): void | Promise<void>;
}
export declare class MemoryStore implements KVStore {
    readonly id: string;
    private m;
    get(k: string): Promise<string | null>;
    set(k: string, v: string): Promise<void>;
    delete(k: string): Promise<void>;
}
/** window.localStorage / sessionStorage (pages only; not available in service workers) */
export declare function webStorageStore(s: {
    getItem(k: string): string | null;
    setItem(k: string, v: string): void;
    removeItem(k: string): void;
}): KVStore;
/** chrome.storage.local / browser.storage.local (MV3 extensions, works in the service worker) */
export declare function chromeStorageStore(area: {
    get(keys: string | string[]): Promise<Record<string, unknown>>;
    set(items: Record<string, unknown>): Promise<void>;
    remove(keys: string | string[]): Promise<void>;
}): KVStore;
/**
 * Encrypts every value (XChaCha20-Poly1305, key = sha256(LOCAL_STORE_LABEL ‖ viewing key)) and namespaces keys per
 * Sotto account, so a device can hold several accounts and the storage shows neither contents nor which account
 * they belong to.
 */
export declare class EncryptedStore implements KVStore {
    private readonly inner;
    private readonly key;
    private readonly ns;
    constructor(inner: KVStore, keys: Pick<SottoKeys, 'viewingKey'>);
    /** a name for the account that tells nothing about it */
    get scope(): string;
    get id(): string | undefined;
    flush(): Promise<void>;
    /** throws VALUE_DAMAGED when there is a value that cannot be decrypted (the store itself is fine) */
    get(k: string): Promise<string | null>;
    set(k: string, v: string): Promise<void>;
    delete(k: string): Promise<void>;
    toJSON(): {
        store: string;
    };
    /**
     * Binary values (the wallet's sync cache): encrypted like every value, stored as `b64:` + base64 of nonce ‖ ciphertext
     * (a third of hex's overhead; these values are the large ones).
     */
    setBytes(k: string, v: Uint8Array): Promise<void>;
    /** a value written by setBytes, or null (missing). Throws when it cannot be decrypted (another key, corrupted). */
    getBytes(k: string): Promise<Uint8Array | null>;
}
/** base64 (standard alphabet, padded), without Buffer / btoa (MV3 workers, node, browsers alike) */
export declare function toBase64(b: Uint8Array): string;
export declare function fromBase64(s: string): Uint8Array;
/** JSON helpers over a KVStore (bigints as strings) */
export declare function loadJson<T>(s: KVStore, k: string, fallback: T): Promise<T>;
export declare function saveJson(s: KVStore, k: string, v: unknown): Promise<void>;
export type ScheduledStatus = 'scheduled' | 'running' | 'done' | 'failed' | 'cancelled';
export interface ScheduledItem {
    id: string;
    /** 'withdraw' | 'deposit' | 'fund' (alias funding) | any kind an executor is registered for */
    kind: string;
    token: `0x${string}`;
    /** raw token units, as a decimal string */
    amount: string;
    /** public recipient (withdrawals / fundings); fresh one-time addresses carry their derivation index */
    recipient?: `0x${string}`;
    recipientIndex?: number;
    /** the parts of one request share a group id (cancel them together) */
    group?: string;
    /** unix ms: not sent before this time */
    notBefore: number;
    createdAt: number;
    status: ScheduledStatus;
    attempts: number;
    hash?: string;
    error?: string;
    /** what was handed to a relayer for this item and may still land (public fingerprints): the next try excludes it */
    relayed?: {
        nullifiers: `0x${string}`[];
        commitments: `0x${string}`[];
    }[];
    /** free-form data for custom executors (no secrets: it is stored, encrypted, on the device) */
    meta?: Record<string, string | number | boolean>;
}
/** `save` stores the item as it is now (an executor puts `relayed` on record before it hands anything over) */
export type Executor = (item: ScheduledItem, save?: () => Promise<void>) => Promise<string | void>;
export declare class PrivacyQueue {
    readonly store: KVStore;
    private readonly lock;
    constructor(store?: KVStore);
    list(): Promise<ScheduledItem[]>;
    /** one change of the queue under its lock; `fn` cannot wait for anything */
    private change;
    add(items: Omit<ScheduledItem, 'id' | 'createdAt' | 'status' | 'attempts'>[]): Promise<ScheduledItem[]>;
    /** cancel one item (by id) or every waiting part of a request (by group). Returns how many were cancelled. */
    cancel(idOrGroup: string): Promise<number>;
    /** time (unix ms) of the next waiting item, or null */
    nextDueAt(): Promise<number | null>;
    /**
     * Send everything that is due, one by one. A failed item is retried later (random 5-30 min, at most 3 attempts);
     * when the relayer refused its notes for a while (NOTES_COOLDOWN), not before the time it named.
     * Items whose kind has no executor stay scheduled.
     */
    runDue(executors: Record<string, Executor>, now?: number): Promise<ScheduledItem[]>;
    private runOne;
}
