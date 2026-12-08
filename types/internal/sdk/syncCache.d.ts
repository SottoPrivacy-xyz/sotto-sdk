/**
 * The wallet's synced state, kept on the device so a restart only syncs what is new (cold start: the first full
 * download of every leaf and nullifier, the trial decryption of every leaf and the vault tree's hashes took tens of
 * seconds in a browser; each grows with the vault).
 *
 * Stored in the wallet's EncryptedStore (every value encrypted with a key derived from the viewing key, keys namespaced
 * per account; IndexedDB in the site wallet, chrome.storage.local in the extension), in bounded chunks so no value
 * grows with the vault and a save rewrites only what changed:
 *   sync/v1/<vault>/meta       JSON: leaves, nullifiers, tree root, this wallet's notes (amount, blinding, key index,
 *                              asset, leaf index), saved-at
 *   sync/v1/<vault>/tree/<c>   tree chunk c: 1024 leaves (the commitments) + the internal nodes of their subtree
 *                              (VaultTreeCache.chunk; ~87 KB stored per full chunk)
 *   sync/v1/<vault>/null/<c>   1024 nullifiers, 32 bytes each (~44 KB stored per full chunk)
 * 100k leaves + 100k nullifiers are ~13 MB (the extension has unlimitedStorage; IndexedDB has room).
 *
 * Nothing here is sent anywhere. It holds what the wallet already downloads (the same public leaves and nullifiers for
 * every user) plus its own decrypted notes, which only the keys' owner can read back. On load everything is checked:
 * the tree's root against the stored root, every note against its leaf; any failure discards the cache (full sync).
 * The wallet re-checks the cached history against the indexer (overlapping row) and the chain (isKnownRoot) on the
 * first sync after a restart.
 */
import type { EncryptedStore } from './scheduler.js';
import { Note } from './note.js';
import type { SottoKeys } from './keys.js';
import { VaultTreeCache } from './tree.js';
export declare const SYNC_CACHE_VERSION = 1;
export declare const NULL_CHUNK = 1024;
/** a note of this wallet as stored (hex fields) */
export interface StoredNote {
    /** leaf index */
    i: number;
    /** amount, blinding, asset: hex without 0x */
    a: string;
    b: string;
    s: string;
    /** key index */
    k: number;
}
export interface SyncMeta {
    v: number;
    vault: string;
    leaves: number;
    nullifiers: number;
    root: string;
    notes: StoredNote[];
    savedAt: number;
    /**
     * note kinds (encryption.ts NOTE_FORMATS) the client that scanned these leaves could decrypt. A cache from a client
     * that could not read a kind the current one reads (absent = release 1.0: x25519 only) may have skipped notes of
     * that kind (e.g. self-notes written by another device of the same seed) and is discarded: one full sync.
     */
    kinds?: string[];
}
export interface RestoredSync {
    tree: VaultTreeCache;
    /** commitments in leaf order (decimal strings) */
    leaves: string[];
    /** nullifiers in stream order (lower-case 0x hex) */
    nullifiers: string[];
    notes: Note[];
    meta: SyncMeta;
}
type BytesStore = Pick<EncryptedStore, 'get' | 'set' | 'delete' | 'getBytes' | 'setBytes'>;
export declare class SyncCache {
    private readonly store;
    private readonly base;
    /** what the stored chunks hold (a save rewrites from the last partial chunk on) */
    private saved;
    private saving?;
    constructor(store: BytesStore, vault: string);
    private meta;
    /** the stored state, verified; null when there is none or it does not hold together (it is then removed) */
    load(keys: SottoKeys): Promise<RestoredSync | null>;
    /**
     * Store the state: `tree` holds exactly `leaves` leaves, every one of them scanned (`notes` are this wallet's notes
     * among them), `nullifiers` the contiguous stream. Only chunks from the last stored partial one on are written, the
     * meta last. Everything written is taken from the state at one moment (before the first write); when the tree has
     * moved on by then, nothing is written (the next save does it). Saves never overlap.
     */
    save(s: {
        tree: VaultTreeCache;
        leaves: number;
        nullifiers: string[];
        notes: Note[];
    }): Promise<void>;
    /** remove everything stored (a re-sync from scratch follows) */
    clear(): Promise<void>;
}
export {};
