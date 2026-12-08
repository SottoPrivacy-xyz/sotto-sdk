/**
 * Private history export for an exchange, a bank or an auditor ("show where my funds came from").
 *
 *   const report = await buildHistory(wallet)            // the user, with their keys
 *   const check = await verifyHistory(client, indexerUrl, report, exportAuditorKeys(keys))   // the auditor, without spending keys
 *
 * The report lists every note of the user: opening (amount, blinding, note public key), the transaction that created
 * it and, for spent notes, the transaction that spent it plus the "nullifier opening" Poseidon(key, commitment, index).
 * An auditor verifies everything against the chain:
 *  - each note's commitment = Poseidon(amount, pubkey, blinding) is emitted at that index in that transaction;
 *  - each spend: Poseidon(commitment, index, opening) is the nullifier published in that transaction. Only the
 *    holder of the note's key can produce the opening, so spent notes are proven to be the user's;
 *  - with the viewing key (optional), the auditor decrypts every note on chain addressed to the user and checks none
 *    is missing from the report.
 * The spending key never leaves the user. The report reveals the user's own history only.
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import { SottoKeys } from './keys.js';
import type { SottoWallet } from './wallet.js';
export type HistoryType = 'deposit' | 'receive' | 'send' | 'withdraw' | 'swap-out' | 'swap-in' | 'merge' | 'perp-fund' | 'perp-return';
export interface HistoryNote {
    pool: Address;
    token: Address;
    index: number;
    commitment: Hex;
    amount: string;
    blinding: string;
    pubkey: string;
    createdTx: Hex | null;
    createdBlock: number | null;
    spentTx: Hex | null;
    spentBlock: number | null;
    /** Poseidon(noteKey, commitment, index): proves the spend without revealing the key (spent notes only) */
    nullifierOpening: string | null;
}
export interface HistoryTx {
    tx: Hex;
    block: number;
    time: number;
    pool: Address;
    token: Address;
    symbol: string;
    decimals: number;
    type: HistoryType;
    amount: string;
    fee: string;
    counterparty: Address | null;
}
export interface HistoryReport {
    version: 1;
    chainId: number;
    createdAt: string;
    address: string;
    notes: HistoryNote[];
    transactions: HistoryTx[];
    totals: Record<string, {
        symbol: string;
        decimals: number;
        in: string;
        out: string;
        fees: string;
        balance: string;
    }>;
}
/** Build the user's full private history (needs the wallet's keys) */
export declare function buildHistory(w: SottoWallet): Promise<HistoryReport>;
/** CSV of the transactions (for spreadsheets) */
export declare function historyCsv(r: HistoryReport): string;
/** Viewing key to hand to an auditor (lets them see incoming notes, never spend). Keep it as private as a statement. */
export declare const exportViewingKey: (keys: SottoKeys) => `0x${string}`;
/**
 * Self-note key to hand to an auditor together with the viewing key: the viewing key alone does not open the notes
 * the wallet made for itself once self-notes are written (encryption.ts). Same sensitivity as the viewing key.
 */
export declare const exportSelfNoteKey: (keys: SottoKeys) => `0x${string}`;
/**
 * ML-KEM KeyGen seed (64 bytes) to hand to an auditor as well: neither the viewing key nor the self-note key opens the
 * hybrid notes others sent to the `sotto2` address (x25519 + ML-KEM-768), nor the wallet's own outputs of a
 * transaction that paid a `sotto2` address. Same sensitivity as the viewing key.
 */
export declare const exportPqKeySeed: (keys: SottoKeys) => `0x${string}`;
/** everything an auditor needs to read every note of the wallet (none of it can spend) */
export declare const exportAuditorKeys: (keys: SottoKeys) => {
    viewingKey: `0x${string}`;
    selfNoteKey: `0x${string}`;
    pqKeySeed: `0x${string}`;
};
export interface HistoryCheck {
    ok: boolean;
    notesChecked: number;
    spendsProven: number;
    unspentClaimed: number;
    missingFromReport: number | null;
    problems: string[];
}
/** Auditor side: verify a report against the chain (and, with the viewing key, check nothing is missing) */
export declare function verifyHistory(client: PublicClient, indexerUrl: string, r: HistoryReport, o?: {
    viewingKey?: Hex;
    selfNoteKey?: Hex;
    pqKeySeed?: Hex;
}): Promise<HistoryCheck>;
