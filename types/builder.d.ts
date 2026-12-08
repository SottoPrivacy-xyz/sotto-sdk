/**
 * The builder fee: the fee of the app that uses this SDK, ON TOP of Sotto's own fees (which do not change), on swaps,
 * buys and sells. Not on sends, withdrawals or deposits.
 *
 * It is collected by the app's own code, not by a contract: a private transaction has no room for a second recipient, so
 * the fee is added up in the encrypted device store and paid to the builder as ONE ordinary private payment once it is
 * worth the relayer fee. Whoever runs the code can change it. The app must show the fee to its users: `quote()` returns
 * it as `builderFee`.
 *
 * Only trades that are on chain count, with the amounts from their own receipts. The hash of a trade comes from the
 * relayer, so it proves nothing: a receipt counts only when it spends exactly the notes this client put into the trade,
 * and the fee is never more than the rate of what this client itself wanted to spend (HYPE, USDC) or was quoted (sells).
 * A trade that cannot be bound like this, or whose record was lost in a crash, is not charged.
 *
 * One client at a time keeps the book (the store lock). A client in another tab leaves its trades in a list next to it, which
 * the one with the book takes over.
 */
import { type Address, type Hex } from 'viem';
import { type Host } from './host.js';
export interface BuilderOptions {
    /** where the fee goes: a private address (`sotto1…`) or a `sotto:` payment link; not an @name (names change hands) */
    address: string;
    /** 20 = 0.2 % of the trade; an integer from 1 to 100 (1 %) */
    feeBps: number;
    /** owed amounts are paid out automatically from here on (whole tokens; default 0.05 HYPE, 2 USDC) */
    settleAt?: {
        HYPE?: string;
        USDC?: string;
    };
}
/** the app's own fee of a trade, on top of Sotto's. Show it to the user before the trade */
export interface BuilderFee {
    /** HYPE (WHYPE) or USDC: the side of the trade it is taken from; of the two the one that is spent */
    token: Address;
    symbol: string;
    decimals: number;
    /** base units; an estimate in a quote that sells a token (the output decides) */
    amount: bigint;
    formatted: string;
    bps: number;
}
export interface BuilderBalance {
    /** the builder's private address */
    address: string;
    token: Address;
    symbol: string;
    decimals: number;
    /** owed and not paid yet, base units */
    amount: bigint;
    formatted: string;
    /** in a settlement whose outcome is not known yet; not part of `amount` */
    inFlight: bigint;
    /** paid so far */
    settled: bigint;
}
export interface BuilderSettlement {
    token: Address;
    symbol: string;
    amount: bigint;
    formatted: string;
    /** 'skipped': nothing was tried (balance too small, a trade is running); 'failed': not sent; 'unknown': a relayer has it and it may still land; looked up again (and tried again when it was refused), never paid twice */
    status: 'sent' | 'skipped' | 'failed' | 'unknown';
    hash?: Hex;
    reason?: string;
}
export declare const MAX_BUILDER_BPS = 100;
/** @internal checked at connect */
export declare function checkBuilder(o: BuilderOptions): {
    address: string;
    pay: string;
    bps: number;
    at: {
        HYPE: bigint;
        USDC: bigint;
    };
};
/** what the fee module needs to know about the rest of the client */
export interface Activity {
    /** user actions running now */
    busy(): number;
    /** when the last one ended (unix ms) */
    last(): number;
}
export declare class BuilderApi {
    #private;
    /** @internal */
    constructor(h: Host, o: BuilderOptions | undefined, act: Activity, waitMs?: readonly number[]);
    /** the fee of this client in bps; 0 when it was connected without `builder` */
    get feeBps(): number;
    /** who gets it */
    get address(): string | undefined;
    /** what is owed to the builder (one entry per token), read from the device store */
    owed(): Promise<BuilderBalance[]>;
    /**
     * Pay everything that is owed now, one private payment per token (`startBackground()` does it by itself once
     * `settleAt` is reached). Never more than what is owed, never twice; skipped when the private balance does not cover it
     * or a trade is running. A failed settlement changes nothing for the user: it stays owed.
     */
    settle(): Promise<BuilderSettlement[]>;
    toJSON(): {
        feeBps: number;
    };
    /** @internal the fee of a trade, for quote() */
    feeOf(from: Address, to: Address, amountIn: bigint, amountOut: bigint): BuilderFee | undefined;
    /**
     * @internal run a trade and note its fee. The trade's result and errors pass through unchanged; a problem with the fee
     * is an 'error' event, never the trade's. `amountIn`: what was asked to be spent (needed when HYPE or USDC is spent)
     */
    track<O extends {
        onMark?: (m: any) => void;
        onRelay?: (e: Relayed) => void;
    }, R extends {
        hash: Hex;
    }>(from: Address, to: Address, amountIn: bigint | undefined, o: O, run: (o: O) => Promise<R>): Promise<R>;
    /** @internal a settlement on its way (its notes are busy): a user action that ran out of notes waits for it */
    get paying(): Promise<unknown> | undefined;
    /** @internal background upkeep: read missing receipts, look up settlements, pay when it is worth it */
    tick(): Promise<void>;
    private note;
    private leftLock;
    private leave;
    /** what other tabs left: first into the book, then off the list. After a crash in between, the book knows them already */
    private takeLeft;
    /** read the receipts of noted trades; one round at a time, never throws */
    private work;
    private upToDate;
    private workNow;
    /** the fee of one trade from its own receipt; null when the receipt is not that of exactly this trade */
    private feeFrom;
    private worth;
    /** a settlement whose result is missing; null when it may be tried (again) */
    private lookUp;
    /** runs alone (the `sends` queue) */
    private pay;
    /** nothing of it was ever submitted: simply owed again. Else it stays this one payment and is tried as such */
    private release;
    private paid;
    private say;
    private tell;
    private problem;
    private isHype;
    private base;
    private meta;
    private load;
}
/** what a trade hands to the relayer, from the wallet itself (WalletLike options `onRelay`) */
export interface Relayed {
    nullifiers: Hex[];
    quotedOut?: bigint;
}
