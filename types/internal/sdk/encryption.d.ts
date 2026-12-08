import { type PqKeyPair } from './pq.js';
/** bytes before the AEAD ciphertext in every x25519-shaped note: head(32) | nonce(24) */
export declare const NOTE_HEAD_BYTES = 32;
export declare const NOTE_NONCE_BYTES = 24;
export declare const NOTE_TAG_BYTES = 16;
export declare const NOTE_OVERHEAD_BYTES: number;
/** bytes a 159-family (x25519 / self) note adds to its plaintext (= NOTE_OVERHEAD_BYTES) */
export declare const LEGACY_NOTE_OVERHEAD: number;
/** first byte of a hybrid note */
export declare const HYBRID_NOTE_VERSION = 2;
/** bytes a hybrid note adds to its plaintext: version + x25519 ephemeral key + ML-KEM-768 ciphertext + Poly1305 tag */
export declare const HYBRID_NOTE_OVERHEAD: number;
/** true if `b` has the hybrid layout (length and version byte); it says nothing about who can read it */
export declare const isHybridNote: (b: Uint8Array) => boolean;
/**
 * Note encryption for a recipient: ephemeral x25519 ECDH with the recipient's encryption key,
 * key = sha256(KEY_DOMAINS.note || shared), XChaCha20-Poly1305.
 * Layout: ephemeralPub(32) | nonce(24) | ciphertext+tag
 */
export declare function encryptNote(recipientEncPubkey: Uint8Array, plaintext: Uint8Array): `0x${string}`;
/** x25519 notes only (kind 'x25519'); null if the note is not for this viewing key. See decryptNoteAny for wallets. */
export declare function decryptNote(viewingKey: Uint8Array, data: string | Uint8Array): Uint8Array | null;
/**
 * The wallet's 256-bit self-note key: HKDF-SHA256(ikm = the 32-byte wallet seed SottoKeys is built from, no salt,
 * info = KEY_DOMAINS.selfNote). Independent of the viewing key and the x25519 secret: knowing those (an auditor, or a
 * quantum attacker who solved the published encryption key) does not give it. SottoKeys derives it as `selfNoteKey`.
 */
export declare function deriveSelfNoteKey(seed: Uint8Array): Uint8Array;
/**
 * Encrypt a note for this wallet itself (change, deposits, gas notes, swap / perps / ticket outputs). Same length and
 * shape as encryptNote: head(32) | nonce(24) | ciphertext+tag, head = a real x25519 public key of a random, discarded
 * secret, bound as associated data. (Random 32 bytes with only the top bit cleared would NOT do: about half of such
 * strings are not the x-coordinate of a curve point, which anyone can test with one Legendre symbol, while a real
 * ephemeral key always is one, in the prime-order subgroup. One x25519 base multiplication per self-note buys exact
 * indistinguishability; the secret is never used.)
 */
export declare function encryptSelfNote(selfKey: Uint8Array, plaintext: Uint8Array): `0x${string}`;
/** self-notes only (kind 'self'); null if the note is not this wallet's self-note (or was changed) */
export declare function decryptSelfNote(selfKey: Uint8Array, data: string | Uint8Array): Uint8Array | null;
/**
 * A self-note in the long (hybrid) shape: 0x02 | head(32) | ML-KEM ciphertext(1088) | AEAD(plaintext). head is a real
 * x25519 public key of a random, discarded secret and the ML-KEM ciphertext a real encapsulation to a key whose secret
 * nobody holds (pqNoiseKey), so the note is distributed exactly like a hybrid note to someone else (random bytes would
 * not be: compressed ML-KEM coefficients are not uniform). key ‖ nonce = HKDF-SHA256(self-note key, info =
 * KEY_DOMAINS.noteSelfLong ‖ head); associated data = the whole header, so any changed byte is refused.
 */
export declare function encryptSelfNoteLong(selfKey: Uint8Array, plaintext: Uint8Array): `0x${string}`;
/**
 * Self-notes are written by default: the wallet's own notes use the symmetric self-note key, not x25519. Off (tests,
 * or a deliberate choice): own notes are hybrid notes to the wallet's own keys (as quantum-resistant, a little slower
 * to scan). Reading every kind is always on.
 */
export declare const SELF_NOTE_WRITES_DEFAULT = true;
/**
 * One output length for every note written (1224 bytes for a vault note): a private payment cannot be told from a
 * self-only transaction (change, merge, deposit, swap) by its size. false = own notes and dummies keep the 159-byte
 * form unless the transaction pays someone (then every output is long): ~5x smaller sync downloads, but every payment
 * to another person is visible as such on chain. See docs/SELF-NOTES.md "Uniform note length".
 */
export declare const UNIFORM_NOTES = true;
/** turn writing self-notes on/off for this process (Note.encrypt of owned notes). Reading is always on. */
export declare function setSelfNoteWrites(on: boolean): void;
export declare const selfNoteWritesEnabled: () => boolean;
export interface HybridRecipient {
    /** x25519 encryption key (the `sotto1` / `sotto2` address part) */
    encryptionPubkey: Uint8Array;
    /** ML-KEM-768 public key, already checked against the address's hash (see withPqPubkey in keys.ts) */
    pqPubkey: Uint8Array;
}
/** Hybrid X25519 + ML-KEM-768 note. Layout: 0x02 | ephPub(32) | ML-KEM ct(1088) | ciphertext+tag (AAD = 0x02) */
export declare function encryptNoteHybrid(r: HybridRecipient, plaintext: Uint8Array): `0x${string}`;
/** hybrid notes only (kind 'hybrid'); null if it is not ours / not a hybrid note / tampered (never throws) */
export declare function decryptNoteHybrid(keys: NoteKeys, data: string | Uint8Array): Uint8Array | null;
/** x25519 key of the 159-family dummy notes (nobody knows its discrete log) */
export declare const NOISE_X25519_KEY: Uint8Array<ArrayBuffer>;
/**
 * An undecryptable hybrid note of `plainLength` bytes of plaintext (a dummy output of a hybrid transaction). It is a
 * real encryption, to a key whose secret nobody holds, so it cannot be told from a hybrid note to someone else.
 */
export declare function hybridNoteNoise(plainLength: number): `0x${string}`;
/** key material a wallet tries notes with; a kind whose key is missing is skipped */
export interface NoteKeys {
    /** x25519 viewing key (kinds 'x25519' and 'hybrid') */
    viewingKey?: Uint8Array;
    /** symmetric self-note key (kind 'self') */
    selfKey?: Uint8Array;
    /** x25519 public key of viewingKey, bound into the hybrid KDF (computed from viewingKey when missing) */
    encryptionPubkey?: Uint8Array;
    /** the wallet's ML-KEM-768 keypair (kind 'hybrid'; only secretKey and keyHash are used). May be a lazy getter. */
    readonly pq?: Pick<PqKeyPair, 'secretKey' | 'keyHash'>;
}
/** @deprecated name of NoteKeys from the hybrid branch */
export type NoteDecryptionKeys = NoteKeys;
export type NoteKind = 'x25519' | 'self' | 'self-long' | 'hybrid' | (string & {});
/** one ciphertext kind. `open` returns the plaintext, or null when the note is not this kind for these keys. */
export interface NoteFormat {
    readonly kind: NoteKind;
    open(keys: NoteKeys, note: Uint8Array): Uint8Array | null;
}
export declare const HYBRID_NOTE_FORMAT: NoteFormat;
export declare const SELF_LONG_NOTE_FORMAT: NoteFormat;
export declare const SELF_NOTE_FORMAT: NoteFormat;
export declare const X25519_NOTE_FORMAT: NoteFormat;
/**
 * Trial order: 'self-long' first (a miss is one HKDF + one Poly1305 pass, ~0.03 ms), then 'hybrid' (x25519 +
 * ML-KEM decapsulation); both reject 159-byte notes on their length, and 'self' / 'x25519' reject long ones, so each
 * note costs one family's work. Old 159-byte notes: 'self' (cheap) before 'x25519'.
 */
export declare const NOTE_FORMATS: readonly NoteFormat[];
/** decrypt a note of any kind; null when it is not ours (never throws on bad / foreign / tampered input) */
export declare function openNote(keys: NoteKeys, data: string | Uint8Array, formats?: readonly NoteFormat[]): {
    kind: NoteKind;
    plaintext: Uint8Array;
} | null;
/** plaintext of a note of any kind for these keys, or null (see openNote) */
export declare function decryptNoteAny(keys: NoteKeys, data: string | Uint8Array, formats?: readonly NoteFormat[]): Uint8Array | null;
