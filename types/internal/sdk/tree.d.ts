import { MerkleTree } from 'fixed-merkle-tree';
/** Build the pool tree from commitments ordered by leaf index (NewCommitment events). */
export declare function buildTree(commitments: (bigint | string)[], levels?: number): MerkleTree;
/** Build the multi-asset vault tree (Poseidon2 nodes, see VaultMerkleTree.sol) from its leaves in index order. */
export declare function buildVaultTree(commitments: (bigint | string)[], levels?: number): MerkleTree;
/** leaves per stored tree chunk (VaultTreeCache.chunk / restore): the bottom TREE_CHUNK_LEVELS + 1 layers of 1024 leaves */
export declare const TREE_CHUNK = 1024;
export declare const TREE_CHUNK_LEVELS = 10;
/**
 * The vault tree kept up to date incrementally (one Poseidon2 hash costs ~0.3 ms in JS: rebuilding from 1,600 leaves
 * took ~0.5 s for every proof, 100k leaves would take ~30 s). `treeFor(leaves)` returns a tree of exactly these leaves:
 * the kept one, extended by the new leaves (amortised ~1 hash per leaf), or a truncated copy when it is ahead; a
 * different history is rebuilt from scratch. `chunk(c)` / `restore()` persist it in fixed chunks (the leaves and the
 * internal nodes of each 1024-leaf subtree), so a restart rebuilds no hash below level 10.
 * The returned tree is shared: use it synchronously (buildVaultTransaction reads root and paths before it awaits).
 */
export declare class VaultTreeCache {
    readonly levels: number;
    private t?;
    constructor(levels?: number);
    /** leaves in the kept tree */
    get size(): number;
    get root(): string | undefined;
    reset(): void;
    /** the kept leaves (decimal strings; a copy) */
    leaves(): string[];
    /** the tree of exactly `leaves` (leaf strings / bigints in index order) */
    treeFor(leaves: (bigint | string)[]): MerkleTree;
    /** extend the kept tree to `leaves` without blocking the thread for long (yields every `step` leaves) */
    extend(leaves: (bigint | string)[], step?: number): Promise<void>;
    /** a copy of the kept tree cut down to its first `m` leaves (the kept tree is not changed) */
    snapshot(m: number): MerkleTree;
    /** number of chunks the kept tree spans */
    get chunks(): number;
    /** chunk `c`: its leaf count (2 bytes) and the nodes of levels 0..TREE_CHUNK_LEVELS under it, 32 bytes each */
    chunk(c: number): Uint8Array;
    /**
     * The tree from stored chunks (in order; all full but the last), then cut to `leaves` when given. Levels above the
     * chunks are hashed again (one hash per 1024 leaves). Throws on malformed chunks.
     */
    static restore(chunks: Uint8Array[], o?: {
        levels?: number;
        leaves?: number;
    }): VaultTreeCache;
}
