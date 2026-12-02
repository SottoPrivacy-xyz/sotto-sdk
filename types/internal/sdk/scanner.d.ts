import { type Address, type Hex, type PublicClient } from 'viem';
/**
 * Sotto Scanner: free safety checks for tokens, sites, approvals and transactions (the traffic entry point).
 * Everything runs from public chain data; nothing here needs or reveals the user's private notes.
 */
export type Verdict = 'safe' | 'caution' | 'danger';
export interface Finding {
    level: Verdict;
    code: string;
    message: string;
}
export declare const CANONICAL: Record<string, Address>;
export declare function pushedSelectors(code: Hex): Set<string>;
export declare function bytecodeFindings(code: Hex): Finding[];
export interface TokenReport {
    address: Address;
    verdict: Verdict;
    name?: string;
    symbol?: string;
    decimals?: number;
    totalSupply?: string;
    owner?: Address | null;
    montraLaunch: boolean;
    findings: Finding[];
}
/** Token check: canonical vs fake, owner powers, proxy, risky functions, Montra launch info */
export declare function checkToken(client: PublicClient, token: Address): Promise<TokenReport>;
/** Montra holder data for the terminal (top holders share = bundle / bubble-map input) */
export declare function montraHolderStats(token: Address, fetchImpl?: typeof fetch): Promise<{
    holders: any;
    creator: any;
    liquiditySealed: any;
    stats: any;
    firstBuy: any;
} | null>;
export declare const OFFICIAL_DOMAINS: string[];
export interface DomainReport {
    host: string;
    verdict: Verdict;
    findings: Finding[];
}
/** Site check: official domains, lookalikes (typos, homoglyphs, brand words on foreign domains), punycode */
export declare function checkDomain(input: string, extraBlocklist?: string[] | Set<string>, extraOfficial?: string[], allowlist?: Set<string>): DomainReport;
/** Public phishing lists: MetaMask eth-phishing-detect (blacklist + whitelist) and ScamSniffer's domain list */
export declare const PHISHING_LIST_URLS: {
    readonly metamask: "https://raw.githubusercontent.com/MetaMask/eth-phishing-detect/main/src/config.json";
    readonly scamsniffer: "https://raw.githubusercontent.com/scamsniffer/scam-database/main/blacklist/domains.json";
};
export declare function loadPhishingLists(fetchImpl?: typeof fetch): Promise<{
    blocked: Set<string>;
    allowed: Set<string>;
    sources: Record<string, string | number>;
    loadedAt: number;
}>;
export declare const KNOWN_SPENDERS: Record<string, string>;
export interface ApprovalItem {
    token: Address;
    symbol?: string;
    spender: Address;
    spenderLabel?: string;
    allowance: string;
    unlimited: boolean;
    revoke: {
        to: Address;
        data: Hex;
    };
}
/**
 * Lists live ERC-20 approvals of `owner` by scanning Approval logs (owner = topic1) and re-reading allowance().
 * Use a private RPC: the public Elysium RPC caps eth_getLogs at 2,000 blocks.
 */
export declare function scanApprovals(client: PublicClient, owner: Address, fromBlock: bigint, step?: bigint): Promise<ApprovalItem[]>;
export declare function explainCall(tx: {
    to: Address;
    data?: Hex;
    value?: bigint;
}): {
    selector: string;
    function: string;
    verdict: Verdict;
    findings: Finding[];
};
/** Simulation: what the transaction would do, via eth_call (reverts are reported; balance diffs need a tracing RPC) */
export declare function simulateCall(client: PublicClient, tx: {
    from: Address;
    to: Address;
    data?: Hex;
    value?: bigint;
}): Promise<{
    ok: true;
    reason?: undefined;
} | {
    ok: false;
    reason: any;
}>;
