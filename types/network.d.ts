import type { Address } from 'viem';
import type { Services } from './types.js';
/** a network the client can run on: chain, contracts, services */
export interface NetworkPreset {
    chainId: number;
    name: string;
    /** default Elysium RPC (pass your own `rpcUrl` for bots) */
    rpcUrl: string;
    explorer?: string;
    /** deployment file of the Sotto contracts (hub, vault, adapters, WHYPE, USDC...) */
    deployment: Record<string, unknown> & {
        WHYPE: Address;
        USDC: Address;
        vault: Address;
    };
    services: Services;
    /** Sotto's Hyperliquid builder address (0.025 % builder fee on perps orders) */
    builder?: Address;
}
/**
 * The deployment fields the client reads: contracts it calls or checks, tokens, the pinned relayer, fee and price
 * parameters. Nothing else ships (no admin / treasury / deployer / role addresses).
 */
export declare const DEPLOYMENT_FIELDS: readonly ["chainId", "deployBlock", "hub", "registry", "registryV2", "vault", "vaultSwapAdapter", "ticketSwapAdapter", "sessionFundingAdapter", "perpsBridge", "perpsBridgeFeeBps", "swapFeeBps", "relayer", "WHYPE", "USDC", "v3Quoter", "hypeUsdCents", "rootHistorySize"];
export declare function pickDeployment(d: Record<string, unknown>): NetworkPreset['deployment'];
/** the public Sotto services */
export declare const PUBLIC_SERVICES: Services;
/** Elysium mainnet (chain 99901), the contracts deployed 2026-12-01 */
export declare const MAINNET: NetworkPreset;
