import { type Hex } from 'viem';
/** what `Sotto.connect` accepts as key material */
export type Secret = {
    seed: string;
    passphrase?: string;
} | {
    privateKey: Hex;
};
/** an encrypted keystore file (scrypt + XChaCha20-Poly1305), safe to keep on disk */
export interface SottoKeystore {
    format: 'sotto-keystore-1';
    kind: 'seed' | 'privateKey';
    kdf: {
        name: 'scrypt';
        N: number;
        r: number;
        p: number;
        salt: string;
    };
    nonce: string;
    ciphertext: string;
}
/** check a secret without printing it; throws SottoError('KEY') with a message that never contains the secret */
export declare function checkSecret(s: Secret): Secret;
/**
 * Read the secret from environment variables: `SOTTO_SEED` (a BIP-39 phrase) or `SOTTO_PRIVATE_KEY`. Prefer a
 * keystore (see the module notes). The variables are left as they are; call `scrubEnv()` after connecting.
 */
export declare function secretFromEnv(env?: Record<string, string | undefined>, names?: {
    seed: string;
    privateKey: string;
}): Secret;
/** remove the key variables from this process's environment (children started later will not inherit them) */
export declare function scrubEnv(env?: Record<string, string | undefined>): void;
/** encrypt a secret into a keystore object (JSON-serialisable). scrypt N=2^17 by default: takes ~0.5 s */
export declare function encryptKeystore(s: Secret, password: string, o?: {
    kdf?: {
        N: number;
        r: number;
        p: number;
    };
}): Promise<SottoKeystore>;
/** decrypt a keystore (object or JSON text) */
export declare function decryptKeystore(k: SottoKeystore | string, password: string): Promise<Secret>;
