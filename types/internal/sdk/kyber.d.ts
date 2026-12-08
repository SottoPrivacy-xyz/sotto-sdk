import { type Address, type Hex } from 'viem';
import type { Route } from './uniswap.js';
/**
 * KyberSwap Aggregator on Elysium (chain slug "elysium"): routes across every DEX it indexes on the chain
 * (Uniswap v2/v3/v4 incl. hooked v4 pools such as ElysPump and Montra, Ramses v3, ...).
 * The router pulls ERC-20 input with a plain approve, so the SwapAdapter uses its approve path (no Permit2).
 * Privacy: the API sees the pair, the amount and the adapter as sender/recipient, never the user's address. The
 * amount and pair of the swap that follows are public, so a direct call lets KyberSwap match the caller's IP to the
 * private swap: wallets pass `quoteProxyUrl` (services/bridge-keeper `/v1/swap/kyber/*`, KyberSwap then sees our
 * server's IP). The client sends no `x-client-id` (privacy audit #4); the proxy may add one server-side. Without a
 * proxy URL the API is called directly (fallback, e.g. local tests). `fetchImpl` is the SDK's transport hook
 * (Tor / OHTTP).
 */
export declare const KYBER: {
    readonly api: "https://aggregator-api.kyberswap.com/elysium/api/v1";
    readonly router: "0x6131B5fae19EA4f9D964eAc0408E4408b66337b5";
    /** integrator id: only the server-side proxy may send it (KYBER_CLIENT_ID); clients never do */
    readonly clientId: "sotto";
};
/** base URL of the KyberSwap API: our quote proxy when configured, else KyberSwap itself */
export declare const kyberBase: (quoteProxyUrl?: string) => string;
export declare function kyberRoute(opts: {
    tokenIn: Address;
    tokenOut: Address;
    amountIn: bigint;
    adapter: Address;
    fetchImpl?: typeof fetch;
    /** services/bridge-keeper base URL: quote through its /v1/swap/kyber proxy (recommended for wallets) */
    quoteProxyUrl?: string;
}): Promise<Route | null>;
/**
 * Encodes the swap: sender and recipient are the SwapAdapter, minOut enforced through slippageTolerance + adapter check.
 * The answer must name the known router and stay above the slippage floor of the quoted amount; the calldata itself
 * (desc.dstReceiver = the adapter, tokens, no fee receivers) is checked by assertRouteRecipient (routeCheck.ts).
 */
export declare function kyberBuild(route: Route, opts: {
    adapter: Address;
    slippageBps: number;
    deadline: bigint;
    fetchImpl?: typeof fetch;
    quoteProxyUrl?: string;
}): Promise<{
    target: Address;
    callData: Hex;
    nativeIn: boolean;
    nativeOut: boolean;
    usePermit2: boolean;
    amountOut: bigint;
}>;
