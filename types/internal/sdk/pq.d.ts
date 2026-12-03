export declare const MLKEM768_PUBLIC_KEY_BYTES = 1184;
export declare const MLKEM768_SECRET_KEY_BYTES = 2400;
export declare const MLKEM768_CIPHERTEXT_BYTES = 1088;
export declare const PQ_KEY_HASH_BYTES = 32;
export interface PqKeyPair {
    /** ML-KEM-768 encapsulation key (1184 bytes), published in the key directory */
    publicKey: Uint8Array;
    /** ML-KEM-768 decapsulation key (2400 bytes). Secret. */
    secretKey: Uint8Array;
    /** SHA3-256(publicKey): what a `sotto2` address carries */
    keyHash: Uint8Array;
}
/** the 64-byte ML-KEM KeyGen seed (d || z) of a wallet seed */
export declare const pqKeySeed: (seed: Uint8Array) => Uint8Array;
/** deterministic ML-KEM-768 keypair from a 64-byte KeyGen seed (pqKeySeed) */
export declare function pqKeyPairFromKeySeed(keySeed: Uint8Array): PqKeyPair;
/** SHA3-256 of an ML-KEM-768 public key (= FIPS 203 H(ek)) */
export declare const pqKeyHash: (publicKey: Uint8Array) => Uint8Array;
/**
 * true if `pk` is a well-formed ML-KEM-768 public key (length + the FIPS 203 modulus check)
 * and, when `expectedHash` is given, hashes to it.
 */
export declare function isValidPqPublicKey(pk: Uint8Array, expectedHash?: Uint8Array): boolean;
/**
 * FIPS 203 section 7.2 encapsulation key check: ByteEncode12(ByteDecode12(ek)) == ek, i.e. every 12-bit coefficient
 * of the 3 x 256 packed polynomials is < q. Done here because @noble/post-quantum 0.4.1 runs this check with an
 * identity decoder (it never reduces mod q), so its own check passes any key.
 */
export declare function pqKeyModulusOk(pk: Uint8Array): boolean;
export declare const sameBytes: (a: Uint8Array, b: Uint8Array) => boolean;
/** smallest anonymity set a sender accepts for a directory lookup (keys per bucket, once the directory is large) */
export declare const PQ_MIN_BUCKET = 128;
/** most bits a bucket prefix can have (the directory indexes the first 16 bits of each hash) */
export declare const PQ_MAX_BUCKET_BITS = 16;
/** bucket prefix length for a directory of `count` keys: 0 (everything) until it holds 2 x PQ_MIN_BUCKET keys */
export declare function pqBucketBits(count: number): number;
/** bucket number of a key hash: its first `bits` bits */
export declare function pqBucketOf(keyHash: Uint8Array, bits: number): number;
/**
 * ML-KEM public key that dummy (zero) outputs of a hybrid transaction are encrypted to: random per process, its secret
 * key is dropped at once, so nobody can decapsulate a dummy and tell it from a real note (a fixed, publicly derivable
 * key would let anyone spot the dummies).
 */
export declare function pqNoiseKey(): Uint8Array;
