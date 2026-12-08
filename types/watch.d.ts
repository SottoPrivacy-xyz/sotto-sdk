/**
 * A view-only client: it sees the payments others send to one address and runs invoices for it, and it cannot spend.
 * Made for a server (a shop, a bot) that should not hold money keys.
 */
import { type Address, type PublicClient } from 'viem';
import { type Listener } from './events.js';
import { InvoicesApi } from './invoices.js';
import { PaymentsApi, type IncomingDeps, type IncomingIndexer } from './payments.js';
import { type IncomingKeys, type OpenedIncomingKeys } from './incomingKeys.js';
import { type NetworkPreset } from './network.js';
import type { DurableKVStore } from './persist.js';
import type { Services, SottoEvents } from './types.js';
export interface WatchOptions {
    /** what `sotto.exportIncomingKeys()` returned: the object or its JSON text */
    keys: IncomingKeys | string;
    /**
     * where the payments and invoices are kept (encrypted with a key derived from the viewing key). Default: memory, then
     * a restart reads everything again and forgets the invoices. In Node use `fileStore(path)`; not the wallet's own file.
     * All invoices of one address belong in ONE store: two stores can give out the same amount (see invoices.ts)
     */
    store?: DurableKVStore;
    /** 'mainnet' (default) or a full custom preset */
    network?: 'mainnet' | NetworkPreset;
    /** your own Elysium RPC: it decides whether a payment is really in the vault */
    rpcUrl?: string;
    /** only the indexer is used */
    services?: Partial<Pick<Services, 'indexer'>>;
    /** custom fetch for the indexer requests (proxy / Tor) */
    fetch?: typeof fetch;
    /** @internal tests */
    now?: () => number;
    /** @internal tests */
    client?: PublicClient;
    /** @internal tests */
    indexer?: IncomingIndexer;
    /** @internal tests */
    indexerTimeoutMs?: number;
}
/** the events of a watcher */
export type WatchEvents = Pick<SottoEvents, 'payment' | 'payment-reversed' | 'invoice' | 'error'>;
export declare class PaymentWatcher {
    #private;
    /** the private address it watches */
    readonly address: string;
    readonly payments: PaymentsApi;
    readonly invoices: InvoicesApi;
    /** @internal use `watchPayments()` */
    constructor(d: Omit<IncomingDeps, 'link'>);
    /** subscribe; returns the unsubscribe function */
    on<K extends keyof WatchEvents>(event: K, fn: Listener<WatchEvents[K]>): () => void;
    /** the address as a link, with its ML-KEM key when `withKey` */
    paymentLink(o?: {
        withKey?: boolean;
    }): string;
    /**
     * Stop watching. Nothing new starts; the promise resolves when the last write is done and another client may use the
     * store, at the latest after `waitMs` (default 30 seconds). A closed watcher stays closed
     */
    close(o?: {
        waitMs?: number;
    }): Promise<void>;
    toJSON(): {
        address: string;
    };
}
/** decimals of a token, read once from the RPC */
export declare function decimalsReader(client: PublicClient, tokens: {
    WHYPE: Address;
    USDC: Address;
}): (t: Address) => Promise<number>;
/** @internal what both clients (the wallet and the watcher) read payments with */
export declare function incomingSource(o: {
    keys: OpenedIncomingKeys;
    preset: NetworkPreset;
    client: PublicClient;
    indexerUrl: string;
    fetch?: typeof fetch;
    indexer?: IncomingIndexer;
    timeoutMs?: number;
}): Pick<IncomingDeps, 'keys' | 'vault' | 'tokens' | 'client' | 'indexer'>;
/**
 * Watch an address with its view-only keys. No request is made before `payments.start()` / `invoices.start()`.
 *
 *   const shop = watchPayments({ keys: process.env.SOTTO_VIEW_KEYS!, store: fileStore('./shop.json') })
 *   shop.on('invoice', ({ invoice }) => { if (invoice.status === 'paid') ship(invoice.metadata) })
 *   await shop.invoices.start()
 *
 * Every payment is checked against the address's own note key and against the vault contract on your RPC before it is
 * reported; see payments.ts for what still depends on the indexer.
 */
export declare function watchPayments(o: WatchOptions): PaymentWatcher;
