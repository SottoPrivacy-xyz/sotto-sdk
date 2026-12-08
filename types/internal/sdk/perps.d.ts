import { type Address, type Hex } from 'viem';
import { type PrivateKeyAccount } from 'viem/accounts';
import { SottoKeys } from './keys.js';
import { Note } from './note.js';
/**
 * Private Hyperliquid accounts (PerpEscrow v0).
 * Each private perp account is a fresh EVM key derived from the Sotto spending key, so it is recoverable from the
 * seed but unlinkable to the user's public wallet. It is funded by a solver on HyperCore, never by the user.
 */
export declare const HL: {
    readonly api: "https://api.hyperliquid.xyz";
    readonly signatureChainId: "0xa4b1";
    readonly nominalsUsdc: readonly [100, 500, 1000, 5000];
};
/** Stealth Hyperliquid account #i (deterministic from the Sotto seed) */
export declare function stealthAccount(keys: SottoKeys, index: number): PrivateKeyAccount;
/** adapterData for PerpEscrow.onUnshield + the refund note the user keeps */
export declare function perpFundData(stealth: Address, nominalUsdc: number, refundNote: Note): Hex;
export declare const fundingFee: (nominal6: bigint, feeBps?: bigint) => bigint;
/** Signs a HyperCore USDC transfer (usdSend) from `account` and returns the /exchange request body */
export declare function signUsdSend(account: PrivateKeyAccount, destination: Address, amount6: bigint, mainnet?: boolean): Promise<{
    action: {
        type: string;
        signatureChainId: "0xa4b1";
        hyperliquidChain: string;
        destination: string;
        amount: string;
        time: number;
    };
    nonce: number;
    signature: {
        r: `0x${string}`;
        s: `0x${string}`;
        v: number;
    };
}>;
export declare function hlExchange(body: unknown, api?: string): Promise<any>;
export declare function hlInfo<T = any>(body: unknown, api?: string): Promise<T>;
/** USDC transfers into `user` from `from` since `startTime` (ms), from Hyperliquid's ledger */
export declare function hlIncomingUsd(user: Address, from: Address, startTime: number, api?: string): Promise<bigint>;
/** Return ticket the stealth account signs for the solver: "shield `amount` into this note" */
export interface ReturnTicket {
    stealth: Address;
    amount6: string;
    notePubkey: string;
    blinding: string;
    encryptedOutput: Hex;
    createdAt: number;
    signature?: Hex;
}
export declare const ticketMessage: (t: Omit<ReturnTicket, "signature">) => string;
export declare function makeReturnTicket(stealth: PrivateKeyAccount, keys: SottoKeys, amount6: bigint, keyIndex: number): Promise<ReturnTicket>;
