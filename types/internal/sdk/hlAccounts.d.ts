/**
 * One-time Hyperliquid accounts for variant A (docs/TRADING-A.md): derivation, rotation, recovery from the seed, and
 * "close everything and hand back to the money path".
 *
 * Account #i is `perpsAccount(keys, i)` (perpsFunding.ts, PERPS_DOMAINS.account): a secp256k1 key derived from the
 * spending key, recoverable from the seed and never linked to the user's public wallet. It is the SAME derivation the
 * money path (vault -> HyperCore account -> vault) funds and returns from, so funding and trading always meet on the
 * same account (test: hlAccounts default derive === perpsAccount).
 *
 * Rotation: 'perSession' = one account for all trades until the session ends; 'perPosition' = a fresh account for each
 * new position (strongest unlinkability, one funding + one return per position). Indexes are handed out in order,
 * so a restored wallet finds every used account by scanning until `gapLimit` unused indexes in a row.
 */
import type { Address } from 'viem';
import type { PrivateKeyAccount } from 'viem/accounts';
import type { SottoKeys } from './keys.js';
import { HyperliquidClient } from './hyperliquid.js';
import { HlTrader, type HlAccountSummary, type PlacedOrder } from './hlTrading.js';
export type RotationMode = 'perSession' | 'perPosition';
export type DeriveHlAccount = (keys: SottoKeys, index: number) => PrivateKeyAccount;
export interface HlAccountRecord {
    index: number;
    address: Address;
    purpose: 'session' | 'position';
    /** e.g. the coin of a per-position account */
    label?: string;
    /** HIP-3 dexes the account used (reads query only these + the main dex) */
    dexes: string[];
    openedAt: number;
    /** open -> closing (closeAndReturn running) -> returned (money path took the funds back) */
    state: 'open' | 'closing' | 'returned';
    returnedAt?: number;
}
export interface HlAccountBookState {
    version: 1;
    mode: RotationMode;
    nextIndex: number;
    accounts: HlAccountRecord[];
}
/**
 * The wallet's list of one-time trading accounts. Plain JSON state (toJSON / constructor) for the wallet's encrypted
 * store; contains addresses and indexes only, never keys (keys are re-derived from the seed).
 */
export declare class HlAccountBook {
    private readonly keys;
    private readonly derive;
    private s;
    constructor(keys: SottoKeys, state?: Partial<HlAccountBookState>, derive?: DeriveHlAccount);
    get mode(): RotationMode;
    set mode(m: RotationMode);
    account(index: number): PrivateKeyAccount;
    record(index: number): HlAccountRecord | undefined;
    /** accounts not yet returned to the vault */
    open(): HlAccountRecord[];
    all(): HlAccountRecord[];
    /**
     * Never hand out an index below `index` again: the indexes before it are in use elsewhere (e.g. by another install
     * of the same seed, found on Hyperliquid before funding a "new" account; privacy audit #1).
     */
    skipTo(index: number): void;
    /** a brand-new account at the next index (the money path funds it next) */
    allocate(purpose: HlAccountRecord['purpose'], label?: string, now?: number): {
        record: HlAccountRecord;
        account: PrivateKeyAccount;
    };
    /**
     * The account a new trade should use. perSession: the open session account (or a new one); perPosition: always a
     * new one unless `reuse` names an open account (adding to / closing an existing position stays on its account).
     */
    forTrade(o?: {
        label?: string;
        reuse?: number;
    }): {
        record: HlAccountRecord;
        account: PrivateKeyAccount;
        isNew: boolean;
    };
    /** remember the HIP-3 dexes a trader used (call after trading; HlTrader.dexes) */
    noteDexes(index: number, dexes: Iterable<string>): void;
    markClosing(index: number): void;
    markReturned(index: number, now?: number): void;
    /** back to 'open' (e.g. a failed return; the account still holds funds) */
    reopen(index: number): void;
    toJSON(): HlAccountBookState;
    /**
     * Rebuild the book from the seed alone: scan indexes from `start` until `gapLimit` unused ones in a row. "Used" =
     * Hyperliquid has a ledger entry (deposit, transfer, withdrawal) for the address. Recovered accounts that still hold
     * funds are 'open', empty ones 'returned'. Costs ~20 request weight per index (Hyperliquid's IP budget is 1200/min).
     */
    static recover(client: HyperliquidClient, keys: SottoKeys, o?: {
        gapLimit?: number;
        start?: number;
        mode?: RotationMode;
        derive?: DeriveHlAccount;
        now?: number;
    }): Promise<HlAccountBook>;
}
/**
 * What the money path implements (other worktree): take the USDC of one-time account #index back into the vault.
 * Called after closeEverything left the account flat with all USDC in `balance`. The account key signs the
 * Hyperliquid side (usdSend / withdraw3 / spotSend), so the hook gets the account itself.
 */
export interface MoneyPathHook {
    returnToVault(a: {
        index: number;
        account: PrivateKeyAccount;
        address: Address;
        /** where closeEverything consolidated the USDC */
        balance: 'perp' | 'spot';
        /** withdrawable USDC in that balance (decimal string) */
        usdc: string;
    }): Promise<unknown>;
}
export interface CloseReport {
    cancelled: number;
    closed: {
        coin: string;
        result: PlacedOrder | {
            error: string;
        };
    }[];
    sold: {
        coin: string;
        result: PlacedOrder | {
            error: string;
        };
    }[];
    /** positions / balances left (below the $10 minimum or failed) */
    leftovers: {
        coin: string;
        size: number;
        usdValue: number;
        reason: string;
    }[];
    moved: string[];
    /** final state */
    summary: HlAccountSummary;
    /** USDC in the consolidation balance after everything */
    usdc: number;
    flat: boolean;
}
export interface CloseOptions {
    /** where to gather the USDC for the money path, default 'perp' (usdSend / withdraw3 spend the perp balance) */
    consolidateTo?: 'perp' | 'spot';
    slippage?: number;
    /** rounds of close attempts (IOC orders can fill partially), default 3 */
    rounds?: number;
}
/**
 * Cancel all orders, close all perp positions (reduce-only IOC), sell spot tokens to USDC, pull HIP-3 dex collateral
 * back to the main perp balance and gather all USDC in one balance. Leaves dust it cannot trade (Hyperliquid's $10
 * minimum) and reports it. Never transfers anything out of the account.
 */
export declare function closeEverything(t: HlTrader, o?: CloseOptions): Promise<CloseReport>;
/**
 * closeEverything, then hand the account to the money path (only when flat). Updates the book: closing -> returned,
 * or back to open when anything fails (the account still holds funds and stays recoverable).
 */
export declare function closeAndReturn(t: HlTrader, hook: MoneyPathHook, o: CloseOptions & {
    book?: HlAccountBook;
    index: number;
}): Promise<CloseReport & {
    returned?: unknown;
}>;
