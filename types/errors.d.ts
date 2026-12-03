/**
 * Typed errors of the public SDK. Every rejected promise of `Sotto` is a `SottoError` with a stable `code`.
 */
export type SottoErrorCode = 
/** a parameter is missing or malformed (amount, address, token, slippage...) */
'INVALID_ARGUMENT'
/** the private balance does not cover the amount plus fees */
 | 'INSUFFICIENT_BALANCE'
/** no venue quotes this pair / size right now */
 | 'NO_ROUTE'
/** the price moved past the slippage limit, or a quote / prepared transaction expired */
 | 'SLIPPAGE'
/** the independent on-chain price check refused the route (it looked manipulated or unverifiable) */
 | 'PRICE_CHECK'
/** the relayer asked for more than the client-side fee cap */
 | 'FEE_TOO_HIGH'
/** the relayer refused the transaction (simulation failed, cooldown, ban...) */
 | 'RELAYER_REFUSED'
/** relayer / indexer / keeper / Hyperliquid proxy could not be reached */
 | 'SERVICE_UNAVAILABLE'
/** the wallet is not started / still syncing, or the feature is not available on this network */
 | 'NOT_READY'
/** a limit of the protocol (perps notional cap, standard funding sizes, deposit caps...) */
 | 'LIMIT'
/** an exit above the large-exit threshold was queued on chain (24 h delay); the funds are safe */
 | 'EXIT_QUEUED'
/** waited too long for inclusion */
 | 'TIMEOUT'
/** the action reached the relayer and its outcome is unknown: it may still land. Check before acting again */
 | 'OUTCOME_UNKNOWN'
/** the key material is missing, unsafe or could not be decrypted */
 | 'KEY'
/**
 * the recipient's post-quantum (ML-KEM-768) key is not available or does not match its address: not published in
 * the key directory yet, a damaged payment link, or a directory answer that failed the hash check. Nothing was sent;
 * ask the recipient to open their wallet once, or for a payment link (it carries the key)
 */
 | 'RECIPIENT_KEY'
/** @names cannot be paid: the post-quantum name registry is not deployed, or the name has no post-quantum key yet */
 | 'NAME_UNAVAILABLE' | 'UNKNOWN';
/** codes that are safe to retry when the action never reached the relayer */
export declare const RETRYABLE: ReadonlySet<SottoErrorCode>;
/** URLs (an RPC URL often carries its API key) and key=value secrets never travel in an error */
export declare function redact(text: string): string;
export declare class SottoError extends Error {
    readonly code: SottoErrorCode;
    /** true when retrying the same call makes sense (the action was not submitted) */
    readonly retryable: boolean;
    /** the transaction hash when the failure happened after submission (then NEVER retry blindly) */
    readonly hash?: string;
    /** the internal error, REDACTED: its name and first message line, URLs and secrets removed (never the raw error) */
    readonly cause?: {
        name: string;
        message: string;
    };
    constructor(code: SottoErrorCode, message: string, o?: {
        cause?: unknown;
        hash?: string;
        retryable?: boolean;
    });
    toJSON(): {
        hash?: string | undefined;
        name: string;
        code: SottoErrorCode;
        message: string;
        retryable: boolean;
    };
}
/** turn anything thrown inside the internals into a SottoError (keeps an existing one); never keeps the raw error */
export declare function toSottoError(e: unknown, o?: {
    hash?: string;
}): SottoError;
