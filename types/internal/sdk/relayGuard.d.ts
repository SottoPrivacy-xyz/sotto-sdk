/**
 * Wallet-side guard against a dishonest (or compromised) relayer: the relayer quotes its own fee and names its own
 * payee address, and background upkeep (maintain, ticket provisioning, the privacy queue) signs those quotes without
 * a user looking at them. So the wallet:
 *
 *  - pins the relayer address: `deployment.relayer`, else an explicit allowlist (`relayers` wallet option). Any other
 *    address the relayer reports is refused (RELAYER_NOT_TRUSTED).
 *  - caps every fee independently of the relayer: its OWN eth_gasPrice read x the shared gas table (relayFees.ts)
 *    x `multiplier` (default 2), rounded up the fee ladder, so a legit bucketed quote (gas x price x 1.3, bucketed)
 *    always fits; plus an absolute ceiling per token. Tokens the wallet cannot price itself (USDC, main tokens) only
 *    have the absolute ceiling (`perToken`; default: a few USDC for the deployment's USDC). A token without any
 *    ceiling is never used to pay a fee (RELAYER_FEE_UNPRICEABLE): pay from a WHYPE gas note instead.
 *    Above the cap: RELAYER_FEE_TOO_HIGH.
 */
import { type Address, type PublicClient } from 'viem';
export type RelayGuardCode = 'RELAYER_FEE_TOO_HIGH' | 'RELAYER_FEE_UNPRICEABLE' | 'RELAYER_NOT_TRUSTED';
export declare class RelayGuardError extends Error {
    readonly code: RelayGuardCode;
    constructor(code: RelayGuardCode, message: string);
}
export declare const isRelayGuardError: (e: unknown, code?: RelayGuardCode) => e is RelayGuardError;
export interface FeeCapOptions {
    /** cap = bucketUp(gas units x the wallet's own gas price x multiplier); default 2 (the relayer charges x1.3) */
    multiplier?: number;
    /** absolute ceiling of a fee in WHYPE (wei), whatever the gas price says; default 0.05 WHYPE */
    maxWei?: bigint;
    /**
     * absolute ceiling per fee token, in token units (overrides `maxWei` for WHYPE). Tokens not listed here (and not
     * WHYPE / the deployment's USDC) can not pay a relayer fee.
     */
    perToken?: Record<string, bigint>;
    /** the deployment's USDC: ceiling in whole USDC when `perToken` has none; default 5 */
    usdcCeiling?: number;
    /** gas-drop units the wallet accepts inside a `withdraw_gas` fee (the relayer's GAS_DROP_UNITS); default GAS_DROP_UNITS (3.9M) */
    gasDropUnits?: bigint;
    /** gas price readings are remembered this long and the cap uses the highest (relayer fee tables are cached); default 10 min */
    gasPriceWindowMs?: number;
}
export declare const FEE_CAP_DEFAULTS: {
    readonly multiplier: 2;
    readonly maxWei: bigint;
    readonly usdcCeiling: 5;
    readonly gasDropUnits: 3900000n;
    readonly gasPriceWindowMs: number;
};
/** the relayer address to put into extData: the pinned one, else the reported one if it is allowlisted */
export declare function trustedRelayer(reported: string | undefined | null, o: {
    pinned?: unknown;
    allow?: readonly string[];
}): Address;
export interface FeeGuardHost {
    /** the wallet's own RPC (never the relayer's) */
    client?: Pick<PublicClient, 'getGasPrice'>;
    whype: Address;
    usdc?: Address;
    /** decimals of the deployment's USDC (for its default ceiling) */
    usdcDecimals?: () => Promise<number>;
    /** gas units per fee kind (VAULT_GAS or LEGACY_POOL_GAS) */
    gas: Record<string, bigint>;
    cap?: FeeCapOptions;
}
/** independent fee cap of one wallet (see the file comment) */
export declare class FeeGuard {
    private readonly h;
    private readings;
    constructor(h: FeeGuardHost);
    private get o();
    /** highest gas price read from the wallet's own RPC within the window (null when the RPC cannot tell) */
    gasPrice(): Promise<bigint | null>;
    private mul;
    /** cap in WHYPE wei for `kind` */
    capWei(kind: string): Promise<bigint>;
    /** highest fee the wallet pays in `token` for `kind` (token units), or null when it cannot bound it */
    cap(token: Address, kind: string): Promise<bigint | null>;
    /** throws unless the wallet may pay a fee in `token` at all */
    requirePriceable(token: Address, kind: string): Promise<bigint>;
    /** throws RELAYER_FEE_TOO_HIGH when `fee` is above the cap */
    check(token: Address, kind: string, fee: bigint): Promise<bigint>;
}
