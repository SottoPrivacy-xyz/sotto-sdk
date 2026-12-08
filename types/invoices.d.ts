/**
 * Invoices over private payments.
 *
 * A private payment carries no memo and no sender, so an invoice is recognised by its EXACT amount: `amountDue` is the
 * amount you asked for plus a small random addition (at most 1 % of it; at most 0.01 USDC, at most 0.0002 HYPE) that no
 * other invoice of this client uses while a payment for it could still arrive: until 7 days after an unpaid invoice
 * ended, until 24 hours after a paid one was paid and its time was up. That leaves about 9,000 invoices of the same price
 * at a time from 1 USDC on (900 at 0.10 USDC); `maxAddition` allows more. The amounts of private payments are not
 * visible on chain, so this tells nobody anything. A payment of any other amount is never credited by guesswork: it is
 * an ordinary 'payment' event and shows up in `unmatched()`, and you may credit it yourself with `assign()`.
 *
 * ONE store per address. Only invoices in the same store know each other's amounts: two servers (or a server and a wallet)
 * that make invoices for the same address from two stores can give out the same amount, and then both see one payment as
 * theirs. Give each its own address (another account), or let one process make all invoices.
 */
import { type Address } from 'viem';
import type { Emitter } from './events.js';
import type { IncomingDeps, IncomingPayment, PaymentsApi, PaymentsStartOptions } from './payments.js';
import type { Amount, SottoEvents, TokenRef } from './types.js';
/**
 *  - `open`: waiting for the payment
 *  - `paid`: exactly `amountDue` arrived in time
 *  - `late`: exactly `amountDue` arrived after the invoice expired or was cancelled: you decide (fulfil or refund)
 *  - `overpaid`: more than `amountDue` arrived (the payer paid twice, or you assigned more)
 *  - `underpaid`: you assigned payments that do not add up to `amountDue` yet
 *  - `expired`: nothing arrived in time. A payment that was made in time but seen later still turns it into `paid`
 *  - `cancelled`: you cancelled it
 * With `finality: 'latest'` a chain reorganisation can take a payment back: the invoice then returns to what it was without
 * it (`open`, `expired`, `cancelled`, `underpaid`), with an 'invoice' event that has `reversed: true`.
 */
export type InvoiceStatus = 'open' | 'paid' | 'underpaid' | 'overpaid' | 'expired' | 'late' | 'cancelled';
/** plain data: JSON.stringify works on it. Careful: it includes your `metadata`; give customers `link` only */
export interface Invoice {
    id: string;
    status: InvoiceStatus;
    token: Address;
    symbol: string;
    decimals: number;
    /** what you asked for, whole tokens */
    amount: string;
    /** what the payer must send, to the last digit, whole tokens */
    amountDue: string;
    /** what arrived so far, whole tokens */
    received: string;
    /** the payment link: `sotto:…?pk=…&token=…&amount=…&label=…&exp=…`. Nothing of `metadata` is in it */
    link: string;
    /** shown to the payer (it is part of the link) */
    label?: string;
    /** yours only: kept in the encrypted device store, never in the link and never sent anywhere */
    metadata?: unknown;
    /** unix ms */
    createdAt: number;
    expiresAt: number;
    /** when the status last became paid / late / overpaid / underpaid */
    paidAt?: number;
    /** ids of the payments credited to it */
    payments: string[];
}
export interface InvoiceInput {
    /** 'USDC', 'HYPE' or a token address */
    token: TokenRef;
    /** whole tokens as a string ('25') or base units as a bigint */
    amount: Amount;
    /** shown to the payer, at most 80 characters; PART OF THE LINK */
    label?: string;
    /** default 1 hour, at most 30 days */
    expiresInMs?: number;
    /**
     * the most that may be added to `amount` to make it unique (the payer pays it). Default: 1 % of the amount, at most
     * 0.01 USDC / 0.0002 HYPE. Up to 10 % of the amount; a shop with many invoices of the same small price needs more room
     */
    maxAddition?: Amount;
    /** any JSON value up to 2 KB (an order id, a customer id): stays on this device */
    metadata?: unknown;
}
/** an amount stays taken this long after its invoice ended: a late payment must not pay somebody else's invoice */
export declare const INVOICE_LATE_WINDOW_MS: number;
/** ... and this long when it was paid: only the same payer paying twice can still hit it, and the link has expired */
export declare const INVOICE_PAID_WINDOW_MS = 86400000;
/** a payment is sent a little before it is included: this much after `expiresAt` still counts as in time */
export declare const INVOICE_GRACE_MS: number;
/** how many different additions an amount allows, and the size of one step (base units) */
export declare function additionRange(amount: bigint, decimals: number, kind: 'USDC' | 'HYPE' | 'other', most?: bigint): {
    step: bigint;
    steps: number;
};
export declare class InvoicesApi {
    #private;
    /** @internal */
    constructor(d: () => IncomingDeps, payments: PaymentsApi, events: Emitter<SottoEvents>, decimals: (token: Address) => Promise<number>);
    /**
     * A new invoice. Show the payer `link` (a wallet that knows payment links fills in everything; `sotto.pay(link)` pays
     * it) and, for wallets that do not, the exact `amountDue`.
     */
    create(i: InvoiceInput): Promise<Invoice>;
    private make;
    get(id: string): Promise<Invoice | undefined>;
    /** newest first */
    list(o?: {
        status?: InvoiceStatus | InvoiceStatus[];
    }): Promise<Invoice[]>;
    /** stop waiting for an invoice nobody paid. Its amount stays reserved: a payment that still arrives makes it `late` */
    cancel(id: string): Promise<Invoice>;
    /** payments that belong to no invoice (a typed amount that was not exact, a tip, a payment without an invoice) */
    unmatched(): Promise<IncomingPayment[]>;
    /**
     * Credit a payment to an invoice by hand, after YOU found out that it belongs there (the payer typed 25 instead of
     * 25.003512). The invoice becomes `underpaid`, `paid` or `overpaid`. A payment is credited at most once.
     */
    assign(id: string, paymentId: string): Promise<Invoice>;
    private assignNow;
    /** watch for payments and expiry until `stop()`; changes go to `on('invoice')` (at least once each, like payments) */
    start(o?: PaymentsStartOptions): Promise<void>;
    stop(): void;
    toJSON(): {
        invoices: number;
    };
    /** after every look at the chain: new payments in order, then expiry, then the events */
    private process;
    /** a chain reorganisation removed payments of this invoice: what it would be without them */
    private takeBack;
    private match;
    /** the invoice this exact amount belongs to: the newest one that already existed when the payment was made */
    private candidate;
    /** when the payment was made: now, when that decides nothing; else the time of its block */
    private timeOf;
    private credit;
    private tell;
    private tellNow;
    private load;
    /** one change at a time; kept in memory only when it was stored */
    private change;
    /** very old ended invoices are forgotten (never one whose amount is still taken) */
    private prune;
    private view;
    private need;
    private kind;
    private token;
}
