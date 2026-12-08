/**
 * HTTP clients for the Sotto indexer and relayer.
 *
 * Privacy model: the indexer never learns which notes, nullifiers, keys or addresses belong to a user. Every client
 * downloads the SAME data (all commitments + encrypted outputs, all nullifiers, all tokens) in aligned, cacheable
 * pages, and every check ("is my note spent?", "which tokens do I hold?") runs locally. `spent()` and
 * `nullifierSpends()` keep their old signatures but no longer send nullifiers anywhere.
 *
 * Runs in browsers, MV3 service workers and node: only `fetch`, no DOM / window / EventSource. Pass `fetch` to route
 * requests through your own transport (an onion service, an OHTTP relay, a proxy); see docs/EXTENSION.md.
 */
import type { ExtData, ProofArgs } from './transaction.js';
import type { VaultExtData, VaultProofArgs } from './vaultTx.js';
export interface IndexedCommitment {
    index: number;
    commitment: string;
    encryptedOutput: string;
    /** set for proofless shields: the public deposited amount */
    shieldAmount?: string;
    /** block and transaction that created the leaf (tx may be missing on databases indexed before v2) */
    block?: number;
    tx?: string;
}
export interface IndexedNullifier {
    /** position in the pool's nullifier stream (0, 1, 2 ... in chain order) */
    seq: number;
    nullifier: string;
    block: number;
    tx?: string;
}
export interface PoolInfo {
    pool: `0x${string}`;
    token: `0x${string}`;
    symbol: string;
    decimals: number;
    leaves: number;
}
export interface TokenInfo {
    token: `0x${string}`;
    symbol: string;
    decimals: number;
    enabled: boolean | null;
    blocked: boolean;
    /** number of public deposits of this token into the vault (anonymity hint) */
    deposits?: number;
}
export interface QueuedExit {
    id: number;
    token: `0x${string}`;
    recipient: `0x${string}`;
    amount: string;
    releaseAt: number;
    /** held by the guardian right now (a stop expires on its own at `stoppedUntil`) */
    stopped: boolean;
    /** unix seconds; 0 = never stopped. A stop holds an exit at most 24 h and only once */
    stoppedUntil: number;
    done: boolean;
    block: number;
    tx?: string;
}
/** one push from /v1/stream: what the indexer just added (the same message goes to every subscriber) */
export interface StreamUpdate {
    syncedBlock: string;
    pools?: Record<string, {
        leaves: number;
        nullifiers: number;
    }>;
    commitments?: (IndexedCommitment & {
        pool: string;
    })[];
    nullifiers?: (IndexedNullifier & {
        pool: string;
    })[];
    exits?: boolean;
}
export interface ClientOptions {
    /** custom transport (Tor / OHTTP / proxy). Defaults to globalThis.fetch */
    fetch?: typeof fetch;
    /** extra headers (e.g. an API key of a self-hosted proxy). Never put user data here. */
    headers?: Record<string, string>;
    /**
     * a read without a complete answer after this time fails (default: no limit). Not for submissions and the wait for an
     * inclusion, which have limits of their own
     */
    timeoutMs?: number;
    /**
     * relayer: a submission without a word that it was sent after this time fails (it may still be sent; default: no limit,
     * except for calls with limits of their own)
     */
    answerMs?: number;
}
/** page size of the indexer's /commitments and /nullifiers (fixed by the server) */
export declare const INDEXER_PAGE = 1000;
/** `ask`, or the error `late` after `ms`: the body of the answer counts too, and a custom fetch may ignore the signal */
export declare function bounded<T>(ask: (signal: AbortSignal) => Promise<T>, ms: number, late: string): Promise<T>;
/** Indexer: serves every commitment, encrypted note and nullifier to everyone. It never learns which are yours. */
export declare class IndexerClient {
    readonly url: string;
    private readonly f;
    private readonly headers;
    /** local copy of each pool's nullifier stream (downloaded once, then incrementally) */
    private nulls;
    private readonly timeoutMs?;
    constructor(url: string, o?: ClientOptions);
    pools(): Promise<PoolInfo[]>;
    /** every token the indexer has seen (symbol, decimals): look tokens up locally instead of asking an RPC */
    tokens(): Promise<TokenInfo[]>;
    vault(): Promise<{
        vault: string;
        leaves: number;
        nullifiers: number;
        syncedBlock: string;
    }>;
    /** every queued large exit of the vault (public data; filter for your recipients locally) */
    exits(): Promise<QueuedExit[]>;
    /** all leaves from index `from` on (pages are aligned on the server; rows before `from` are dropped here) */
    commitments(pool: string, from?: number): Promise<IndexedCommitment[]>;
    /** the leaves from index `from` to the end of its page (pages are aligned on the server); `complete`: more may follow */
    commitmentsPage(pool: string, from: number): Promise<{
        rows: IndexedCommitment[];
        complete: boolean;
    }>;
    /** all nullifiers spent in `pool` from stream position `from` on */
    nullifiers(pool: string, from?: number): Promise<IndexedNullifier[]>;
    private setOf;
    /**
     * bring the local nullifier set of `pool` up to date (downloads only what is new). `verify`: the local set came from
     * a device cache: the download starts one row earlier and that row must be the local last one, else the set is
     * downloaded again from the start (another indexer history).
     */
    syncNullifiers(pool: string, o?: {
        verify?: boolean;
    }): Promise<number>;
    /** the contiguous local nullifier stream of `pool` (lower-case hex, stream order), e.g. for a device cache */
    nullifierValues(pool: string): string[];
    /**
     * start the local set of `pool` from a device cache (`values` in stream order). Only into an empty stream (nullifiers
     * marked spent locally are kept). Block / tx of these rows are unknown (0 / none).
     */
    restoreNullifiers(pool: string, values: string[]): boolean;
    /** forget the local stream of `pool` (local marks of the wallet's own spends are kept) */
    resetNullifiers(pool: string): void;
    /** add nullifiers learned elsewhere (the live stream, a receipt): only contiguous rows are taken */
    addNullifiers(pool: string, rows: IndexedNullifier[]): void;
    /** take back a local mark that came from transaction `tx` (what the indexer served stays) */
    unmarkSpentLocally(pool: string, nullifiers: string[], tx: string): void;
    /** mark nullifiers as spent locally right after our own transaction (before the indexer has seen it) */
    markSpentLocally(pool: string, nullifiers: string[], block?: number, tx?: string): void;
    /** spent status from the local set only (no network: call syncNullifiers first) */
    spentLocal(pool: string, nullifiers: string[]): boolean[];
    /** Is each nullifier spent? Checked against the locally synced set: nothing about them is sent. */
    spent(pool: string, nullifiers: string[]): Promise<boolean[]>;
    /** where each nullifier was spent: { block, tx } or null if unspent (local lookup) */
    nullifierSpends(pool: string, nullifiers: string[]): Promise<({
        block: number;
        tx: string | null;
    } | null)[]>;
    /**
     * The transaction that spent the first spent one of `nullifiers` (as the indexer says: check its receipt), or null when
     * none is spent. Rows restored from a device cache have no transaction: their page (the same for everyone) is read again.
     */
    spentBy(pool: string, nullifiers: string[]): Promise<{
        nullifier: string;
        tx: string | null;
    } | null>;
    /** Meme terminal: a page of New / Trending / Graduated (Montra), with Sotto pool + scanner verdict per token */
    memes(list?: 'new' | 'trending' | 'graduated', page?: number): Promise<any>;
    /** Meme terminal: Montra stats, scanner report, holder distribution (bubble map) and early buyers for a token */
    meme(token: string): Promise<any>;
    /** public phishing lists, to check domains locally (an extension should not send every visited site anywhere) */
    phishingLists(): Promise<{
        blocked: string[];
        allowed: string[];
        loadedAt?: string;
    }>;
    /**
     * Live stream of new leaves and nullifiers (server-sent events over fetch, so it also works in MV3 service workers
     * where EventSource does not exist). The stream takes no parameters: every subscriber gets the same bytes.
     * Reconnects by itself; call close() to stop.
     */
    stream(onUpdate: (u: StreamUpdate, event: 'hello' | 'update' | 'head') => void, o?: {
        onError?: (e: unknown) => void;
        retryMs?: number;
    }): {
        close(): void;
    };
    private pqKeys;
    /** number of ML-KEM keys in the directory (sets the bucket size of a lookup) */
    pqKeyCount(): Promise<number>;
    /**
     * The ML-KEM-768 public key whose SHA3-256 is `keyHash` (a `sotto2` address's last part). Downloads the whole bucket
     * of keys sharing the hash's first pqBucketBits(count) bits (the same URL for every sender of that bucket) and picks
     * the match locally, so the indexer does not learn which address is paid. Only a key hashing to `keyHash` is
     * returned (the directory cannot substitute one); throws if none does (not published, or withheld).
     */
    pqKey(keyHash: Uint8Array): Promise<Uint8Array>;
    /**
     * Publish an ML-KEM-768 public key (content addressed: anyone may publish any key, it is checked by its hash).
     * An HTTP request, never a transaction: no public wallet is linked to it. Route it through `fetch` (Tor / OHTTP)
     * to hide the IP from the indexer.
     */
    publishPqKey(publicKey: Uint8Array): Promise<{
        hash: string;
        added: boolean;
    }>;
    private get;
}
export interface RelayerQuote {
    relayer: `0x${string}`;
    pool: `0x${string}`;
    fee: string;
    validForSeconds: number;
}
/** `withdraw_gas`: a withdrawal whose fee also pays a small native HYPE "gas drop" to the (fresh) recipient */
export type VaultKind = 'transfer' | 'withdraw' | 'withdraw_gas' | 'swap' | 'ticket';
export interface RelayerVaultQuote {
    relayer: `0x${string}`;
    vault: `0x${string}`;
    token: `0x${string}`;
    fee: string;
    validForSeconds: number;
}
/** the relayer's fee table: fees[kind][token] in token units, bucketed (the same numbers for every wallet) */
export interface RelayerFeeTable {
    relayer: `0x${string}`;
    vault: `0x${string}` | null;
    chainId: number;
    fees: Record<VaultKind, Record<string, string>>;
    /** wei of native HYPE a `withdraw_gas` withdrawal delivers to its recipient (the same for everybody) */
    gasDrop?: string;
    validForSeconds: number;
}
export interface RelayerStatus {
    status: 'pending' | 'success' | 'reverted';
    blockNumber?: string;
    /** logs of the included transaction (vault / pool events), so the wallet can update its tree without the indexer */
    logs?: {
        address: string;
        topics: string[];
        data: string;
        logIndex?: number;
    }[];
}
/** the relayer's own stage timings of a streamed submit */
export interface RelayerStreamTimings {
    checkMs?: number;
    simMs?: number;
    sendMs?: number;
    includeMs?: number;
    totalMs?: number;
}
/** inclusion of a submitted transaction: from the relayer's stream (`via: 'stream'`) or its long poll (`'poll'`) */
export interface RelayerInclusion extends RelayerStatus {
    timings?: RelayerStreamTimings;
    via: 'stream' | 'poll';
}
/**
 * A submit whose transaction the relayer has sent (hash known). `inclusion()` resolves when it is included: straight
 * from the same HTTP response when the relayer streams (`streamed`), else (old relayer, `pending` after 30 s, a cut
 * stream) through the status long poll `wait()`.
 */
export interface RelayerSubmitted {
    hash: `0x${string}`;
    gasDrop?: string;
    /** relayer timings up to the send (checkMs / simMs / sendMs); streamed relayers only */
    timings?: RelayerStreamTimings;
    streamed: boolean;
    inclusion(timeoutMs?: number): Promise<RelayerInclusion>;
}
/** what a relay submit answers: the old `{ hash }` (inclusion by long poll) or a RelayerSubmitted (streamed) */
export interface SubmitAnswer {
    hash: `0x${string}`;
    gasDrop?: string;
    timings?: RelayerStreamTimings;
    inclusion?: (timeoutMs?: number) => Promise<RelayerInclusion>;
}
/**
 * The relayer refuses these notes for a while because a transaction spending them reverted on-chain (HTTP 409, code
 * NOTES_COOLDOWN; escalating: 15 min, then 24 h, then until spent). Do not retry before `retryAfter`; then re-quote.
 */
export declare class RelayerCooldownError extends Error {
    readonly code = "NOTES_COOLDOWN";
    /** unix seconds */
    readonly retryAfter: number;
    constructor(retryAfter: number, detail?: string);
}
export declare const isRelayerCooldown: (e: unknown) => e is RelayerCooldownError;
/** Relayer: submits your proof from its own address and pays gas; its fee comes out of the shielded inputs. */
/**
 * Content type of the JSON bodies POSTed to the relayer. text/plain is a CORS "simple" request: a browser (site
 * wallet worker, page) sends it without a preflight OPTIONS, which would cost one more round trip to the server at
 * the click (~0.27 s from Europe to the relayer). The relayer parses the body as JSON whatever the type says.
 */
export declare const RELAYER_POST_TYPE = "text/plain;charset=UTF-8";
export declare class RelayerClient {
    readonly url: string;
    private readonly f;
    private readonly headers;
    private table?;
    private readonly timeoutMs?;
    private readonly answerMs?;
    constructor(url: string, o?: ClientOptions);
    info(): Promise<{
        relayer: `0x${string}`;
        chainId: number;
        hub: string;
        vault: string | null;
        gasBalance: string;
    }>;
    quote(pool: string, kind?: 'transfer' | 'withdraw' | 'swap' | 'swap_new_pool'): Promise<RelayerQuote>;
    submit(pool: string, args: ProofArgs, extData: ExtData): Promise<{
        hash: `0x${string}`;
    }>;
    /** forget the cached fee table (the next fees() / quoteVault() asks the relayer again) */
    dropFeeCache(): void;
    /** vault fee table for WHYPE / USDC and every kind (cached 15 s). Asking for it reveals nothing about you. */
    fees(): Promise<RelayerFeeTable>;
    /**
     * vault: relayer fee for `kind`, in units of `token`. WHYPE / USDC come from the shared fee table; other tokens are
     * quoted one by one, which tells the relayer the token, so the wallet only does that when the transaction names
     * the token anyway (fee paid from the main notes).
     */
    quoteVault(token: string, kind?: VaultKind): Promise<RelayerVaultQuote>;
    /** `gasDrop`: a withdrawal to a fresh address whose fee was quoted as `withdraw_gas` (see the relayer) */
    submitVault(args: VaultProofArgs, extData: VaultExtData, o?: {
        gasDrop?: boolean;
    }): Promise<{
        hash: `0x${string}`;
        gasDrop?: string;
    }>;
    /** pre-proved trade ticket + its signed click-time order (docs/TICKETS.md) */
    submitTicket(args: VaultProofArgs, extData: VaultExtData, order: unknown, signature: `0x${string}`): Promise<{
        hash: `0x${string}`;
    }>;
    /**
     * submitVault with a streamed answer (`?stream=1`): resolves as soon as the relayer has SENT the transaction, and
     * the returned `inclusion()` resolves at inclusion from the same response (no second round trip for a status
     * poll). Errors before the send are thrown exactly like submitVault (HTTP status + JSON body, NOTES_COOLDOWN as
     * RelayerCooldownError). An older relayer answers plain JSON: then `inclusion()` is the long poll `wait()`.
     * `timeoutMs`: give up when it has not said 'sent' by then (it may still send it); default: no limit.
     */
    submitVaultStream(args: VaultProofArgs, extData: VaultExtData, o?: {
        gasDrop?: boolean;
        timeoutMs?: number;
    }): Promise<RelayerSubmitted>;
    /** submitTicket with a streamed answer (see submitVaultStream) */
    submitTicketStream(args: VaultProofArgs, extData: VaultExtData, order: unknown, signature: `0x${string}`, o?: {
        timeoutMs?: number;
    }): Promise<RelayerSubmitted>;
    /**
     * Keep the HTTP keep-alive connection to the relayer open (TLS + TCP set up before the click): one cheap GET of the
     * shared fee table (cached by the relayer, the same bytes for everyone; it also refreshes the local fee cache).
     * Never throws. Call it when a trade / send screen opens and on a timer (~every 20-30 s) while it is open.
     */
    warm(): Promise<void>;
    /** the fee table if one was fetched within the cache time (no network), else undefined */
    cachedFees(): RelayerFeeTable | undefined;
    private postStream;
    private openStream;
    /** `waitMs` > 0: long poll, the relayer answers as soon as the transaction is included (or `pending` after waitMs) */
    status(hash: string, waitMs?: number): Promise<RelayerStatus>;
    /** aggregate relayer latency (request -> sent -> included), per kind */
    metrics(): Promise<unknown>;
    wait(hash: string, timeoutMs?: number, pollMs?: number): Promise<RelayerStatus>;
    private pqKeys;
    /** number of ML-KEM keys in the directory (sets the bucket size of a lookup) */
    pqKeyCount(): Promise<number>;
    /**
     * The ML-KEM-768 public key whose SHA3-256 is `keyHash` (a `sotto2` address's last part). Downloads the whole bucket
     * of keys sharing the hash's first pqBucketBits(count) bits (the same URL for every sender of that bucket) and picks
     * the match locally, so the indexer does not learn which address is paid. Only a key hashing to `keyHash` is
     * returned (the directory cannot substitute one); throws if none does (not published, or withheld).
     */
    pqKey(keyHash: Uint8Array): Promise<Uint8Array>;
    /**
     * Publish an ML-KEM-768 public key (content addressed: anyone may publish any key, it is checked by its hash).
     * An HTTP request, never a transaction: no public wallet is linked to it. Route it through `fetch` (Tor / OHTTP)
     * to hide the IP from the indexer.
     */
    publishPqKey(publicKey: Uint8Array): Promise<{
        hash: string;
        added: boolean;
    }>;
    private get;
    private post;
}
