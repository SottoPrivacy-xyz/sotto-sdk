import { SottoKeys } from './keys.js';
export declare const EVM_PATH = "m/44'/60'/0'/0/0";
/** 12 words (128 bits) by default; 24 words with strength 256 */
export declare const generateMnemonic: (strength?: 128 | 256) => string;
export declare const validateMnemonic: (m: string) => boolean;
/**
 * Public EVM account (index i of the standard path) and the private Sotto keys OF THAT ACCOUNT from one mnemonic.
 * Account i is one identity: public address i and private address i. Account 0's private keys are unchanged from
 * the first release (label ‖ seed); account i > 0 appends `/i` to the label, so a second account never shares the
 * first one's private address (it did before 2026-12-01: adding an account changed only the public address).
 */
export declare function accountsFromMnemonic(mnemonic: string, o?: {
    passphrase?: string;
    accountIndex?: number;
}): {
    evm: {
        address: import("viem").Address;
        nonceManager?: import("viem").NonceManager | undefined;
        sign: (parameters: {
            hash: import("viem").Hash;
        }) => Promise<import("viem").Hex>;
        signAuthorization: (parameters: import("viem").AuthorizationRequest) => Promise<import("viem/accounts").SignAuthorizationReturnType>;
        signMessage: ({ message }: {
            message: import("viem").SignableMessage;
        }) => Promise<import("viem").Hex>;
        signTransaction: <serializer extends import("viem").SerializeTransactionFn<import("viem").TransactionSerializable> = import("viem").SerializeTransactionFn<import("viem").TransactionSerializable>, transaction extends Parameters<serializer>[0] = Parameters<serializer>[0]>(transaction: transaction, options?: {
            serializer?: serializer | undefined;
        } | undefined) => Promise<import("viem").Hex>;
        signTypedData: <const typedData extends import("viem").TypedData | Record<string, unknown>, primaryType extends keyof typedData | "EIP712Domain" = keyof typedData>(parameters: import("viem").TypedDataDefinition<typedData, primaryType>) => Promise<import("viem").Hex>;
        publicKey: import("viem").Hex;
        source: "privateKey";
        type: "local";
    };
    keys: SottoKeys;
};
export interface Vault {
    version: 1;
    kdf: {
        name: 'scrypt';
        N: number;
        r: number;
        p: number;
        salt: string;
    };
    nonce: string;
    ciphertext: string;
}
/** Encrypt the seed phrase with a password (for storage on the device) */
export declare function encryptVault(mnemonic: string, password: string, kdf?: {
    N: number;
    r: number;
    p: number;
}): Promise<Vault>;
/** Decrypt a vault; throws "wrong password" if the password does not match */
export declare function decryptVault(v: Vault, password: string): Promise<string>;
