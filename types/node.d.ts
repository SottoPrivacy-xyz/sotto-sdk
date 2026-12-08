import type { KVStore } from './internal/sdk/index.js';
import { type Secret } from './keys.js';
export * from './index.js';
/**
 * Owner-only access to a file. POSIX: mode 0600 (set at creation). Windows: mode bits do nothing, so the ACL is reset
 * to the current user only (`icacls /inheritance:r /grant:r <user>:F`). Returns false when that could not be done.
 */
/** icacls by its absolute path (never whatever `icacls` the search path finds first) */
export declare const icaclsPath: () => string;
export declare function restrictToOwner(path: string): boolean;
export interface FileStore extends KVStore {
    /** write now and wait until it is on disk (the SDK does it before it sends a payout or settlement) */
    flush(): void;
    /** write what is left and let another process use the file */
    close(): void;
}
/**
 * The client's device store in one JSON file. Every VALUE is already encrypted by the SDK with a key derived from
 * your viewing key (the file shows neither balances nor orders); the file is written atomically, mode 0600.
 *
 * The file belongs to ONE process at a time (`<path>.lock`): a second one gets a NOT_READY error. Keep it: it also holds
 * what payouts already sent. Never put an old copy back while payouts are unfinished.
 */
export declare function fileStore(path: string): FileStore;
/** warn (returns the warning text) when a secret file is readable by other users (POSIX mode; Windows ACL) */
export declare function filePermissionWarning(path: string): string | null;
/**
 * Write an encrypted keystore file (POSIX mode 0600; Windows: ACL reset to your user). Never overwrites an existing
 * file unless `overwrite: true` (a lost keystore is a lost key). The password should come from a prompt or a
 * secret manager.
 */
export declare function saveKeystore(path: string, secret: Secret, password: string, o?: {
    overwrite?: boolean;
    kdf?: {
        N: number;
        r: number;
        p: number;
    };
}): Promise<void>;
/** read and decrypt a keystore file; password defaults to SOTTO_KEYSTORE_PASSWORD */
export declare function loadKeystore(path: string, password?: string | undefined): Promise<Secret>;
