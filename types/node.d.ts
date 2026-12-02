import type { KVStore } from './internal/sdk/index';
import { type Secret } from './keys';
export * from './index';
/**
 * Owner-only access to a file. POSIX: mode 0600 (set at creation). Windows: mode bits do nothing, so the ACL is reset
 * to the current user only (`icacls /inheritance:r /grant:r <user>:F`). Returns false when that could not be done.
 */
/** icacls by its absolute path (never whatever `icacls` the search path finds first) */
export declare const icaclsPath: () => string;
export declare function restrictToOwner(path: string): boolean;
/**
 * The client's device store in one JSON file. Every VALUE is already encrypted by the SDK with a key derived from
 * your viewing key (the file shows neither balances nor orders); the file is written atomically, mode 0600.
 */
export declare function fileStore(path: string): KVStore & {
    flush(): void;
};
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
