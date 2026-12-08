/**
 * Quote-load reducers (one open token panel used to send several hundred quote RPC calls per minute through the
 * keeper's /v1/swap/rpc):
 *
 *  - `discovered(client, key, ttlMs, f)`: venue DISCOVERY results (is this a Montra HYPE launch, which launch pools
 *    exist for a token, a quoter the proxy refuses) are remembered per quote client for a few minutes. Discovery
 *    answers change rarely (a new pool, a graduation); prices are never cached here.
 *  - `quoteTransport(http(url, { batch: true }))`: identical read calls (eth_call / eth_getCode / eth_chainId /
 *    eth_blockNumber with the same params) made while one is in flight, or within `ttlMs` (default 1 s) of its answer,
 *    share that answer. Several quote entries refreshed in the same tick ask the same things.
 *  - `coalescingFetch(fetch)`: the same for identical GETs (KyberSwap routes, Montra token lookups through the proxy).
 *
 * Privacy: nothing new is sent anywhere; fewer identical requests go to the same servers.
 */
import type { Transport } from 'viem';
import type { Route } from './uniswap.js';
/** how long venue discovery answers (launch recognition, pool existence) are remembered */
export declare const DISCOVERY_TTL_MS: number;
/** the same route with a new output (build / requote carried over), or null when there is none */
export declare const withOut: (r: Route, amountOut: bigint) => Route | null;
/** turn the discovery cache off / on (benchmarks of the previous behaviour; tests) and clear it */
export declare function setDiscoveryCache(on: boolean): void;
/** forget every remembered discovery answer (all clients) */
export declare function clearDiscoveryCache(): void;
/**
 * `f()` once per `ttlMs` for this client and key (concurrent callers share the request). A failure is remembered for
 * `errTtlMs` (default: not at all) and rethrown to every caller meanwhile; `keep(value)` false: not remembered.
 */
export declare function discovered<T>(client: unknown, key: string, ttlMs: number, f: () => Promise<T>, o?: {
    errTtlMs?: number;
    keep?: (v: T) => boolean;
}): Promise<T>;
/**
 * Wrap a viem transport so identical read calls share one request: while one is in flight, and for `ttlMs` (default
 * 1000 ms) after its answer. Errors are not kept. Everything else passes through unchanged.
 */
export declare function quoteTransport(inner: Transport, o?: {
    ttlMs?: number;
    max?: number;
}): Transport;
/** a quote service without a complete answer after this time is left out */
export declare const QUOTE_MS = 10000;
/**
 * A fetch whose identical GETs (same URL, no body) share one response while in flight and for `ttlMs` (default 1 s)
 * after it; each caller gets its own clone. Other requests pass through.
 */
export declare function coalescingFetch(f: typeof fetch, o?: {
    ttlMs?: number;
}): typeof fetch;
