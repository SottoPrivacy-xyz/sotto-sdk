/**
 * Sotto keys, all derived from one 32-byte wallet seed:
 *  - spendingKey: Poseidon-field private key. Needed to spend notes (nullifiers). Never leaves the device.
 *  - viewingKey:  x25519 key that decrypts incoming notes. Can be shared with an auditor/exchange:
 *                 it reveals history and balances but cannot spend.
 *  - notePubkey = Poseidon(spendingKey) is what goes into commitments (Tornado Nova keypair model).
 *  - one-time note keys: spendingKey_i = Poseidon(spendingKey, i). Used for proofless shields
 *    (swap outputs, perps returns) so the public note key in calldata does not link the user's activity.
 */
export declare class SottoKeys {
    readonly spendingKey: bigint;
    readonly viewingKey: Uint8Array;
    readonly notePubkey: bigint;
    readonly encryptionPubkey: Uint8Array;
    constructor(seed: Uint8Array);
    /** private key for a note: main key, or one-time key i */
    privkeyFor(keyIndex: number): bigint;
    pubkeyFor(keyIndex: number): bigint;
    get address(): ShieldedAddress;
    toJSON(): {
        keys: string;
    };
}
export interface ShieldedAddress {
    notePubkey: bigint;
    encryptionPubkey: Uint8Array;
}
/** ADDRESS_PREFIX (`sotto1`) + 64 hex chars note pubkey + 64 hex chars encryption key */
export declare function encodeAddress(a: ShieldedAddress): string;
/** true if `s` should be parsed as a private address (and not, e.g., as an @name) */
export declare function isAddressString(s: string): boolean;
export declare function decodeAddress(s: string): ShieldedAddress;
