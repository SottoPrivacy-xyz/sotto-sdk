import { type Address, type Hex } from 'viem';
import { type PrivateKeyAccount } from 'viem/accounts';
import { SottoKeys } from './keys.js';
import { Note } from './note.js';
/**
 * Private bridge between the vault on Elysium and the shared trading pool on HyperEVM, through Relay
 * (docs/BRIDGE.md). Pure helpers: derive one-time transfer parameters from the Sotto seed, predict the one-time
 * forwarder addresses, build and check the Relay quote, sign the forward authorisation.
 *
 * DOMAIN SEPARATION: every string that goes into an address, a key or a signature derives from `BRIDGE_PRODUCT`
 * (= PRODUCT_NAME, domains.ts). Changing it after launch changes every one-time address and key, so rename BEFORE mainnet.
 * The Solidity side mirrors the on-chain strings in `contracts/src/ProductNames.sol` (used by BridgeConstants.sol;
 * checked by test/names.test.ts).
 */
export declare const BRIDGE_PRODUCT = "Sotto";
export declare const BRIDGE_DOMAIN: {
    /** EIP-712 domain name of forward authorisations (BridgeConstants.EIP712_NAME) */
    readonly eip712Name: "Sotto Bridge";
    /** EIP-712 domain version (BridgeConstants.EIP712_VERSION) */
    readonly eip712Version: "1";
    /** CREATE2 salt tag of outgoing forwarders (BridgeConstants.OUT_TAG) */
    readonly outTag: "sotto.bridge.out.v1";
    /** CREATE2 salt tag of incoming forwarders (BridgeConstants.IN_TAG) */
    readonly inTag: "sotto.bridge.in.v1";
    /** off-chain only: derivation of one-time keys from the spending key */
    readonly keyTag: "sotto/bridge-key/v1";
};
export declare const BRIDGE_CHAINS: {
    readonly elysium: 99901;
    readonly hyperevm: 999;
};
/** Relay contracts and tokens observed via GET https://api.relay.link/chains (2026-11-29). Verify before use. */
export declare const RELAY: {
    readonly api: "https://api.relay.link";
    readonly depository: Address;
    readonly usdc: Record<number, Address>;
};
/** Fixed amounts so a transfer's size does not point at its owner (USDC, 6 decimals) */
export declare const BRIDGE_NOMINALS_USDC: bigint[];
export interface BridgeOut {
    chainId: bigint;
    token: Address;
    amount: bigint;
    keeperFee: bigint;
    signer: Address;
    deadline: bigint;
    fallbackRecipient: Address;
    sinkHash: Hex;
}
export interface BridgeIn {
    chainId: bigint;
    token: Address;
    minAmount: bigint;
    keeperFee: bigint;
    openUntil: bigint;
    fallbackRecipient: Address;
    sinkHash: Hex;
}
export declare const BRIDGE_OUT_ABI: {
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "chainId";
        readonly type: "uint256";
    }, {
        readonly name: "token";
        readonly type: "address";
    }, {
        readonly name: "amount";
        readonly type: "uint256";
    }, {
        readonly name: "keeperFee";
        readonly type: "uint256";
    }, {
        readonly name: "signer";
        readonly type: "address";
    }, {
        readonly name: "deadline";
        readonly type: "uint64";
    }, {
        readonly name: "fallbackRecipient";
        readonly type: "address";
    }, {
        readonly name: "sinkHash";
        readonly type: "bytes32";
    }];
};
export declare const BRIDGE_IN_ABI: {
    readonly type: "tuple";
    readonly components: readonly [{
        readonly name: "chainId";
        readonly type: "uint256";
    }, {
        readonly name: "token";
        readonly type: "address";
    }, {
        readonly name: "minAmount";
        readonly type: "uint256";
    }, {
        readonly name: "keeperFee";
        readonly type: "uint256";
    }, {
        readonly name: "openUntil";
        readonly type: "uint64";
    }, {
        readonly name: "fallbackRecipient";
        readonly type: "address";
    }, {
        readonly name: "sinkHash";
        readonly type: "bytes32";
    }];
};
export declare const outTagHash: () => `0x${string}`;
export declare const inTagHash: () => `0x${string}`;
/** BridgeBase.outSalt */
export declare function outSalt(o: BridgeOut): Hex;
/** BridgeBase.inSalt */
export declare function inSalt(i: BridgeIn): Hex;
/** CREATE2 address of a forwarder. `codeHash` = BridgeBase.forwarderCodeHash() of the deployed factory. */
export declare function forwarderAddress(factory: Address, codeHash: Hex, salt: Hex): Address;
export declare const outAddress: (factory: Address, codeHash: Hex, o: BridgeOut) => `0x${string}`;
export declare const inAddress: (factory: Address, codeHash: Hex, i: BridgeIn) => `0x${string}`;
/** Elysium sink: shield into this note. The amount inside the ciphertext is a placeholder; the real amount is the
 *  vault's Shielded event (indexer `shieldAmount`), exactly like swap outputs. */
export declare function noteSinkData(note: Note): Hex;
/** aliasId of an EclipsePool account (the alias address, left-padded to 32 bytes; HyperBridge.aliasAccount) */
export declare function aliasIdOf(account: Address): Hex;
/** HyperEVM sink: credit this alias of the shared trading pool (EclipsePool.deposit(alias, amount)) */
export declare function aliasSinkData(aliasId: Hex): Hex;
export declare const sinkHash: (sinkData: Hex) => Hex;
/** adapterData for vault.transact(recipient = ElysiumBridge): funds the Out forwarder in the same transaction */
export declare function fundAdapterData(o: BridgeOut): Hex;
/** what the vault must unshield to the ElysiumBridge for `o` (amount + keeper fee + bridge fee) */
export declare function fundingTotal(o: BridgeOut, feeBps: bigint): bigint;
export interface BridgeTransferKeys {
    /** signs the forward authorisation of the Out forwarder (never holds money, never sends a transaction) */
    signer: PrivateKeyAccount;
    /** fallback address for rescues (late arrivals, wrong chain). Fresh, unlinked, recoverable from the seed */
    fallback: PrivateKeyAccount;
    /** one-time note key index for the shielded note (refund or return) */
    noteKeyIndex: number;
    /** deterministic note blinding, so a pending note can be rebuilt from the seed */
    noteBlinding: bigint;
}
/** One-time keys of bridge transfer #index (deterministic from the Sotto seed, unlinkable to each other) */
export declare function bridgeTransferKeys(keys: SottoKeys, index: number): BridgeTransferKeys;
/** The shielded note a refund / return lands in (placeholder amount = what is expected) */
export declare function bridgeNote(keys: SottoKeys, index: number, token: Address, expectedAmount: bigint): Note;
export interface BridgeEnds {
    elysiumBridge: Address;
    elysiumCodeHash: Hex;
    hyperBridge: Address;
    hyperCodeHash: Hex;
    elysiumChainId?: number;
    hyperChainId?: number;
}
export interface PlannedTransfer {
    out: BridgeOut;
    outAddress: Address;
    outSinkData: Hex;
    in: BridgeIn;
    inAddress: Address;
    inSinkData: Hex;
    keys: BridgeTransferKeys;
}
/**
 * Elysium -> HyperEVM: fund alias `aliasId` from the vault.
 * Out on Elysium (refund -> one-time note), In on HyperEVM (credit -> alias, late -> `aliasFallback`).
 */
export declare function planFunding(keys: SottoKeys, index: number, ends: BridgeEnds, p: {
    amount: bigint;
    aliasId: Hex;
    /** the alias's own HyperEVM address for late / failed credits (defaults to a fresh seed-derived address) */
    aliasFallback?: Address;
    minArrival: bigint;
    now: number;
    keeperFeeOut?: bigint;
    keeperFeeIn?: bigint;
    /** seconds the Out forwarder may be forwarded (default 20 min) */
    forwardWindow?: number;
    /** seconds the In forwarder credits the alias (default 7 days) */
    creditWindow?: number;
    elysiumToken?: Address;
    hyperToken?: Address;
}): PlannedTransfer;
/**
 * HyperEVM -> Elysium: withdraw from alias `aliasId` back into the vault.
 * Out on HyperEVM (paid by the pool on the alias's signed request; refund -> alias), In on Elysium
 * (shield -> one-time note, open 2 h by default, late -> `aliasFallback`, the alias's own address).
 */
export declare function planReturn(keys: SottoKeys, index: number, ends: BridgeEnds, p: {
    amount: bigint;
    aliasId: Hex;
    aliasFallback?: Address;
    minArrival: bigint;
    now: number;
    keeperFeeOut?: bigint;
    keeperFeeIn?: bigint;
    forwardWindow?: number;
    /** seconds the Elysium In forwarder shields (default 2 h) */
    openWindow?: number;
    elysiumToken?: Address;
    hyperToken?: Address;
}): PlannedTransfer;
/** Body for Relay POST /quote/v3 (also valid for the legacy /quote): depositor = refundTo = the Out forwarder, recipient = In forwarder */
export declare function relayQuoteRequest(t: PlannedTransfer, opts?: {
    tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT';
    referrer?: string;
}): {
    referrer?: string | undefined;
    user: `0x${string}`;
    recipient: `0x${string}`;
    refundTo: `0x${string}`;
    originChainId: number;
    destinationChainId: number;
    originCurrency: `0x${string}`;
    destinationCurrency: `0x${string}`;
    amount: string;
    tradeType: "EXACT_INPUT" | "EXACT_OUTPUT";
};
export interface RelayQuoteOptions {
    /** Sotto quote proxy (services/bridge-keeper `POST /v1/bridge/quote`): the Relay API key stays on the server and
     *  Relay sees the proxy's IP, not the user's. The default for wallets. */
    proxyUrl?: string;
    /** Direct to Relay `POST /quote/v3` (tests, servers): API base (default RELAY.api) and key */
    relayApi?: string;
    apiKey?: string;
    tradeType?: 'EXACT_INPUT' | 'EXACT_OUTPUT';
    referrer?: string;
    fetch?: typeof fetch;
}
/**
 * Get a Relay quote for a planned transfer, through the Sotto proxy (`proxyUrl`) or directly from `/quote/v3`.
 * Returns Relay's raw answer: always pass it through `checkRelayQuote` before signing (the proxy is not trusted).
 */
export declare function fetchRelayQuote(t: PlannedTransfer, opts?: RelayQuoteOptions): Promise<any>;
export interface CheckedQuote {
    target: Address;
    data: Hex;
    requestId: Hex;
    orderId: Hex;
    minOut: bigint;
    expectedOut: bigint;
}
/**
 * Check a Relay quote before the one-time signer authorises it. Throws unless the deposit pays exactly
 * `out.amount` of `out.token` from the Out forwarder into an allowed Relay contract, the only payout goes to the In
 * forwarder in `in.token` with at least `in.minAmount`, there are no destination calls, and every refund option goes
 * back to the Out forwarder address.
 */
export declare function checkRelayQuote(quote: any, t: PlannedTransfer, allowedTargets?: Address[]): CheckedQuote;
export declare const FORWARD_TYPES: {
    readonly Forward: readonly [{
        readonly name: "forwarder";
        readonly type: "address";
    }, {
        readonly name: "target";
        readonly type: "address";
    }, {
        readonly name: "dataHash";
        readonly type: "bytes32";
    }];
};
export declare function forwardTypedData(bridge: Address, chainId: number | bigint, forwarder: Address, target: Address, data: Hex): {
    domain: {
        name: "Sotto Bridge";
        version: "1";
        chainId: number;
        verifyingContract: `0x${string}`;
    };
    types: {
        readonly Forward: readonly [{
            readonly name: "forwarder";
            readonly type: "address";
        }, {
            readonly name: "target";
            readonly type: "address";
        }, {
            readonly name: "dataHash";
            readonly type: "bytes32";
        }];
    };
    primaryType: "Forward";
    message: {
        forwarder: `0x${string}`;
        target: `0x${string}`;
        dataHash: `0x${string}`;
    };
};
/** BridgeBase.forwardDigest */
export declare const forwardDigest: (bridge: Address, chainId: number | bigint, forwarder: Address, target: Address, data: Hex) => `0x${string}`;
/** The one-time signer authorises exactly this Relay call for exactly this forwarder */
export declare function signForward(signer: PrivateKeyAccount, bridge: Address, chainId: number | bigint, forwarder: Address, target: Address, data: Hex): Promise<`0x${string}`>;
/** Relay protocol chain slugs (`protocol.v2.chainId` in GET /chains); BridgeBase.relayChainSlug mirrors them */
export declare const RELAY_CHAIN_SLUGS: Record<number, string>;
/** json-stable-stringify (sorted keys, no whitespace): the encoding Relay hashes for withdrawal authorisations */
export declare function stableStringify(v: unknown): string;
/** What Relay's POST /withdrawals/request (prepare) needs and returns; `amount`, `nonce`, `additionalData` as returned */
export interface RelayWithdrawalFields {
    chainId: string;
    currency: string;
    amount: string;
    ownerChainId: string | number;
    owner: string;
    recipient: string;
    nonce: string;
    additionalData?: unknown;
}
/** The exact message Relay hashes: stable JSON of the fields plus operation "withdrawal" */
export declare function relayWithdrawalMessage(f: RelayWithdrawalFields): string;
/** sha256 of the message (32 bytes); an EOA depositor would personal_sign these raw bytes */
export declare const relayWithdrawalDigest: (message: string) => Hex;
/**
 * Signature the Out forwarder (a contract, the depositor Relay recorded) gives Relay's withdrawal API for a stuck
 * deposit. The one-time signer signs the digest like an EOA would; the blob also carries the Out struct and the
 * message, so BridgeBase.forwarderSignature can check them. The contract only accepts owner = recipient = the Out
 * forwarder on its own chain: the withdrawal lands back on the forwarder and `refund` puts it into the bound note /
 * alias. This function refuses anything else before signing.
 */
export declare function signRelayWithdrawal(t: {
    out: BridgeOut;
    outAddress: Address;
    keys: {
        signer: PrivateKeyAccount;
    };
}, f: RelayWithdrawalFields): Promise<{
    message: string;
    digest: Hex;
    signature: Hex;
}>;
/** Split `amount` into standard nominals (largest first); returns the parts and the remainder that stays private */
export declare function splitIntoNominals(amount: bigint, nominals?: bigint[]): {
    parts: bigint[];
    rest: bigint;
};
/** Uniform random delay in [minSec, maxSec] from a CSPRNG (between the vault withdrawal and the forward, etc.) */
export declare function randomDelaySec(minSec: number, maxSec: number): number;
/** JSON-safe job for services/bridge-keeper. Contains no user identity: one-time addresses and parameters only. */
export declare function keeperOutJob(t: PlannedTransfer, q: CheckedQuote, signature: Hex, notBefore?: number): {
    kind: "out";
    out: Record<string, string>;
    sinkData: `0x${string}`;
    target: `0x${string}`;
    data: `0x${string}`;
    signature: `0x${string}`;
    relayRequestId: `0x${string}`;
    notBefore: number;
};
export declare function keeperInJob(t: PlannedTransfer): {
    kind: "in";
    in: Record<string, string>;
    sinkData: `0x${string}`;
};
export declare function parseOut(j: Record<string, string>): BridgeOut;
export declare function parseIn(j: Record<string, string>): BridgeIn;
/** ABI of ElysiumBridge / HyperBridge (the parts wallets and the keeper use) */
export declare const bridgeAbi: readonly [{
    readonly type: "function";
    readonly name: "forward";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "amount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "signer";
            readonly type: "address";
        }, {
            readonly name: "deadline";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "o";
    }, {
        readonly name: "target";
        readonly type: "address";
    }, {
        readonly name: "data";
        readonly type: "bytes";
    }, {
        readonly name: "sig";
        readonly type: "bytes";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "refund";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "amount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "signer";
            readonly type: "address";
        }, {
            readonly name: "deadline";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "o";
    }, {
        readonly name: "sinkData";
        readonly type: "bytes";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "complete";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "minAmount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "openUntil";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "i";
    }, {
        readonly name: "sinkData";
        readonly type: "bytes";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "rescueOut";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "amount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "signer";
            readonly type: "address";
        }, {
            readonly name: "deadline";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "o";
    }, {
        readonly name: "token";
        readonly type: "address";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "rescueIn";
    readonly stateMutability: "nonpayable";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "minAmount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "openUntil";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "i";
    }, {
        readonly name: "token";
        readonly type: "address";
    }];
    readonly outputs: readonly [];
}, {
    readonly type: "function";
    readonly name: "forwarded";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly name: "fwd";
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly type: "function";
    readonly name: "isTarget";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly name: "t";
        readonly type: "address";
    }];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly type: "function";
    readonly name: "paused";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bool";
    }];
}, {
    readonly type: "function";
    readonly name: "forwarderCodeHash";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "bytes32";
    }];
}, {
    readonly type: "function";
    readonly name: "feeBps";
    readonly stateMutability: "view";
    readonly inputs: readonly [];
    readonly outputs: readonly [{
        readonly type: "uint16";
    }];
}, {
    readonly type: "function";
    readonly name: "outAddress";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "amount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "signer";
            readonly type: "address";
        }, {
            readonly name: "deadline";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "o";
    }];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}, {
    readonly type: "function";
    readonly name: "inAddress";
    readonly stateMutability: "view";
    readonly inputs: readonly [{
        readonly type: "tuple";
        readonly components: readonly [{
            readonly name: "chainId";
            readonly type: "uint256";
        }, {
            readonly name: "token";
            readonly type: "address";
        }, {
            readonly name: "minAmount";
            readonly type: "uint256";
        }, {
            readonly name: "keeperFee";
            readonly type: "uint256";
        }, {
            readonly name: "openUntil";
            readonly type: "uint64";
        }, {
            readonly name: "fallbackRecipient";
            readonly type: "address";
        }, {
            readonly name: "sinkHash";
            readonly type: "bytes32";
        }];
        readonly name: "i";
    }];
    readonly outputs: readonly [{
        readonly type: "address";
    }];
}];
/** Tiny client for services/bridge-keeper */
export declare class BridgeKeeperClient {
    readonly url: string;
    constructor(url: string);
    private post;
    submitOut(job: ReturnType<typeof keeperOutJob>): Promise<{
        id: Address;
        state: string;
    }>;
    submitIn(job: ReturnType<typeof keeperInJob>): Promise<{
        id: Address;
        state: string;
    }>;
    status(id: Address): Promise<{
        id: Address;
        state: string;
    } | null>;
}
