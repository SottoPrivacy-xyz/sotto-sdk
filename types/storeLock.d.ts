/** a name for the account that tells nothing about it (a hash of its viewing key) */
export declare const accountTag: (viewingKey: Uint8Array) => string;
export interface StoreLock {
    lock(): Promise<void>;
    /** throws when the lock was taken away (another tab stole it) */
    check(): void;
    release(): void;
    /** false: this environment cannot keep a second tab out */
    readonly exclusive: boolean;
}
export type Locks = {
    request(name: string, o: {
        ifAvailable: boolean;
    }, fn: (l: unknown) => unknown): Promise<unknown>;
};
/** `account`: a name that is the same for every client of this account and tells nothing about it */
export declare function storeLock(store: object, account: string, env?: {
    node: boolean;
    locks?: Locks;
}): StoreLock;
