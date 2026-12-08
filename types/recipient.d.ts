/**
 * A recipient string checked locally before anything is proved: a `sotto1…` address (198 characters), a `sotto:`
 * payment link (its key is checked against the address hash) or an @name (resolved by the wallet). Errors are
 * SottoErrors with a clear message; an old 134-character address is refused.
 */
export declare function checkRecipient(to: unknown): string;
