/**
 * Ticket desk: keeps a stock of pre-proved trade tickets for a SottoVaultWallet and executes them at click time
 * (docs/TICKETS.md). The pure pieces (ticket data, orders, inventory plan, health) live in tickets.ts; this file is
 * the stateful part: proving in the background, the encrypted ticket store, and the click path.
 *
 *   await w.provisionTickets()                 // background (timer / extension alarm): one proof per call
 *   await w.buyFast(MEME, 10n ** 17n)          // 0.1 WHYPE: a ready ticket -> sign + relay, no proof at click
 *   await w.sellFast(MEME, 10_000)             // sell 100% of a position through its sell ticket
 *
 * Click path latency = route quote + local signing (~ms) + relayer + inclusion. With watchToken(token) the route quote
 * and router calldata come from the wallet's background QuoteBook (fresh entry, at most 10 s old) and the click
 * only signs and relays; a ticket whose last order failed always re-quotes. Without a usable ticket the wallet
 * falls back to the normal private swap (proof at click), so a click never fails just because the stock is empty.
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import type { SottoKeys } from './keys.js';
import type { Note } from './note.js';
import type { MerkleTree } from 'fixed-merkle-tree';
import { type VaultArtifacts } from './vaultTx.js';
import { type IndexerClient, type RelayerClient, type SubmitAnswer, type VaultKind } from './clients.js';
import { type KVStore } from './scheduler.js';
import type { Route, RouteExecution } from './uniswap.js';
import type { OpLike } from './timeline.js';
import type { PrebuiltExecution, QuoteBookEntry, QuoteKey } from './quoteBook.js';
import { type TicketRecord } from './tickets.js';
export interface TicketDeskOptions {
    /** ready buy tickets per standard size (default DEFAULT_TICKETS_PER_SIZE: 2 x 0.1, 2 x 0.5, 2 x 1, 1 x 5 WHYPE) */
    targets?: Record<string, number>;
    sizes?: readonly bigint[];
    /** sell tickets proved for every position (default 100% and 50%) */
    sellFractionsBps?: readonly number[];
    /**
     * privacy rule (docs/TICKETS.md section 5): prove on a root at least this many vault inserts after the newest
     * input note (a sell ticket proved right after its buy would link the two; a buy ticket proved right after the split
     * that made its note would share the split's root). Applies to buy and sell tickets, plus a random extra of up to
     * the same number of inserts per note (privacy audit #7). Default 30; tests use 0.
     */
    minInsertsBeforeProve?: number;
    /** default slippage for ticket orders (basis points) */
    slippageBps?: number;
    /** tokens that are not "positions" (no sell tickets): default WHYPE and USDC */
    baseTokens?: Address[];
}
/** what the desk uses of the wallet's QuoteBook (quoteBook.ts) */
export interface TicketQuoteSource {
    get(tokenIn: Address, tokenOut: Address, amountIn: bigint, adapter: 'ticket' | 'swap'): QuoteBookEntry | undefined;
    prebuilt(entry: QuoteBookEntry | undefined, route: Route, minOut: bigint, slippageBps: number, minLeftSec?: number): PrebuiltExecution | undefined;
    watch(entries: QuoteKey[]): unknown;
    unwatch(entries?: QuoteKey[]): unknown;
}
/** options of a ticket click (buy / sell) */
export interface TicketClickOptions {
    slippageBps?: number;
    /** routes quoted by the caller (ignored for a ticket that failed before: it always re-quotes) */
    routes?: Route[];
    /** the action's timeline (timeline.ts) */
    op?: OpLike;
    /**
     * sells: the commitments of the token's notes the wallet holds NOW. A sell ticket is a share of the position it was
     * proved for; when the position has other notes (a buy landed since), that ticket would sell only the old part, so
     * it is not used (final mainnet run 2026-12-02: a site "sell all" through a ticket sold 1,300 of a 633,000 position)
     */
    position?: (string | bigint)[];
    /** the least the order accepts, whatever the slippage (the number shown to the user) */
    minOut?: bigint;
    /** buys: tickets proved with a higher relayer fee are not used */
    maxFee?: bigint;
}
/** what the desk needs from its wallet (closures over the wallet's internals) */
export interface TicketDeskHost {
    keys: SottoKeys;
    client: PublicClient;
    chainId: number;
    vault: Address;
    whype: Address;
    adapter?: Address;
    relayer: RelayerClient;
    indexer: IndexerClient;
    artifacts: VaultArtifacts;
    store: KVStore;
    allNotes(): Promise<{
        notes: Note[];
        leaves: bigint[];
    }>;
    /** the vault tree of exactly these leaves (the wallet's incremental tree; default: built from the leaves) */
    tree?(leaves: bigint[]): MerkleTree;
    fee(token: Address, kind: VaultKind): Promise<bigint>;
    /** submit, wait for inclusion, mark the inputs spent and insert the new leaves (throws unless it succeeded) */
    relaySubmit(submit: () => Promise<SubmitAnswer>, commitments: bigint[], nullifiers: Hex[], op?: OpLike, proof?: {
        nullifiers: Hex[];
        commitments: Hex[];
        order?: Hex;
    }): Promise<Hex>;
    /**
     * private self-transfer of `note` into [first, rest] (fee from a gas note or from the rest). It may return the
     * commitment of the `first` output: the desk then keeps that note reserved for its future ticket (see reserved()).
     */
    splitNote(note: Note, first: bigint): Promise<Hex | {
        hash: Hex;
        first?: bigint;
    }>;
    routes(tokenIn: Address, tokenOut: Address, amountIn: bigint, adapter: Address): Promise<Route[]>;
    execution(route: Route, minOut: bigint, adapter: Address, deadline: bigint, slippageBps: number): Promise<RouteExecution>;
    progress(p: {
        stage: 'ticket';
        action: string;
        detail?: string;
    }): void;
    /** background quotes (the wallet's QuoteBook): the click takes routes + pre-built calldata from here when fresh */
    quotes?: TicketQuoteSource;
}
export interface TicketTrade {
    hash: Hex;
    ticket: Hex;
    route: Route;
    /** what the ticket unshielded (buy: the standard size in WHYPE; sell: the position amount sold) */
    amountIn: bigint;
}
/** a note the desk split off for a future buy ticket (waiting for the insert rule before it can be proved) */
export interface SplitReservation {
    /** lower-case 0x commitment of the split's first output */
    commitment: string;
    /** its amount (ticket size + fee), decimal string */
    amount: string;
    /** unix ms of the split */
    at: number;
}
export declare class TicketDesk {
    private readonly h;
    private readonly o;
    private tickets;
    private splits;
    private loaded?;
    /** per-process salt of the random extra wait per note (see minInsertsBeforeProve) */
    private readonly jitterSalt;
    private seen?;
    private window?;
    private busy;
    constructor(h: TicketDeskHost, o?: TicketDeskOptions);
    /** true when the deployment has a ticket adapter */
    get available(): boolean;
    load(): Promise<void>;
    private save;
    /** tickets in the store (ready, submitted, used and dead ones until they are cleaned up) */
    list(): Promise<TicketRecord[]>;
    /**
     * commitments (lower-case hex) other spends should leave alone: notes backing ready tickets, and notes the desk split
     * off for a ticket that cannot be proved yet (the insert rule makes it wait; spending it would restart the wait).
     * The split reservations live in the wallet's encrypted store (they survive reloads). Another device of the same
     * seed does not see them: it only avoids such notes by their size (ticketSizedNote, see SottoVaultWallet's pick).
     */
    reserved(): Set<string>;
    /** the split outputs held for future tickets (for a UI / tests) */
    splitReservations(): SplitReservation[];
    /**
     * ready tickets per kind / size, with their health right now. `coolingUntil` (unix ms): the last order failed, the
     * ticket rests until then (show it as "cooling down", not as ready).
     */
    stock(): Promise<{
        kind: 'buy' | 'sell';
        tokenIn: Address;
        amount: bigint;
        sellFractionBps?: number;
        health: string;
        coolingUntil?: number;
    }[]>;
    private adapter;
    private policy;
    private tree?;
    /**
     * Chain view for ticket health. `maxAgeMs` > 0 reuses tree counters read within that time (the click path: no RPC
     * round trip; a few roots of staleness are covered by the ticket's safety margin of 40 roots).
     */
    private view;
    private refreshTree;
    /**
     * Keep the click path free of network reads: call when a trade screen opens and every ~1-2 s while it is open
     * (loads the store and refreshes the tree counters).
     */
    warm(): Promise<void>;
    private watchTokens;
    private watchedKeys;
    /**
     * Keep background quotes (the wallet's QuoteBook) for trading `token` with its tickets: WHYPE -> token for the size
     * of every ready buy ticket and token -> WHYPE for the amount of every ready sell ticket of the token (the selected
     * size without a ticket is covered by the quick trade's prepared swap). Kept in sync as tickets are proved / used. Call when the token's trade screen opens, unwatchToken when it
     * closes. Without a quote book (host.quotes) it does nothing.
     */
    watchToken(token: Address): Promise<void>;
    unwatchToken(token: Address): void;
    /** the QuoteBook entries trading `token` needs right now (see watchToken) */
    watchSizes(token: Address): QuoteKey[];
    private syncWatch;
    /**
     * One round of upkeep: drop dead tickets, re-prove old ones, prove missing buy tickets, split a big note when no
     * note fits, prove sell tickets for positions. At most `maxProofs` proofs (default 1) and one split per call, so
     * it can run on a timer without hogging the CPU. Returns what it did.
     */
    provision(o?: {
        maxProofs?: number;
    }): Promise<string[]>;
    private provisionOnce;
    /** random extra inserts (0..max) a note waits before a ticket is proved on it, fixed per note in this process */
    private jitter;
    private oldEnough;
    /**
     * Ticket ids executed recently (TicketSwap events of the last SEEN_BLOCKS blocks, one getLogs on the adapter with
     * no topic filter, so the query names no ticket). Cached; an RPC failure yields an empty set (random 32-byte nonces
     * make a repeat practically impossible anyway: this is defence in depth).
     */
    private seenOnChain;
    /**
     * adapterData of a new ticket with a fresh random nonce (privacy audit #1): never a counter, and never an id this
     * wallet already holds or that was seen executed on chain.
     */
    private newTicketData;
    private proveBuy;
    private proveSell;
    private record;
    /** buy `tokenOut` with a ready buy ticket of exactly `size` WHYPE, or null when there is none */
    buy(tokenOut: Address, size: bigint, o?: TicketClickOptions): Promise<TicketTrade | null>;
    /** sell through a ready sell ticket of `token` (`fractionBps` of one position), or null when there is none */
    sell(token: Address, fractionBps?: number, o?: TicketClickOptions): Promise<TicketTrade | null>;
    private execute;
}
