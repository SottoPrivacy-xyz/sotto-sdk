/**
 * Pre-proved trade tickets (docs/TICKETS.md).
 *
 * A ticket is a vault swap proved in the background for a STANDARD size (0.1 / 0.5 / 1 / 5 WHYPE). Its proof binds
 * extData.adapterData = abi.encode(Ticket): the output note key + blinding, an expiry, optionally the only token it
 * may buy, and a one-time secp256k1 ORDER KEY. At click time the wallet only signs a TicketOrder (EIP-712) with that
 * key and posts {proof, extData, order, signature} to a relayer, which calls TicketSwapAdapter.execute.
 *
 *   const t = ticketKeysFromNonce(keys, randomTicketNonce())          // order key + output note secrets of a new ticket
 *   const adapterData = encodeTicketData({ orderSigner: t.orderSigner, notePubkey: t.notePubkey, blinding: t.blinding,
 *                                          tokenOut: ZERO_ADDRESS, expiry: quantizeExpiry(nowSec) })
 *   const tx = await buildVaultTransaction({ ...buyTicketTx(...), artifacts })     // background, seconds
 *   // click:
 *   const order = buildTicketOrder({ ticket: ticketIdOf(adapterData), exec, tokenOut, minOut, encryptedOutput, nowSec })
 *   const signature = await signTicketOrder(t.orderKey, ticketDomain(chainId, adapter), order)  // ~2 ms
 *
 * Everything here is pure (no network) except signTicketOrder (async signing, still local).
 * NEEDS THE MERGED PROVER for end-to-end: buyTicketTx/sellTicketTx return arguments for the CURRENT Groth16
 * buildVaultTransaction; after the Noir/UltraHonk merge only that call (and the Proof type) changes.
 */
import { type Address, type Hex } from 'viem';
import type { SottoKeys } from './keys.js';
import { Note } from './note.js';
import { type VaultExtData, type VaultProofArgs } from './vaultTx.js';
/** Standard buy sizes in WHYPE wei: 0.1, 0.5, 1, 5. Few sizes = big anonymity sets per size. */
export declare const TICKET_SIZES: readonly [bigint, bigint, bigint, bigint];
/** Default number of ready buy tickets per size (bounded by balance, see planTicketInventory) */
export declare const DEFAULT_TICKETS_PER_SIZE: Record<string, number>;
/** Sell tickets proved right after a buy lands: 100% and 50% of the position (basis points) */
export declare const SELL_FRACTIONS_BPS: readonly [10000, 5000];
export declare const TICKET_DEFAULTS: {
    /** root history window of the vault: SottoVault.rootHistorySize, 4096 in every deploy script (the desk reads the
     *  real value from the chain; this is only the fallback) */
    readonly rootWindow: 4096;
    /** re-prove in the background once this share of the window is used */
    readonly refreshAtShare: 0.6;
    /** never submit a ticket with fewer roots of headroom than this (roots created during the ~1 s of execution) */
    readonly safetyRoots: 40;
    /** ticket lifetime (proof-bound expiry) and its quantization bucket */
    readonly ttlSec: number;
    readonly expiryBucketSec: number;
    /** re-prove when the ticket expires within this time */
    readonly refreshBeforeExpirySec: number;
    /**
     * order deadline. Short (a failed order should die soon: the ticket is held until it passes, ticketDesk holdUntil),
     * but with room for inclusion: relayers refuse an order with less than 30 s left (services/relayer, review-2 M-4),
     * and it matches the 120 s router deadline the desk puts in the swap calldata.
     */
    readonly orderTtlSec: 120;
    /**
     * a ticket whose relayed order reverted on-chain rests this long (the relayer refuses its notes for 15 min after a
     * first revert, NOTES_COOLDOWN; a refusal names the exact time). The next attempt re-quotes.
     */
    readonly revertCooldownSec: number;
    /** at most this share of the private WHYPE balance is pre-split into ticket notes */
    readonly maxReserveBps: 6000;
    /** ticket notes may carry at most size/10 of extra value (returned as change in the proof) */
    readonly maxChangeShareBps: 1000;
    /** significant digits kept in sell amounts (an exact "sell 100%" amount links the sell to its buy) */
    readonly sellSigDigits: 3;
};
/**
 * Deterministic secp256k1 key `index` under `tag`, from the Sotto spending key:
 *   k = keccak256(utf8(tag) || spendingKey (32 bytes BE) || index (4 bytes BE)) mod (n-1) + 1
 * One-way: a leaked derived key reveals neither the spending key nor other indexes.
 */
export declare function deriveSecp256k1Key(keys: SottoKeys, tag: string, index: number): Hex;
/**
 * LEGACY (v1) keys of ticket `index`. v1 numbered tickets with a device-local counter starting at 0, so a second
 * install of the same seed (or a lost store) re-derived the same order key, note key and blinding, which publicly
 * linked two trades (privacy audit #1). Kept only to read old store records; new tickets use `newTicketKeys`.
 */
export declare function ticketKeys(keys: SottoKeys, index: number): {
    index: number;
    orderKey: `0x${string}`;
    orderSigner: `0x${string}`;
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
};
/** A fresh random ticket nonce (CSPRNG, 32 bytes): never a counter, so two installs never pick the same one */
export declare const randomTicketNonce: () => Hex;
/**
 * Output note secrets of the ticket whose order signer is `orderSigner` (v2). Deterministic from the seed and the
 * order signer, which becomes public in the ticket's adapterData once it is executed: a restored wallet re-finds its
 * ticket outputs from public data alone (`recognizeTicket`), without knowing the random nonce.
 */
export declare function ticketOutputSecrets(keys: SottoKeys, orderSigner: Address): {
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
};
/**
 * Everything a v2 ticket needs, from the seed and its random 32-byte `nonce` (privacy audit #1):
 *   orderKey = keccak256(utf8(ticketOrderKeyV2) || spendingKey || nonce) mod (n-1) + 1
 *   keyIndex, blinding = ticketOutputSecrets(keys, address(orderKey))
 * `index` is -1 (no counter). The nonce lives only in the encrypted ticket store; it is needed to sign the order of
 * an unexecuted ticket (a lost store just means re-proving: its input notes stay spendable).
 */
export declare function ticketKeysFromNonce(keys: SottoKeys, nonce: Hex): {
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
    index: number;
    nonce: `0x${string}`;
    orderKey: `0x${string}`;
    orderSigner: `0x${string}`;
};
/** keys of a stored ticket record: v2 (nonce) or legacy v1 (index) */
export declare const ticketKeysOf: (keys: SottoKeys, t: {
    index: number;
    nonce?: Hex;
}) => {
    index: number;
    orderKey: `0x${string}`;
    orderSigner: `0x${string}`;
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
};
/**
 * Seed recovery of ticket outputs: given the adapterData of an executed ticket (public: TicketSwapAdapter.execute
 * calldata), is it one of ours? Returns the output note's key index + blinding (its amount is the public Shielded /
 * TicketSwap amountOut) or null. Cost: one keccak per executed ticket on chain, from public data only. Normally the
 * output is found anyway by trial decryption of the order's encryptedOutput; this is the fallback.
 */
export declare function recognizeTicket(keys: SottoKeys, adapterData: Hex): {
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
} | null;
export interface TicketData {
    orderSigner: Address;
    notePubkey: bigint;
    blinding: bigint;
    /** ZERO_ADDRESS = any vault-allowed token (buy); sell tickets fix WHYPE */
    tokenOut: Address;
    /** unix seconds */
    expiry: bigint;
}
export declare const TICKET_DATA_ABI: readonly [{
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "orderSigner";
        readonly type: "address";
    }, {
        readonly name: "notePubkey";
        readonly type: "uint256";
    }, {
        readonly name: "blinding";
        readonly type: "uint256";
    }, {
        readonly name: "tokenOut";
        readonly type: "address";
    }, {
        readonly name: "expiry";
        readonly type: "uint64";
    }];
}];
export declare const encodeTicketData: (t: TicketData) => Hex;
export declare function decodeTicketData(data: Hex): TicketData;
/** Ticket id = keccak256(extData.adapterData), what TicketSwapAdapter compares order.ticket with */
export declare const ticketIdOf: (adapterData: Hex) => Hex;
/** Expiry rounded UP to a bucket, so all tickets proved in the same bucket carry the same expiry (no timing leak) */
export declare function quantizeExpiry(nowSec: number, ttlSec?: number, bucketSec?: number): bigint;
export interface TicketOrder {
    ticket: Hex;
    executor: Address;
    target: Address;
    callData: Hex;
    nativeIn: boolean;
    nativeOut: boolean;
    usePermit2: boolean;
    tokenOut: Address;
    minOut: bigint;
    deadline: bigint;
    encryptedOutput: Hex;
    mid: Address;
    target2: Address;
    callData2: Hex;
    amountOffset2: bigint;
    usePermit2Leg2: boolean;
}
export declare const TICKET_ORDER_TYPES: {
    readonly TicketOrder: readonly [{
        readonly name: "ticket";
        readonly type: "bytes32";
    }, {
        readonly name: "executor";
        readonly type: "address";
    }, {
        readonly name: "target";
        readonly type: "address";
    }, {
        readonly name: "callData";
        readonly type: "bytes";
    }, {
        readonly name: "nativeIn";
        readonly type: "bool";
    }, {
        readonly name: "nativeOut";
        readonly type: "bool";
    }, {
        readonly name: "usePermit2";
        readonly type: "bool";
    }, {
        readonly name: "tokenOut";
        readonly type: "address";
    }, {
        readonly name: "minOut";
        readonly type: "uint256";
    }, {
        readonly name: "deadline";
        readonly type: "uint64";
    }, {
        readonly name: "encryptedOutput";
        readonly type: "bytes";
    }, {
        readonly name: "mid";
        readonly type: "address";
    }, {
        readonly name: "target2";
        readonly type: "address";
    }, {
        readonly name: "callData2";
        readonly type: "bytes";
    }, {
        readonly name: "amountOffset2";
        readonly type: "uint256";
    }, {
        readonly name: "usePermit2Leg2";
        readonly type: "bool";
    }];
};
export declare const ticketDomain: (chainId: number, adapter: Address) => {
    readonly name: "sotto ticket";
    readonly version: "1";
    readonly chainId: number;
    readonly verifyingContract: `0x${string}`;
};
export type TicketDomain = ReturnType<typeof ticketDomain>;
export declare const hashTicketOrder: (domain: TicketDomain, order: TicketOrder) => Hex;
export declare const signTicketOrder: (orderKey: Hex, domain: TicketDomain, order: TicketOrder) => Promise<Hex>;
export declare const recoverTicketOrderSigner: (domain: TicketDomain, order: TicketOrder, signature: Hex) => Promise<Address>;
/** Route execution as produced by uniswap.ts `route.build()` / kyber.ts `kyberBuild()` */
export interface TicketExecution {
    target: Address;
    callData: Hex;
    nativeIn: boolean;
    nativeOut: boolean;
    usePermit2: boolean;
    /** two-leg orders only (uniswap.ts RouteExecution) */
    mid?: Address;
    target2?: Address;
    callData2?: Hex;
    amountOffset2?: bigint;
    usePermit2Leg2?: boolean;
}
export declare function buildTicketOrder(o: {
    ticket: Hex;
    exec: TicketExecution;
    tokenOut: Address;
    minOut: bigint;
    encryptedOutput: Hex;
    nowSec: number;
    ttlSec?: number;
    executor?: Address;
}): TicketOrder;
/** Output note ciphertext for a ticket (asset known only at click time; the amount comes from the Shielded event) */
export declare function ticketOutputCiphertext(keys: SottoKeys, t: {
    keyIndex: number;
    blinding: bigint;
}, tokenOut: Address): Hex;
export declare const minOutFromQuote: (quoteOut: bigint, slippageBps: number) => bigint;
export declare const ticketAdapterAbi: readonly [{
    readonly name: "execute";
    readonly type: "function";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "bytes";
            readonly name: "proof";
        }, {
            readonly type: "bytes32";
            readonly name: "root";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "inputNullifiers";
        }, {
            readonly type: "bytes32[3]";
            readonly name: "outputCommitments";
        }, {
            readonly type: "uint256";
            readonly name: "publicAmount";
        }, {
            readonly type: "bytes32";
            readonly name: "extDataHash";
        }];
        readonly name: "p";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "address";
            readonly name: "recipient";
        }, {
            readonly type: "int256";
            readonly name: "extAmount";
        }, {
            readonly type: "address";
            readonly name: "token";
        }, {
            readonly type: "address";
            readonly name: "relayer";
        }, {
            readonly type: "uint256";
            readonly name: "fee";
        }, {
            readonly type: "address";
            readonly name: "gasToken";
        }, {
            readonly type: "uint256";
            readonly name: "gasFee";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput1";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput2";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedGasOutput";
        }, {
            readonly type: "bytes";
            readonly name: "adapterData";
        }];
        readonly name: "e";
    }, {
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "bytes32";
            readonly name: "ticket";
        }, {
            readonly type: "address";
            readonly name: "executor";
        }, {
            readonly type: "address";
            readonly name: "target";
        }, {
            readonly type: "bytes";
            readonly name: "callData";
        }, {
            readonly type: "bool";
            readonly name: "nativeIn";
        }, {
            readonly type: "bool";
            readonly name: "nativeOut";
        }, {
            readonly type: "bool";
            readonly name: "usePermit2";
        }, {
            readonly type: "address";
            readonly name: "tokenOut";
        }, {
            readonly type: "uint256";
            readonly name: "minOut";
        }, {
            readonly type: "uint64";
            readonly name: "deadline";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput";
        }, {
            readonly type: "address";
            readonly name: "mid";
        }, {
            readonly type: "address";
            readonly name: "target2";
        }, {
            readonly type: "bytes";
            readonly name: "callData2";
        }, {
            readonly type: "uint256";
            readonly name: "amountOffset2";
        }, {
            readonly type: "bool";
            readonly name: "usePermit2Leg2";
        }];
        readonly name: "o";
    }, {
        readonly type: "bytes";
        readonly name: "sig";
    }];
    readonly outputs: readonly [{
        readonly type: "uint256";
    }];
}, {
    readonly name: "hashOrder";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly type: "bytes32";
            readonly name: "ticket";
        }, {
            readonly type: "address";
            readonly name: "executor";
        }, {
            readonly type: "address";
            readonly name: "target";
        }, {
            readonly type: "bytes";
            readonly name: "callData";
        }, {
            readonly type: "bool";
            readonly name: "nativeIn";
        }, {
            readonly type: "bool";
            readonly name: "nativeOut";
        }, {
            readonly type: "bool";
            readonly name: "usePermit2";
        }, {
            readonly type: "address";
            readonly name: "tokenOut";
        }, {
            readonly type: "uint256";
            readonly name: "minOut";
        }, {
            readonly type: "uint64";
            readonly name: "deadline";
        }, {
            readonly type: "bytes";
            readonly name: "encryptedOutput";
        }, {
            readonly type: "address";
            readonly name: "mid";
        }, {
            readonly type: "address";
            readonly name: "target2";
        }, {
            readonly type: "bytes";
            readonly name: "callData2";
        }, {
            readonly type: "uint256";
            readonly name: "amountOffset2";
        }, {
            readonly type: "bool";
            readonly name: "usePermit2Leg2";
        }];
        readonly name: "o";
    }];
    readonly outputs: readonly [{
        readonly type: "bytes32";
    }];
}, {
    readonly name: "domainSeparator";
    readonly type: "function";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bytes32";
    }];
}, {
    readonly name: "TicketSwap";
    readonly type: "event";
    readonly inputs: readonly [{
        readonly type: "bytes32";
        readonly name: "ticket";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "tokenIn";
        readonly indexed: true;
    }, {
        readonly type: "address";
        readonly name: "tokenOut";
        readonly indexed: true;
    }, {
        readonly type: "uint256";
        readonly name: "amountIn";
    }, {
        readonly type: "uint256";
        readonly name: "amountOut";
    }, {
        readonly type: "uint256";
        readonly name: "fee";
    }];
}];
/** Calldata of TicketSwapAdapter.execute (what the relayer sends) */
export declare const encodeTicketExecute: (args: VaultProofArgs, extData: VaultExtData, order: TicketOrder, signature: Hex) => Hex;
/**
 * Arguments for buildVaultTransaction of a BUY ticket: one WHYPE note of size+fee (+ small change) unshields `size`
 * to the adapter. The fee comes from the main note (the token is public anyway), so no gas note is consumed.
 * `relayer` = the adapter address makes an "open" ticket any relayer can execute.
 */
export declare function buyTicketTx(o: {
    keys: SottoKeys;
    whype: Address;
    adapter: Address;
    input: Note;
    size: bigint;
    fee: bigint;
    relayer: Address;
    adapterData: Hex;
}): {
    token: `0x${string}`;
    inputs: Note[];
    outputs: Note[];
    fee: bigint;
    recipient: `0x${string}`;
    relayer: `0x${string}`;
    adapterData: `0x${string}`;
    owner: SottoKeys;
};
/**
 * Arguments for buildVaultTransaction of a SELL ticket: `amount` of the position note unshields to the adapter,
 * the rest stays as change; the relayer is paid from a WHYPE gas note (several sell tickets of one position may
 * share it, they are mutually exclusive through the position's nullifier anyway).
 */
export declare function sellTicketTx(o: {
    keys: SottoKeys;
    token: Address;
    adapter: Address;
    position: Note;
    amount: bigint;
    gasNote: Note;
    gasFee: bigint;
    relayer: Address;
    adapterData: Hex;
}): {
    token: `0x${string}`;
    inputs: Note[];
    outputs: Note[];
    gasInput: Note;
    gasFee: bigint;
    owner: SottoKeys;
    recipient: `0x${string}`;
    relayer: `0x${string}`;
    adapterData: `0x${string}`;
};
export type TicketKind = 'buy' | 'sell';
export type TicketStatus = 'ready' | 'submitted' | 'used' | 'dead';
export type TicketHealth = 'ok' | 'refresh' | 'stale' | 'expired' | 'spent';
/** What the wallet stores per ticket (encrypted, client side only) */
export interface TicketRecord {
    id: Hex;
    index: number;
    /** v2: random 32-byte nonce the order key derives from (ticketKeysFromNonce). Records without one are legacy. */
    nonce?: Hex;
    kind: TicketKind;
    tokenIn: Address;
    amount: bigint;
    sellFractionBps?: number;
    positionCommitment?: Hex;
    inputCommitments: Hex[];
    inputNullifiers: Hex[];
    /** vault.nextIndex of the tree the proof was built on */
    rootNextIndex: number;
    /**
     * vault.rootSeq(root) of the proof's root: the vault keeps the last `rootHistorySize` roots, counted by
     * vault.rootCount (one root per transaction or shield, whatever its leaf count). Preferred over rootNextIndex.
     */
    rootSeq?: number;
    /** unix ms: do not use before this (an order for this ticket was signed and may still be live until its deadline) */
    holdUntil?: number;
    /**
     * unix ms: the last order failed (reverted on-chain, or the relayer refused the notes: NOTES_COOLDOWN); the ticket
     * is not offered before this, and the next attempt re-quotes (never reuses the failed route)
     */
    coolingUntil?: number;
    expiry: bigint;
    status: TicketStatus;
    args: VaultProofArgs;
    extData: VaultExtData;
}
export interface ChainView {
    nextIndex: number;
    /** vault.rootCount (exact root age for tickets that recorded rootSeq) */
    rootCount?: number;
    nowSec: number;
    spentNullifiers?: ReadonlySet<string>;
}
export interface TicketPolicy {
    rootWindow: number;
    refreshAtShare: number;
    safetyRoots: number;
    refreshBeforeExpirySec: number;
}
/**
 * Roots created since the ticket was proved, estimated from leaves: a pair insert adds 2 leaves per root, a vault
 * transaction 4, so (leaves / 2) never underestimates the age. Use rootAgeOf when rootSeq / rootCount are known.
 */
export declare const rootAge: (t: Pick<TicketRecord, "rootNextIndex">, nextIndex: number) => number;
/** Exact root age (vault.rootCount - rootSeq of the proof's root) when both are known, else the leaf estimate */
export declare const rootAgeOf: (t: Pick<TicketRecord, "rootNextIndex" | "rootSeq">, v: Pick<ChainView, "nextIndex" | "rootCount">) => number;
export declare function ticketHealth(t: TicketRecord, v: ChainView, p?: Partial<TicketPolicy>): TicketHealth;
/** Roots left before the vault forgets the ticket's root (what a "fresh enough" check at click time compares) */
export declare const rootsLeft: (t: TicketRecord, nextIndex: number, rootWindow?: number) => number;
/**
 * Ticket to use for a click: a ready ticket of that kind and amount whose health is ok or refresh. Picks the one
 * with the fewest roots left (uses up old tickets first; fresh ones stay in stock).
 */
export declare function selectTicket(tickets: TicketRecord[], want: {
    kind: TicketKind;
    amount?: bigint;
    positionCommitment?: Hex;
    sellFractionBps?: number;
}, v: ChainView, p?: Partial<TicketPolicy>): TicketRecord | null;
/** After any spend (ticket used, or the note spent normally): every ticket sharing an input note is dead */
export declare function markSpent(tickets: TicketRecord[], spentCommitments: Iterable<string>): TicketRecord[];
/** Notes reserved by ready tickets: the normal spend picker should prefer every other note */
export declare const reservedCommitments: (tickets: TicketRecord[]) => Set<string>;
/**
 * Note order for a normal spend: notes not backing a ticket first, then ticket notes (spending one is allowed,
 * it only kills its ticket, which planTicketInventory re-provisions).
 */
export declare function spendOrder<N extends {
    commitment: bigint;
}>(notes: N[], tickets: TicketRecord[]): N[];
/** upper bound of a ticket's relayer fee used to recognise ticket-sized notes without asking for the fee (0.01 WHYPE) */
export declare const TICKET_FEE_BOUND: bigint;
/**
 * Whether a WHYPE note of `amount` looks like a note that backs (or will back) a buy ticket: exactly a ticket size,
 * or what planTicketInventory proves a ticket on / splits off for one (size + fee, with at most size/10 of change).
 * Used to steer ordinary spends away from such notes when another note fits, also for notes another device of the
 * same seed split off (its reservation lives in that device's store only): no network, no record needed.
 */
export declare function ticketSizedNote(amount: bigint, sizes?: readonly bigint[], feeBound?: bigint): boolean;
export interface FreeNote {
    commitment: Hex;
    amount: bigint;
}
export type InventoryAction = {
    type: 'drop';
    id: Hex;
    reason: TicketHealth;
} | {
    type: 'reprove';
    id: Hex;
    reason: 'refresh' | 'stale';
} | {
    type: 'prove';
    size: bigint;
    note: Hex;
} | {
    type: 'split';
    note: Hex;
    outputs: bigint[];
};
/**
 * Background inventory plan for BUY tickets. Inputs: current tickets, the wallet's WHYPE notes that are not
 * reserved, the ticket fee per size (relayer's ticket fee table) and targets. Returns actions; the wallet runs them
 * (one proof at a time, idle CPU) and plans again when notes change.
 *  - expired / spent tickets are dropped; stale or due tickets are re-proved on the SAME note (new root)
 *  - a free note of exactly size+fee (up to size/10 change) becomes a new ticket
 *  - otherwise the largest free note is split by a private transfer into two ticket notes (or one + change)
 *  - never more than maxReserveBps of the WHYPE balance in tickets, and `keepFreeNotes` notes stay untouched (gas)
 */
export declare function planTicketInventory(o: {
    tickets: TicketRecord[];
    freeWhype: FreeNote[];
    feeOf: (size: bigint) => bigint;
    view: ChainView;
    targets?: Record<string, number>;
    sizes?: readonly bigint[];
    maxReserveBps?: number;
    maxChangeShareBps?: number;
    keepFreeNotes?: number;
    policy?: Partial<TicketPolicy>;
}): InventoryAction[];
/** Round DOWN to `digits` significant digits (12_345_678 -> 12_300_000): sell amounts that do not repeat the buy */
export declare function roundDownSignificant(x: bigint, digits?: number): bigint;
/**
 * Sell tickets to prove after a buy lands (100% and 50% by default), amounts rounded so they do not equal the buy.
 * `round` picks the rounded amount: default floor to `sigDigits`; the desk passes `roundExitAmount` (privacy.ts), a
 * random pick among nearby round values, because a fixed floor3 of a public buy amount can be predicted and matched.
 */
export declare function planSellTickets(positionAmount: bigint, fractionsBps?: readonly number[], sigDigits?: number, round?: (x: bigint) => bigint): {
    fractionBps: number;
    amount: bigint;
    change: bigint;
}[];
/**
 * Root-age privacy rule (docs/TICKETS.md section 5): a ticket proved on a root created right after one of its input
 * notes links the two (e.g. a sell ticket proved right after its buy). Prove only once at least `minInserts` vault
 * inserts happened after the newest input leaf (each insert = 2 leaves); add a random delay on top (UI side).
 */
export declare function readyToProve(inputLeafIndexes: number[], nextIndex: number, minInserts?: number, leavesPerInsert?: number): boolean;
/** Gas notes the wallet should hold: one per open position with sell tickets, plus `free` for normal transfers */
export declare const gasNotesNeeded: (openPositions: number, free?: number) => number;
/** XChaCha20-Poly1305 with a key derived from the spending key (`tag` from DOMAINS). Output: nonce(24) || ct, hex. */
export declare function encryptStore(keys: SottoKeys, tag: string, value: unknown): Hex;
export declare function decryptStore<T>(keys: SottoKeys, tag: string, blob: Hex): T;
export declare const encryptTicketStore: (keys: SottoKeys, tickets: TicketRecord[]) => `0x${string}`;
export declare const decryptTicketStore: (keys: SottoKeys, blob: Hex) => TicketRecord[];
