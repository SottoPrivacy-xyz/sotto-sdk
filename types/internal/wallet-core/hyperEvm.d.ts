/**
 * Swap screen, "To network: HyperEVM": a private send of USDC from the vault to an address on HyperEVM (chain 999),
 * through the deployed perps bridge, the bridge keeper and Relay (SDK hyperEvmSend.ts). Runs where the keys are (the
 * extension's worker, the site wallet's worker); the page only sees amounts, addresses and job states.
 *
 *   quote(amount, recipient, { asset })  the recipient gets USDC or native HYPE (Relay's solver converts; the private
 *                             balance pays USDC either way; for HYPE the least accepted comes from Hyperliquid's price)
 *   quote(...)                plan (one-time Out forwarder, random transfer index) + Relay quote through the keeper's
 *                             quote proxy, checked before anything is signed; the cost breakdown for the user
 *   send(quoteId)             keeper job first (it waits for the money), then the private vault transaction
 *   jobs()                    the sends of this wallet with the keeper's view (forwarded / refunded)
 *
 * The caller rounds the amount first (vault exitPreview) so the public payout does not repeat an exact private amount.
 * Nothing here needs a contract or keeper change: the keeper runs it as an ordinary Out job.
 *
 * Several tabs share the list of sends: every change reads it again and writes it in one turn under a lock (`change`), and no
 * network request runs in there.
 */
import { type Address, type Hex } from 'viem';
import { type SottoKeys, type KVStore, type HyperEvmAsset } from '../sdk/index.js';
export declare const HYPEREVM_NOTE = "Arrives publicly on HyperEVM. The link to your wallet stays hidden: it leaves the shared vault through a one-time address, not from your address.";
export interface HyperEvmDeps {
    keys: SottoKeys;
    /** encrypted device store */
    store: KVStore;
    chainId: number;
    keeperUrl?: string;
    /** Hyperliquid info API (the wallet's HL proxy): the HYPE price that bounds a HYPE payout */
    hlApi?: string;
    deployment?: Record<string, unknown>;
    vault?: {
        spendToAdapter(token: Address, amount: bigint, adapter: Address, adapterData: Hex, o?: {
            allowVisibleFee?: boolean;
            repeatOf?: string;
            since?: number;
        }): Promise<Hex>;
        /** how the relayer fee would be paid now (a private WHYPE gas note keeps the token hidden) */
        feePreview?(token: Address, kind: 'swap'): Promise<{
            via: 'gas-note' | 'token';
            fee: bigint;
            feeToken: Address;
        }>;
    };
    chain?: {
        forwarderCodeHash(bridge: Address): Promise<Hex>;
        feeBps(bridge: Address): Promise<bigint>;
    };
    fetch?: typeof fetch;
    now?: () => number;
}
export interface HyperEvmJob {
    id: string;
    recipient: Address;
    /** USDC (base units) that went into the bridge */
    amount: string;
    /** what the recipient gets (absent on sends made before HYPE payouts: USDC) */
    asset?: HyperEvmAsset;
    forwarder: Address;
    transferIndex: number;
    /** 'submitting' with an `error`: the private payment was handed over without a clear answer and may still go through */
    stage: 'submitting' | 'sent' | 'forwarded' | 'refunded' | 'failed';
    vaultTx?: Hex;
    /** unix seconds: the keeper forwards nothing after it */
    deadline?: number;
    error?: string;
    createdAt: number;
    updatedAt: number;
}
export declare class HyperEvmBridge {
    private readonly d;
    private readonly f;
    private readonly now;
    private readonly lock;
    private quotes;
    constructor(d: HyperEvmDeps);
    private get storeKey();
    /** payout assets this wallet can quote now (HYPE needs the Hyperliquid price) */
    assets(): HyperEvmAsset[];
    /** USD per HYPE from Hyperliquid (allMids through the wallet's HL proxy) */
    private hypePrice;
    availability(): {
        ok: true;
    } | {
        ok: false;
        reason: string;
    };
    private ends;
    /** plan + checked Relay quote + costs; nothing is signed or sent */
    quote(amountUsdc: string, recipient: Address, o?: {
        asset?: HyperEvmAsset;
    }): Promise<{
        id: string;
        recipient: `0x${string}`;
        expiresAt: number;
        /** what arrives: expectedArrival / minArrival are in this asset (USDC 6 decimals, HYPE 18) */
        asset: HyperEvmAsset;
        assetDecimals: number;
        /** true: no free private HYPE, the relayer fee would be paid in USDC (visible): send only with allowVisibleFee */
        feeVisible: boolean;
        costs: {
            relayerFee?: string | undefined;
            relayerFeeToken?: string | undefined;
            amount: string;
            vaultOutflow: string;
            bridgeFee: string;
            keeperFee: string;
            relayFee: string;
            expectedArrival: string;
            minArrival: string;
            /** USDC that leaves the private balance in all (vault outflow + a USDC relayer fee when there is one) */
            total: string;
        };
    }>;
    /** confirm: keeper job first (it waits for the money), then the private vault transaction */
    /**
     * `allowVisibleFee`: the user agreed to pay the relayer fee in USDC (no private HYPE); otherwise that is refused.
     * `since`: when the user asked for it (unix ms, default: now), see the SDK's SendOptions
     */
    send(quoteId: string, o?: {
        allowVisibleFee?: boolean;
        since?: number;
    }): Promise<HyperEvmJob>;
    /** this wallet's sends, newest first, with the keeper's view of the ones still moving */
    jobs(): Promise<HyperEvmJob[]>;
    private list;
    /** one change of the list under its lock; `fn` cannot wait for anything */
    private change;
    private update;
    private keeper;
    private keeperGet;
}
