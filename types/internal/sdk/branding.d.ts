/** message signed by the user's EVM wallet to derive the private keys (keysFromSigner). Fixed forever after launch. */
export declare const SEED_MESSAGE = "Sotto private account v1\n\nSign to unlock your Sotto private balance.\nThis signature is your private key: only sign it on the official Sotto site.";
/** seed = keccak(SEED_SIG_LABEL ‖ signature) */
export declare const SEED_SIG_LABEL = "sotto/seed/sig/v1";
/** fresh one-time withdrawal accounts: key_i = keccak(WITHDRAW_LABEL ‖ spendingKey ‖ i) */
export declare const WITHDRAW_LABEL = "sotto/withdraw/v1";
/** device storage encryption key and per-account namespace (scheduler.ts EncryptedStore) */
export declare const LOCAL_STORE_LABEL = "sotto/local/v1";
export declare const LOCAL_NS_LABEL = "sotto/local/ns/v1";
export declare const LOCAL_KEY_PREFIX = "sotto:";
