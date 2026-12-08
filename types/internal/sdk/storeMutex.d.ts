export declare const noAnswer: () => Error & {
    waited: true;
};
/** `p`, or an error when it takes longer than `ms` */
export declare function within<T>(p: Promise<T>, ms: number): Promise<T>;
/**
 * Run `fn` under the lock `name`. Throws when the lock is not free within `waitMs`, and when `fn` takes longer than `runMs`.
 * In the second case `late()` is true from then on: `fn` must stop, or undo what it did. It keeps the lock until it ends.
 * `Infinity`: no limit, for work that the others have to wait for
 */
export declare function withStoreLock<T>(name: string, fn: (late: () => boolean) => Promise<T>, waitMs?: number, runMs?: number): Promise<T>;
/** a name for the lock of `what`: the same for every object that uses these values of this account, in every tab */
export declare const storeLockName: (what: string, scope: string, store: {
    readonly id?: string;
}) => string;
/**
 * For work that waits for a network: nobody waits for it. `fn` runs while this process and tab hold the lease `name`;
 * when somebody else holds it, `busy` runs instead. It ends with `fn`, or with the tab. So a free lease also tells that nobody
 * is doing that work any more. `shared`: several may hold it together, but not with one who holds it alone.
 */
export declare function withLease<T>(name: string, fn: () => Promise<T>, busy: () => T | Promise<T>, o?: {
    shared?: boolean;
}): Promise<T>;
