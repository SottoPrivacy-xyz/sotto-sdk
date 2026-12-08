import { type NoteKeys } from './encryption.js';
import { type PqKeyPair } from './pq.js';
/**
 * Sotto keys, all derived from one 32-byte wallet seed:
 *  - spendingKey: Poseidon-field private key. Needed to spend notes (nullifiers). Never leaves the device.
 *  - viewingKey:  x25519 key that decrypts incoming notes. Can be shared with an auditor/exchange:
 *                 it reveals history and balances but cannot spend.
 *  - selfNoteKey: 256-bit symmetric key = HKDF-SHA256(seed, KEY_DOMAINS.selfNote). Encrypts the notes the wallet makes
 *                 for itself (change, deposits, swap outputs: encryption.ts encryptSelfNote) without x25519, so a
 *                 quantum attacker who solves the public encryption key cannot read them. Not derivable from the
 *                 viewing key: an exported viewing key does not reveal self-notes.
 *  - notePubkey = Poseidon(spendingKey) is what goes into commitments (Tornado Nova keypair model).
 *  - one-time note keys: spendingKey_i = Poseidon(spendingKey, i). Used for proofless shields
 *    (swap outputs, perps returns) so the public note key in calldata does not link the user's activity.
 *  - pq: ML-KEM-768 keypair, from HKDF(seed, KEY_DOMAINS.pqKem) (pq.ts). Receives the hybrid notes sent to the
 *    post-quantum `sotto2` address. Computed on first use (~1-2 ms).
 */
export declare class SottoKeys {
    readonly spendingKey: bigint;
    readonly viewingKey: Uint8Array;
    readonly notePubkey: bigint;
    readonly encryptionPubkey: Uint8Array;
    readonly selfNoteKey: Uint8Array;
    constructor(seed: Uint8Array);
    /** ML-KEM-768 keypair (deterministic from the seed). secretKey is as secret as the viewing key. */
    get pq(): PqKeyPair;
    /** private key for a note: main key, or one-time key i */
    privkeyFor(keyIndex: number): bigint;
    pubkeyFor(keyIndex: number): bigint;
    /**
     * The private address (encodeAddress: `sotto1` + note key + x25519 key + SHA3-256 of the ML-KEM-768 key). Notes sent
     * to it are hybrid (x25519 + ML-KEM-768). Senders take the ML-KEM key from the key directory (the wallet publishes it
     * at start, SottoVaultWallet.publishPqKey) or from a payment link (encodePaymentLink); the key is carried here too.
     */
    get address(): ShieldedAddress;
    toJSON(): {
        keys: string;
    };
}
/**
 * The 64-byte ML-KEM KeyGen seed of `k` (what an auditor needs to read the hybrid notes sent to the address:
 * pqKeyPairFromKeySeed rebuilds the keypair). As sensitive as the viewing key: it reads, it cannot spend.
 */
export declare function pqKeySeedOf(k: SottoKeys): Uint8Array;
/**
 * Every key a wallet reads notes with (encryption.ts NOTE_FORMATS): viewing key (x25519 + hybrid), self-note key, and
 * the ML-KEM keypair as a lazy getter (generated only when a hybrid-length note is met).
 */
export declare function noteKeysOf(k: SottoKeys): NoteKeys;
export interface ShieldedAddress {
    notePubkey: bigint;
    /** x25519 encryption key (the classical half of the hybrid note encryption) */
    encryptionPubkey: Uint8Array;
    /** SHA3-256 of the recipient's ML-KEM-768 public key (FIPS 203 H(ek)). Every note to it is hybrid. */
    pqKeyHash: Uint8Array;
    /** the ML-KEM-768 public key itself, once fetched and checked against pqKeyHash (withPqPubkey) */
    pqPubkey?: Uint8Array;
}
/** ADDRESS_PREFIX (`sotto1`) + 64 hex note pubkey + 64 hex x25519 key + 64 hex ML-KEM key hash (198 characters) */
export declare function encodeAddress(a: ShieldedAddress): string;
/** the pre-PQ address form (`sotto1` + 128 hex: no ML-KEM key hash); refused with a clear error */
export declare const isOldAddress: (s: string) => boolean;
/** error text for an address in the pre-PQ form (UIs match /old Sotto address format/) */
export declare const OLD_ADDRESS_ERROR: string;
/** error of an @name send / registration while SottoRegistryV2 is not deployed (UIs match /@names are not available/) */
export declare const NAMES_UNAVAILABLE = "@names are not available yet: the post-quantum name registry is not deployed. Send to the full sotto1\u2026 address instead.";
/** true if `s` should be parsed as a private address (and not, e.g., as an @name) */
export declare function isAddressString(s: string): boolean;
export declare function decodeAddress(s: string): ShieldedAddress;
/**
 * The address with its ML-KEM public key attached, for a hybrid note. The key comes from `lookup` (the key directory,
 * IndexerClient.pqKey) unless the address already carries it (a payment link), and is accepted ONLY if it is a valid
 * ML-KEM-768 key whose SHA3-256 equals the hash in the address: a directory can withhold a key, never substitute one.
 */
export declare function withPqPubkey(a: ShieldedAddress, lookup: (keyHash: Uint8Array) => Promise<Uint8Array>): Promise<ShieldedAddress>;
/** the checked ML-KEM key of a resolved address (throws if it is missing or does not match) */
export declare function pqPubkeyOf(a: ShieldedAddress): Uint8Array;
/**
 * `sotto:<address>` or, with `withKey`, `sotto:<address>?pk=<ML-KEM key, base64url>` (about 1,800 characters: a dense
 * QR code). With the key a sender needs no key directory; the key is still checked against the address's hash.
 */
export declare function encodePaymentLink(a: ShieldedAddress, o?: {
    withKey?: boolean;
}): string;
/** a payment link or a bare address -> the address (with its ML-KEM key when the link carried a matching one) */
export declare function decodePaymentLink(s: string): ShieldedAddress;
