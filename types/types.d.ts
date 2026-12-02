import type { Address, Hex } from 'viem';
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
    /** a privacy warning about an exit (exact public amount, small anonymity set...) */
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
    /** a background task failed (ticket upkeep, perps job tick, order pass) */
    error: {
        where: string;
        error: Error;
    };
}
