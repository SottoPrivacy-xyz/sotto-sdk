/** close() takes at most this long (unless told otherwise) */
export declare const CLOSE_WAIT_MS = 30000;
export declare class Session {
    #private;
    private readonly l;
    /** `checkLock` throws when the store lock was lost; `unlock` gives it back */
    constructor(l?: {
        checkLock?: () => void;
        unlock?: () => void;
    });
    get open(): boolean;
    /** an action of the client: refused once it is closed; close() waits for its end */
    run<T>(fn: () => Promise<T>): Promise<T>;
    /** close() waits for this */
    wait<T>(p: Promise<T>): Promise<T>;
    /** right before something is submitted or started */
    checkOpen(): void;
    /** right before the store is written */
    checkWrite(): void;
    /**
     * resolves when nothing is under way any more and the store is free, at the latest after `waitMs`; with nothing under way
     * it is free at once
     */
    close(waitMs?: number): Promise<void>;
}
