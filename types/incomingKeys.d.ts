/**
 * View-only keys: the least a server needs to SEE the payments others send to an address. They cannot spend.
 *
 * They do not open the notes a wallet makes for itself today (change, deposits, swap results). Until 2026-12-03 those notes
 * were encrypted to the same viewing key: for an account that was used before that day the keys therefore also reveal its
 * old own notes, which means balances and trades of that time. Use a fresh account (another `accountIndex` of the seed, or
 * a new seed) for a shop server.
 *
 * `watchPayments` reports hybrid notes (X25519 + ML-KEM-768) only: payments received in the format from before 2026-12-03
 * are not reported.
 */
import type { Hex } from 'viem';
import { type IncomingNoteKeys, type ShieldedAddress } from './internal/sdk/index.js';
/** what `sotto.exportIncomingKeys()` returns and `watchPayments({ keys })` takes. SENSITIVE: see exportIncomingKeys */
export interface IncomingKeys {
    /** the private address the payments go to (`sotto1…`) */
    address: string;
    /** x25519 viewing key */
    viewingKey: Hex;
    /** 64-byte ML-KEM-768 KeyGen seed */
    pqKeySeed: Hex;
}
/** console.log shows the address only; JSON.stringify gives the whole export (that is what it is for) */
export declare function hideInLogs(k: IncomingKeys): IncomingKeys;
/** the opened keys: never enumerable on anything public */
export interface OpenedIncomingKeys {
    address: string;
    shielded: ShieldedAddress;
    note: IncomingNoteKeys;
}
/** check an export (object or its JSON text) against its own address; errors never contain the keys */
export declare function openIncomingKeys(k: IncomingKeys | string): OpenedIncomingKeys;
