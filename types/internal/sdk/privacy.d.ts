/**
 * Wallet-side privacy policy: standard amounts, random delays and structured privacy warnings.
 *
 * MAX PRIVACY (on by default) applies to money that LEAVES or ENTERS the vault in public: deposits, withdrawals and
 * alias fundings. Those amounts are public on chain, so the wallet
 *   - uses standard denominations (USDC 10 / 50 / 100 / 500 / 1,000 / 5,000 ...): a larger amount is split into
 *     several standard parts and the remainder that cannot be standardized is shown to the user;
 *   - sends withdrawals / fundings (and the later parts of a split deposit) after a random delay inside a window the
 *     user picks (default 1-24 h), never right after the matching deposit. The queue lives on the device only
 *     (see scheduler.ts), never on a server.
 * In-vault swaps (vault -> adapter -> vault) are NEVER delayed or split: their output goes straight back into the
 * vault, so they stay private without it, and trades must be fast.
 *
 * Trade-off: more parts = more transactions = more relayer fees (each withdrawal part pays one relayer fee and the
 * 0.3% protocol fee is proportional, so only the relayer fee multiplies). The plan reports the extra fees.
 */
import { type Address } from 'viem';
export interface DelayWindow {
    /** earliest delay after the request (ms) */
    minMs: number;
    /** latest delay after the request (ms) */
    maxMs: number;
}
export interface PrivacyConfig {
    /** standard amounts + random delays for public deposits / withdrawals / fundings (default true) */
    maxPrivacy: boolean;
    /** token address (any case) -> allowed amounts in raw units. Tokens without an entry are sent as they are. */
    denominations: Record<string, bigint[]>;
    /** random delay window for withdrawals / fundings and later deposit parts */
    delay: DelayWindow;
    /** a withdrawal is never scheduled earlier than this after the user's last deposit of the same token (ms) */
    minAfterDeposit: number;
    /** warn when the vault has fewer public deposits of a token than this */
    minAnonymitySet: number;
    /** warn when a withdrawal is within this window of the user's own deposit of the same token (ms) */
    timingWindowMs: number;
    /** at most this many standard parts per request (the rest is reported as remainder) */
    maxParts: number;
    /**
     * Round public exits (default true; privacy audit #3): the amount of a withdrawal or of a private swap's input is
     * public to the last unit, so an exact amount (a whole swap output, a "rest of balance") links trades by subset sum.
     * With this on, such an amount is rounded DOWN to 3 significant digits, with a random pick among a few nearby round
     * values (`roundExitAmount`); the leftover stays private. Amounts that are already round are kept as they are.
     */
    roundPublicExits: boolean;
}
/**
 * Proposed standard amounts (change them in the config). USDC mirrors cash notes; WHYPE uses the same 1-5 pattern at
 * about the same dollar sizes at a HYPE price in the tens of dollars. Keep the sets small: the fewer distinct amounts,
 * the larger the crowd each one hides in.
 */
export declare function defaultDenominations(tokens: {
    WHYPE?: string;
    USDC?: string;
}): Record<string, bigint[]>;
export declare function defaultPrivacyConfig(tokens?: {
    WHYPE?: string;
    USDC?: string;
}): PrivacyConfig;
/** true when `x` (raw units) has at most `digits` significant digits */
export declare const isRoundAmount: (x: bigint, digits?: number) => boolean;
/**
 * The amount a public exit (withdrawal, swap input) actually uses. Already round (<= 3 significant digits): as is,
 * so the function is idempotent and a previewed amount is never rounded twice. Otherwise one of
 *   floor3(x), floor3(x) - 1 step, floor3(x) - 2 steps   (step = one unit of the 3rd significant digit)
 * and floor2(x) when it is within 3 % of x, picked at random (CSPRNG). Never more than x; what is not used stays as
 * a private note. Example: 1.041564 USDC -> 1.04, 1.03 or 1.02.
 */
export declare function roundExitAmount(x: bigint, rng?: () => number): bigint;
/**
 * Warning when `amount` equals, to the last unit, an amount this wallet already made public (a note it received from
 * a deposit / swap / perps return, or an amount in its local history): anyone can pair the two.
 */
export declare function exactAmountWarning(token: Address, amount: bigint, known: Iterable<bigint>, suggestion?: bigint): PrivacyWarning | null;
export interface StandardSplit {
    /** standard amounts, largest first (empty when the token has no denominations) */
    parts: bigint[];
    /** what cannot be expressed in standard amounts (shown to the user; sent as-is only if they agree) */
    remainder: bigint;
    /** true when the token has a denomination set */
    standardized: boolean;
}
/** greedy split of `amount` into the token's standard amounts */
export declare function splitStandard(cfg: PrivacyConfig, token: string, amount: bigint): StandardSplit;
export declare const isStandardAmount: (cfg: PrivacyConfig, token: string, amount: bigint) => boolean;
/** uniform random delay inside the window, never before `notBefore` (crypto randomness, not Math.random) */
export declare function randomDelayMs(w: DelayWindow, now?: number, notBefore?: number): number;
export type PrivacyWarningCode = 
/** the withdrawal goes to an address that deposited into the vault from this wallet */
'WITHDRAW_TO_DEPOSITOR'
/** the amount equals (within 1%) one of this wallet's own deposits of the same token */
 | 'AMOUNT_MATCHES_DEPOSIT'
/** the withdrawal follows this wallet's own deposit of the same token too closely */
 | 'TIMING_NEAR_DEPOSIT'
/** few public deposits of this token: its anonymity set is small */
 | 'LOW_ANONYMITY'
/** the amount is not a standard denomination (max privacy) */
 | 'NON_STANDARD_AMOUNT'
/** no free WHYPE gas note: this private transaction pays the relayer in its own token, which reveals the token */
 | 'FEE_VISIBLE'
/** the wallet has no WHYPE gas note at all: deposit a little HYPE so transfers can hide their token */
 | 'NO_GAS_NOTE'
/** notes had to be merged right before this spend (timing link): run maintenance in the background */
 | 'MERGE_AT_SPEND'
/** max privacy is off: amounts and timing are sent as requested */
 | 'MAX_PRIVACY_OFF'
/** the amount equals one this wallet already made public (privacy audit #3) */
 | 'EXACT_PUBLIC_AMOUNT'
/** the public amount was rounded; the rest stays private (privacy audit #3) */
 | 'ROUNDED_EXIT'
/** what is left is only the rounding leftover of an earlier sale: selling it alone links the two (privacy audit #3) */
 | 'LEFTOVER_ONLY';
export interface PrivacyWarning {
    code: PrivacyWarningCode;
    level: 'info' | 'warn' | 'danger';
    token?: Address;
    message: string;
    /** extra numbers for the UI (e.g. { deposits: 3 }, { remainder: '5000000' }) */
    data?: Record<string, string | number | boolean>;
}
/** what the wallet remembers about its own public deposits (kept on the device only) */
export interface DepositRecord {
    token: Address;
    amount: string;
    from: Address;
    time: number;
    hash?: string;
}
export declare function checkWithdrawal(cfg: PrivacyConfig, x: {
    token: Address;
    amount: bigint;
    recipient?: Address;
    deposits: DepositRecord[];
    publicDeposits?: number;
    when?: number;
}): PrivacyWarning[];
export declare function anonymityWarnings(cfg: PrivacyConfig, token: Address, publicDeposits?: number): PrivacyWarning[];
