/**
 * View-only reading of the payments others send to an address: the x25519 viewing key and the ML-KEM-768 key seed, no
 * spending key and no self-note key. Such a reader does not open the wallet's own notes (change, deposits, swap outputs)
 * made since 2026-12-03. Older own notes were encrypted to the viewing key: whoever holds it can decrypt those, although
 * the function below never reports them. Payments in the old X25519-only format are not reported either.
 */
import { type Address } from 'viem';
import { type PqKeyPair } from './pq.js';
import type { ShieldedAddress } from './keys.js';
/** what opens (never spends) the notes others sent to one address */
export interface IncomingNoteKeys {
    viewingKey: Uint8Array;
    encryptionPubkey: Uint8Array;
    /** the address's note key: every note is checked against it */
    notePubkey: bigint;
    pq: PqKeyPair;
}
/** the view-only keys of `a`, or null when the viewing key or the ML-KEM seed does not belong to that address */
export declare function incomingNoteKeys(a: ShieldedAddress, viewingKey: Uint8Array, pqKeySeed: Uint8Array): IncomingNoteKeys | null;
/**
 * The payment in one encrypted vault output, or null when it is not one to this address. Only hybrid notes to the
 * address's main note key count, and amount, token and owner must hash to `commitment` (so the wallet can spend it).
 * That the commitment is in the vault is for the caller to check.
 */
export declare function openIncomingNote(k: IncomingNoteKeys, data: string | Uint8Array, commitment: bigint): {
    token: Address;
    amount: bigint;
} | null;
