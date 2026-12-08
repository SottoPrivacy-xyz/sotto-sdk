/**
 * Payment requests as links: `sotto:<address>?pk=<ML-KEM key>&token=USDC&amount=25.003512&label=Order%201042&exp=<unix s>`.
 * Wallets that do not know the extra parameters still take the address and the key (the user then types the amount).
 * Everything in a link is readable by whoever sees it, so an invoice's metadata is never part of it.
 */
import { type Address } from 'viem';
export interface PaymentRequest {
    /** the private address to pay (`sotto1…`, 198 characters) */
    address: string;
    /** what to pass to `send()`: the address with its post-quantum key when the link carries one */
    to: string;
    /** 'HYPE', 'USDC' or a token address */
    token?: 'HYPE' | 'USDC' | Address;
    /** the exact amount in whole tokens, as a decimal string */
    amount?: string;
    /** the payee's own words, UNTRUSTED: show it as text, never as proof of who is asking */
    label?: string;
    /** unix ms; pay before this time */
    expiresAt?: number;
}
export declare const MAX_LABEL = 80;
/** a label of ours: refused when it is too long or holds invisible characters */
export declare function checkLabel(l: unknown): string | undefined;
/** build the link of a payment request */
export declare function formatPaymentRequest(r: {
    link: string;
    token: string;
    amount: string;
    label?: string;
    expiresAt?: number;
}): string;
/**
 * Read a payment link (or a bare `sotto1…` address). Throws a SottoError when the address, its key or a known parameter
 * is malformed or given twice: a link that could be read in two ways is not paid. Unknown parameters are ignored.
 */
export declare function parsePaymentRequest(link: string): PaymentRequest;
