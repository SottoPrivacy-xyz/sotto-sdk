/**
 * "Fast" mode: pre-funded one-time session addresses for launch-block sniping (docs/TICKETS.md, "Fast mode").
 *
 * The wallet keeps 2-3 session addresses funded FROM THE VAULT hours in advance, at random times, in standard
 * amounts (withdrawn as native HYPE through SessionFundingAdapter, so the address can pay gas immediately).
 * Trading from a session is a normal signed transaction: no proof, ~0.2-0.3 s to inclusion. One session = one
 * token. When the session ends everything goes back INTO THE VAULT (proofless shield), never to the user's public
 * wallet, and the address is never used again.
 *
 * Privacy is weaker than the vault (a session is one public address with a visible history), see the comparison
 * table in docs/TICKETS.md. Everything here is pure: derivation, scheduling, warnings and sweep planning. The wallet
 * executes the resulting steps with viem using the derived private key.
 */
import { type Address, type Hex } from 'viem';
import type { SottoKeys } from './keys.js';
export declare const SESSION_DEFAULTS: {
    /** funded-or-planned sessions the wallet keeps */
    readonly poolSize: 3;
    /** standard funding amounts, native HYPE wei: 1, 2, 5 */
    readonly amounts: readonly bigint[];
    /** funding happens at a random time in [now + min, now + max] */
    readonly fundDelayMinSec: 3600;
    readonly fundDelayMaxSec: number;
    /** two fundings are at least this far apart (no burst of withdrawals from one user) */
    readonly minSpacingSec: number;
    /** a session is not used before it is this old (funding time and trade time must not line up) */
    readonly minAgeSec: number;
    /** no funding within this distance of the user's own public vault deposits / withdrawals */
    readonly quietWindowSec: number;
    /** warnings */
    readonly longSessionSec: number;
    readonly veryLongSessionSec: number;
    readonly manyTrades: 6;
    /** a funded session that was never used is swept back after this time (and a new one is planned) */
    readonly maxIdleSec: number;
};
export type SessionConfig = {
    -readonly [K in keyof typeof SESSION_DEFAULTS]: (typeof SESSION_DEFAULTS)[K];
};
export type SessionStatus = 'planned' | 'funding' | 'ready' | 'active' | 'sweeping' | 'closed';
export interface SessionRecord {
    index: number;
    address: Address;
    status: SessionStatus;
    amount: bigint;
    fundAt: number;
    fundedAt?: number;
    token?: Address;
    firstTradeAt?: number;
    lastTradeAt?: number;
    trades: number;
    closedAt?: number;
}
/** uniform [0, 1) */
export type Rng = () => number;
export declare const cryptoRng: Rng;
/** Session `index`: an EVM account derived from the Sotto spending key (NOT from the public EVM key) */
export declare function deriveSessionAccount(keys: SottoKeys, index: number): {
    index: number;
    privateKey: `0x${string}`;
    address: `0x${string}`;
};
/** One-time note key index + blinding for the k-th sweep-back shield of session `index` (re-findable after restore) */
export declare function sweepNoteSecrets(keys: SottoKeys, index: number, k: number): {
    keyIndex: number;
    blinding: bigint;
    notePubkey: bigint;
};
/** Indexes are never reused: a new session always gets a new address */
export declare const nextSessionIndex: (sessions: SessionRecord[]) => number;
/**
 * First session index at or after `from` whose address is not in `usedAddresses` (lower-case). The local store only
 * knows this device's sessions: a second install of the same seed (or a lost store) restarts at 0 and would fund the
 * SAME public session address again (privacy audit #1). Pass the `to` of every SessionFunded event of the
 * SessionFundingAdapter (one getLogs on the adapter with no topic filter: the query names no address). Indexes stay
 * sequential, so `recoveryIndexes` (gap scan) still finds every session after a restore.
 */
export declare function nextUnusedSessionIndex(keys: SottoKeys, from: number, usedAddresses?: ReadonlySet<string>): number;
/** Indexes to check for leftover funds after a restore from the seed (gap limit as in BIP44) */
export declare function recoveryIndexes(highestKnown: number, gap?: number): number[];
/**
 * Plan new sessions to keep `poolSize` sessions planned/funding/ready. Each gets a standard amount (random among
 * the ones the free balance allows) and a random funding time, spaced from other fundings and away from the user's
 * public vault activity (`busyTimesSec`: their own deposits/withdrawals).
 */
export declare function planSessionFunding(o: {
    keys: SottoKeys;
    sessions: SessionRecord[];
    nowSec: number;
    freeBalance: bigint;
    busyTimesSec?: number[];
    rng?: Rng;
    config?: Partial<SessionConfig>;
    /** session addresses already funded on chain (SessionFunded `to`, lower-case): never planned again */
    usedAddresses?: ReadonlySet<string>;
}): SessionRecord[];
/** Planned sessions whose funding time has come */
export declare const dueFundings: (sessions: SessionRecord[], nowSec: number) => SessionRecord[];
/** adapterData of a vault withdrawal through SessionFundingAdapter: native HYPE to the session address */
export declare const sessionFundingAdapterData: (to: Address) => Hex;
/** Withdrawal parameters for a session funding (the wallet spends `amount` WHYPE with recipient = adapter) */
export declare const sessionFundingWithdraw: (s: SessionRecord, adapter: Address) => {
    recipient: `0x${string}`;
    amount: bigint;
    adapterData: `0x${string}`;
};
/**
 * Session for a snipe of at least `minAmount`: a ready session older than minAgeSec. Smallest sufficient amount
 * first (keeps big sessions for big trades), then the oldest.
 */
export declare function pickSession(sessions: SessionRecord[], nowSec: number, minAmount?: bigint, config?: Partial<SessionConfig>): SessionRecord | null;
/** Bind a ready session to its one token (first trade) or record another trade of that same token */
export declare function recordTrade(s: SessionRecord, token: Address, nowSec: number): SessionRecord;
export type SessionWarning = {
    code: 'too-young';
    ageSec: number;
} | {
    code: 'long-session';
    durationSec: number;
    severe: boolean;
} | {
    code: 'many-trades';
    trades: number;
} | {
    code: 'idle-funded';
    idleSec: number;
};
/** Warnings to show while a session is used (the UI shows them; long sessions build a linkable public history) */
export declare function sessionWarnings(s: SessionRecord, nowSec: number, config?: Partial<SessionConfig>): SessionWarning[];
export interface SweepBalance {
    token: Address;
    amount: bigint;
    /** vault.isTokenAllowed(token): can be shielded as is */
    shieldable: boolean;
    /** a route to native HYPE exists (Montra / DEX) */
    sellable: boolean;
}
export interface GasTable {
    sell: bigint;
    wrap: bigint;
    approve: bigint;
    shield: bigint;
}
/** Conservative gas units (shield = Poseidon tree insert on-chain, the dominant cost) */
export declare const DEFAULT_SWEEP_GAS: GasTable;
export type SweepStep = {
    type: 'sell';
    token: Address;
    amount: bigint;
} | {
    type: 'approve';
    token: Address;
    spender: Address;
    amount: bigint;
} | {
    type: 'shield';
    token: Address;
    amount: bigint;
    noteK: number;
} | {
    type: 'wrap';
    amount: bigint;
};
export interface SweepPlan {
    steps: SweepStep[];
    /** native HYPE kept for the gas of the steps (what is left after them is dust that stays on the address) */
    gasReserve: bigint;
    /** balances that cannot go back (neither shieldable nor sellable, or not enough gas) */
    stranded: {
        token: Address | 'native';
        amount: bigint;
        reason: string;
    }[];
    /** true when more steps follow after these ran (sell proceeds are only known afterwards): plan again */
    again: boolean;
}
/**
 * Next sweep steps of a session. Destination is ALWAYS the vault: the plan has no transfer step at all.
 *   1. tokens the vault does not accept are sold to native HYPE first (then plan again: proceeds unknown)
 *   2. vault-accepted tokens are approved (exact) and shielded as they are
 *   3. native HYPE minus the gas of the remaining steps is wrapped, approved and shielded as WHYPE
 * `nextNoteK`: first unused sweep note number of this session (sweepNoteSecrets).
 */
export declare function planSweep(o: {
    native: bigint;
    balances: SweepBalance[];
    whype: Address;
    vault: Address;
    gasPrice: bigint;
    gas?: GasTable;
    marginBps?: number;
    nextNoteK?: number;
}): SweepPlan;
/** A session is finished when nothing but gas dust is left */
export declare const sweepDone: (p: SweepPlan) => boolean;
export declare const encryptSessionStore: (keys: SottoKeys, sessions: SessionRecord[]) => `0x${string}`;
export declare const decryptSessionStore: (keys: SottoKeys, blob: Hex) => SessionRecord[];
