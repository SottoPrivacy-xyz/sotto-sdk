/** what it returns is ignored, except that a returned promise is awaited for 'payment', 'payment-reversed' and 'invoice' */
export type Listener<E> = (e: E) => unknown;
export declare class Emitter<M> {
    #private;
    /** subscribe; returns the unsubscribe function */
    on<K extends keyof M>(event: K, fn: Listener<M[K]>): () => void;
    has(event: keyof M): boolean;
    /** tell every handler; a handler that throws or rejects changes nothing */
    emit<K extends keyof M>(event: K, e: M[K]): void;
    /** tell every handler and wait for them; throws the first failure (the caller delivers the event again later) */
    deliver<K extends keyof M>(event: K, e: M[K], timeoutMs?: number): Promise<void>;
}
