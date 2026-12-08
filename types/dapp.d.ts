/**
 * @sottoprivacy/sdk/dapp: a website asks its visitor's Sotto extension for a private payment, a private address or a swap.
 * No keys, no prover, no dependencies: everything happens in the extension, and every payment, swap and address
 * request opens a window there that the user confirms.
 *
 *   import { connectSotto, SottoDappError } from '@sottoprivacy/sdk/dapp'
 *
 *   const sotto = await connectSotto()                       // one window per site, then remembered
 *   const { hash } = await sotto.requestPayment({ to: 'sotto1…', token: 'USDC', amount: '25', label: 'Order 1042' })
 *
 * What the site gets: that the user said yes, and a transaction hash. Never a balance or a public address.
 *
 *  - Call it from the top page over https (the extension does not answer inside iframes), on a click: it opens a window.
 *  - A result in the browser is not proof of payment, the page's user controls it. Deliver goods only after your server
 *    saw the payment arrive.
 *  - `OUTCOME_UNKNOWN`: the payment MAY have been sent. Never repeat it automatically: check whether it arrived first. If the
 *    user does confirm the same request again meanwhile, the wallet lets only one of the two through; a result with
 *    `earlier: true` is then the first one.
 */
export type SottoDappErrorCode = 
/** no Sotto extension in this browser (or the page runs in an iframe / outside a browser) */
'NOT_INSTALLED'
/** the installed extension is too old for third-party sites */
 | 'UPDATE_REQUIRED'
/** the wallet is locked: `connectSotto()` opens its unlock window */
 | 'LOCKED'
/** the user never connected this site, or disconnected it: call `connectSotto()` */
 | 'NOT_CONNECTED'
/** the user said no, or closed the window */
 | 'REJECTED'
/** another request of this site is still open in the wallet */
 | 'PENDING'
/** too many requests: wait `retryAfterMs` */
 | 'RATE_LIMITED'
/** the wallet does not talk to this site (a phishing list, or a method that is closed to third-party sites) */
 | 'BLOCKED'
/** a wrong parameter (see `message`) */
 | 'INVALID'
/** the quote expired or the price moved: ask for a new one */
 | 'QUOTE_EXPIRED'
/** a network or service problem, no route, or a token that is not available. Nothing was sent */
 | 'UNAVAILABLE'
/** the wallet was locked, switched or disconnected while the window was open. Nothing was sent */
 | 'WALLET_CHANGED'
/** it failed, and certainly nothing was sent */
 | 'FAILED'
/** the payment or swap MAY have been sent (`hash` when known), also when a service refused it. Do not repeat it: check first */
 | 'OUTCOME_UNKNOWN';
export declare class SottoDappError extends Error {
    readonly code: SottoDappErrorCode;
    /** false: certainly nothing was sent. 'unknown': it may have been, do not send it again */
    readonly sent: false | 'unknown';
    /** OUTCOME_UNKNOWN: the transaction, when the wallet knew it */
    readonly hash?: `0x${string}`;
    /** RATE_LIMITED: ask again after this long */
    readonly retryAfterMs?: number;
    constructor(code: SottoDappErrorCode, message: string, o?: {
        hash?: `0x${string}`;
        retryAfterMs?: number;
    });
}
/** the extension's provider (EIP-1193), as `findSotto()` returns it */
export interface SottoDappProvider {
    request(args: {
        method: string;
        params?: unknown;
    }): Promise<unknown>;
    on?(event: string, fn: (data: unknown) => void): unknown;
    removeListener?(event: string, fn: (data: unknown) => void): unknown;
}
/** 'USDC' and 'HYPE' are the wallet's own tokens; any other token by its contract address */
export type SottoDappToken = 'USDC' | 'HYPE' | `0x${string}`;
/** a string in whole tokens ('25', '0.5'), or a bigint in base units */
export type SottoDappAmount = string | bigint;
export interface SottoPaymentRequest {
    /** a sotto1… address, a sotto: payment link or an @name */
    to: string;
    token: SottoDappToken;
    /** exactly this arrives; the relayer fee comes on top */
    amount: SottoDappAmount;
    /** only for a token given by address with a string amount */
    decimals?: number;
    /** shown in the window as your site's words: one line, at most 80 characters. It is not sent to the recipient */
    label?: string;
}
export interface SottoQuoteRequest {
    tokenIn: SottoDappToken;
    tokenOut: SottoDappToken;
    amountIn: SottoDappAmount;
    /** only for a tokenIn given by address with a string amount */
    decimals?: number;
    /** 1..500, default 300 (3 %) */
    slippageBps?: number;
}
export interface SottoDappQuote {
    quoteId: string;
    tokenIn: `0x${string}`;
    tokenOut: `0x${string}`;
    /** base units: the amount you asked for, and the output for it. The wallet swaps a little less; its window shows the exact numbers */
    amountIn: bigint;
    amountOut: bigint;
    minOut: bigint;
    slippageBps: number;
    /** ms since epoch; a quote can be used once */
    expiresAt: number;
}
export interface SottoDappResult {
    hash: `0x${string}`;
    status: 'included';
    /**
     * the hash belongs to an EARLIER request of yours for the same payment or swap, one that ended with OUTCOME_UNKNOWN: it went
     * through after all, and the wallet did not send a second one. Do not count it twice: one transaction pays one order
     */
    earlier?: true;
}
export interface SottoDappState {
    connected: boolean;
    /** known for a connected site only */
    locked?: boolean;
}
export interface SottoDapp {
    /** a private payment from the user to `to`; always opens a window. Resolves when the transaction is in a block */
    requestPayment(p: SottoPaymentRequest): Promise<SottoDappResult>;
    /** the user's private address, to pay them; always opens a window */
    requestAddress(): Promise<{
        address: string;
        link: string;
    }>;
    /** a price for a swap inside the user's private balance; no window */
    quote(p: SottoQuoteRequest): Promise<SottoDappQuote>;
    /** runs a quote; always opens a window. The output stays in the user's private balance */
    swap(quote: SottoDappQuote | string): Promise<SottoDappResult>;
    getState(): Promise<SottoDappState>;
    disconnect(): Promise<void>;
    /** the user disconnected this site in the wallet; returns a function that stops listening */
    onDisconnect(fn: () => void): () => void;
}
export interface FindSottoOptions {
    /** how long to wait for the extension to announce itself (default 600 ms) */
    timeoutMs?: number;
}
export interface ConnectSottoOptions extends FindSottoOptions {
    /** never open a window: fails with NOT_CONNECTED or LOCKED instead (to restore a connection when the page loads) */
    silent?: boolean;
    /** a provider you already have (skips the search) */
    provider?: SottoDappProvider;
}
/** the Sotto extension's provider (EIP-6963), or null */
export declare function findSotto(o?: FindSottoOptions): Promise<SottoDappProvider | null>;
/** whether this browser has the Sotto extension (any version; `connectSotto()` says when it needs an update) */
export declare const isInstalled: (o?: FindSottoOptions) => Promise<boolean>;
/**
 * Finds the extension and connects this site (a window the first time; only an unlock window later, if the wallet is
 * locked). Fails with a SottoDappError: NOT_INSTALLED, UPDATE_REQUIRED, REJECTED, BLOCKED, PENDING, RATE_LIMITED.
 */
export declare function connectSotto(o?: ConnectSottoOptions): Promise<SottoDapp>;
