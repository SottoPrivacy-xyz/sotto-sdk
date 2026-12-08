import type { Address, Hex } from 'viem';
import type { BuilderFee } from './builder.js';
import type { Invoice } from './invoices.js';
import type { IncomingPayment } from './payments.js';
/** a token: its address, or 'HYPE' / 'WHYPE' / 'USDC' */
export type TokenRef = Address | 'HYPE' | 'WHYPE' | 'USDC' | (string & {});
/**
 * an amount: a decimal STRING in whole tokens ('0.25' HYPE, '100' USDC) or a BIGINT in base units (wei, 1e-6 USDC).
 * Numbers are refused (floating point loses precision).
 */
export type Amount = string | bigint;
/** the public Sotto services (all default to https://{indexer,relayer,bridge,hl}.sottoprivacy.xyz) */
export interface Services {
    indexer: string;
    relayer: string;
    /** bridge keeper: perps funding / HyperEVM jobs, swap quote proxy and read-only quote RPC */
    keeper: string;
    /** Hyperliquid API proxy (Hyperliquid never sees your IP) */
    hl: string;
}
/** the click → inclusion timeline of one action (wall-clock ms on this machine) */
export interface Timing {
    /** action id, e.g. `swap-3f9a1c2e` */
    op?: string;
    /** click → included in a block (the number to compare; measured, not estimated) */
    clickToIncludedMs?: number;
    /** click → the wallet's own RPC confirmed it */
    clickToConfirmedMs?: number;
    /** each mark (click, quote-ready, proof-ready, submitted, relayer-sent, included, confirmed...) in ms after click */
    stages: Record<string, number>;
    /** the relayer's own stage timings */
    relayer?: {
        checkMs?: number;
        simMs?: number;
        sendMs?: number;
        includeMs?: number;
        totalMs?: number;
    };
    /** why the action had to take another way (one line, no user data) */
    retryReason?: string;
}
export interface ActionResult {
    hash: Hex;
    blockNumber?: number;
    /**
     * how a trade ran: 'ticket' = pre-proved ticket, 'prepared' = swap proved ahead (quick trade / prepare()),
     * 'fallback' = proof made at the call, 'direct' = a send / withdrawal / plain swap
     */
    path: 'ticket' | 'prepared' | 'fallback' | 'direct';
    timing: Timing;
}
export interface Balance {
    token: Address;
    symbol: string;
    decimals: number;
    /** base units */
    balance: bigint;
    /** whole tokens, as a decimal string */
    formatted: string;
    /** number of notes holding it (more notes = more inputs to merge later) */
    notes: number;
}
export interface WithdrawResult extends ActionResult {
    to: Address;
    /** set when `to` is a fresh one-time address of this seed: recover its key with `sotto.freshAccount(index)` */
    freshIndex?: number;
    /** what really left the vault (exits are rounded under the privacy policy) */
    amount: bigint;
}
export interface Quote {
    amountIn: bigint;
    amountOut: bigint;
    route: string;
    /**
     * the app's own fee (`Sotto.connect({ builder })`), ON TOP of Sotto's fees and not part of `amountOut`. Show it to the
     * user before the trade. Absent without a builder fee, and for a trade between two other tokens
     */
    builderFee?: BuilderFee;
}
/** events of a Sotto instance */
export interface SottoEvents {
    /** a point of an action's timeline (op, mark, at, hash?, blockNumber?) */
    mark: {
        op: string;
        mark: string;
        at: number;
        hash?: string;
        blockNumber?: number;
        reason?: string;
    };
    /** the relayer reports the action included (the wallet then confirms it from its own RPC) */
    included: {
        op?: string;
        hash: string;
        blockNumber?: number;
        clickToIncludedMs?: number;
    };
    /** sync / proof / relay progress (no amounts) */
    progress: {
        stage: string;
        detail?: string;
    };
    /**
     * a privacy warning about an exit (exact public amount, small anonymity set...), or something that a memory-only store
     * will forget (FRESH_INDEX_NOT_PERSISTED, BUILDER_FEE_NOT_PERSISTED)
     */
    warning: {
        code: string;
        message: string;
    };
    /** order engine events (created / triggered / submitted / failed / done...) */
    order: {
        type: string;
        id: string;
        hash?: string;
        reason?: string;
        error?: string;
        freshIndex?: number;
        to?: string;
    };
    /**
     * a private payment arrived (while `payments.start()` or `invoices.start()` runs). Delivered at least once, also after a
     * restart: process each `id` once. A handler that throws or rejects gets the payment again
     */
    payment: IncomingPayment;
    /**
     * a payment that was reported is not on chain any more: a reorganisation dropped its block (never with
     * `finality: 'finalized'`). Undo what you did for this `id`, or wait: most come back in a later block and are then
     * reported as 'payment' again, with the same id. At least once, like payments
     */
    'payment-reversed': IncomingPayment;
    /**
     * an invoice became paid, underpaid, overpaid, expired or late (see InvoiceStatus). At least once, like payments. When it
     * is paid twice, 'paid' always comes before 'overpaid': deliver the order on 'paid' (once per invoice id), and treat
     * 'overpaid' as "there is money to give back". `invoice` is the state of that moment; `invoices.get(id)` the newest one.
     * `reversed`: the change is that `payment` is not on chain any more (see 'payment-reversed'): do not deliver
     */
    invoice: {
        invoice: Invoice;
        payment?: IncomingPayment;
        reversed?: true;
    };
    /** the builder fee: 'accrued' = owed for the trade `hash`; 'settled' = paid to the builder in `hash` */
    builder: {
        type: 'accrued' | 'settled';
        token: Address;
        symbol: string;
        amount: bigint;
        formatted: string;
        hash: Hex;
    };
    /** a background task failed (ticket upkeep, perps job tick, order pass) */
    error: {
        where: string;
        error: Error;
    };
}
