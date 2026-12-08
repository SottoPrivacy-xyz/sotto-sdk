import { SottoKeys, ShieldedAddress } from './keys.js';
/** vault note commitment, as in the circuit and SottoVault._commitment */
export declare const vaultCommitment: (amount: bigint, pubkey: bigint, blinding: bigint, asset: bigint) => bigint;
/**
 * A UTXO note (Tornado Nova model).
 *  - v1 per-token pools: commitment = Poseidon(amount, pubkey, blinding), nullifier = Poseidon(c, i, Poseidon(k, c, i))
 *  - multi-asset vault (`asset` = token address as a number), hashed with Poseidon2 (P2) like the UltraHonk circuit:
 *    commitment = P2(amount, pubkey, P2(blinding, asset)), nullifier = P2(c, i, P2(k, c, i))
 * pubkey = Poseidon(privkey) in both, so shielded addresses are the same for v1 and the vault.
 * Owned notes carry the keys so nullifiers can be computed; notes for others carry only the address.
 */
export declare class Note {
    amount: bigint;
    blinding: bigint;
    pubkey: bigint;
    keyIndex: number;
    index: number | null;
    /** vault notes only: the token address as a field element; undefined for v1 pool notes */
    asset?: bigint;
    owner?: SottoKeys;
    recipient?: ShieldedAddress;
    constructor(opts?: {
        amount?: bigint;
        blinding?: bigint;
        owner?: SottoKeys;
        recipient?: ShieldedAddress;
        keyIndex?: number;
        index?: number | null;
        asset?: bigint | string;
    });
    private _dummyPriv?;
    get privkey(): bigint;
    /**
     * commitment / nullifier are remembered for the fields they were computed from (a wallet asks for them of every note
     * on every sync; each is 2-3 Poseidon hashes of ~0.3 ms in JS). Any field change computes them again.
     */
    private memoKey;
    get commitment(): bigint;
    get nullifier(): bigint;
    /** true for a note to someone else: it is always hybrid (x25519 + ML-KEM-768), never x25519 alone */
    get needsHybrid(): boolean;
    /**
     * plaintext: version(1) | amount(31) | blinding(31) | keyIndex(4) [| asset(20) for vault notes]
     * Kind and length (encryption.ts), the same for every output of a transaction:
     *  - `long` (default: UNIFORM_NOTES, or a note to someone else; vaultTx / transaction decide it per transaction):
     *    1224 bytes for a vault note. A note to someone else is hybrid; an own note is a long self-note (symmetric) when
     *    self-note writes are on, else hybrid to the owner's own keys; a dummy is hybrid noise.
     *  - `long: false` (only with UNIFORM_NOTES off, in a transaction that pays nobody): 159 bytes, own notes as
     *    self-notes (or x25519 to the owner), dummies as x25519 noise.
     */
    encrypt(o?: {
        long?: boolean;
    }): `0x${string}`;
    /** token address of a vault note */
    get token(): `0x${string}` | undefined;
    /**
     * Try to decrypt an on-chain encrypted output with our keys (any kind, see encryption.ts
     * NOTE_FORMATS). Verifies it matches the commitment.
     * `shieldAmount`: for proofless shields (swap outputs) the encrypted amount is a placeholder because the amount is
     * only known on execution; the real amount is public in the pool's Shielded event and served by the indexer.
     */
    static tryDecrypt(keys: SottoKeys, data: string, commitment: bigint, index: number, shieldAmount?: bigint): Note | null;
}
