import { type Outcome } from './outbox.js';
import { type PaymentRequest } from './paymentRequest.js';
import type { Host } from './host.js';
type Sent = Extract<Outcome, {
    status: 'sent';
}>;
export declare class Payer {
    #private;
    private readonly retry;
    private readonly waitMs?;
    constructor(h: Host, retry: () => {
        attempts: number;
        delayMs: number;
    }, waitMs?: readonly number[] | undefined);
    pay(link: string, o?: {
        again?: boolean;
    }): Promise<{
        sent: Sent;
        request: PaymentRequest;
    }>;
    private one;
    private load;
}
export {};
