/**
 * Honeypot and tax check by simulation: a buy, a transfer and a sell, run in one `eth_call` against the live chain
 * with a state override (TokenProbe code + HYPE balance at a throwaway address). Nothing is sent on-chain.
 *
 *   const r = await simulateTrade(client, token, { whype })   // Montra launches directly, anything else via KyberSwap
 *   r.canSell, r.buyTaxPct, r.transferTaxPct, r.sellTaxPct, r.findings
 *
 * Taxes are measured against the venue's own quote, so pool fees are not counted as tax; what is left is what the
 * token itself takes (or blocks).
 */
import { type Address, type Hex, type PublicClient } from 'viem';
import type { Finding } from './scanner.js';
export declare const PROBE_ADDRESS: "0x00000000000000000000000000000000001e7e00";
export interface ProbeCall {
    target: Address;
    data: Hex;
    value: bigint;
    approveToken: Address;
    approveAmount: bigint;
}
type ProbeResult = {
    buyOk: boolean;
    bought: bigint;
    transferOk: boolean;
    transferSent: bigint;
    transferReceived: bigint;
    sellOk: boolean;
    sold: bigint;
    sellOutNative: bigint;
    sellOutToken: bigint;
    buyError: Hex;
    sellError: Hex;
};
export interface TradeSimulation {
    venue: string | null;
    buyOk: boolean;
    canSell: boolean;
    buyTaxPct: number | null;
    transferTaxPct: number | null;
    sellTaxPct: number | null;
    error?: string;
    findings: Finding[];
}
export declare function runTokenProbe(client: PublicClient, token: Address, whype: Address, wrapNative: bigint, buy: ProbeCall, sell: ProbeCall, sellOutToken: Address): Promise<ProbeResult>;
/** Simulate buy -> transfer -> sell of `token` with `amountIn` HYPE (default 0.01) */
export declare function simulateTrade(client: PublicClient, token: Address, o: {
    whype: Address;
    amountIn?: bigint;
    v3Quoter?: Address;
}): Promise<TradeSimulation>;
export {};
