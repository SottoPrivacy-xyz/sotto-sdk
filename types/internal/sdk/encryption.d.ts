/**
 * Note encryption: ephemeral x25519 ECDH with the recipient's viewing key,
 * key = sha256(KEY_DOMAINS.note || shared), XChaCha20-Poly1305.
 * Layout: ephemeralPub(32) | nonce(24) | ciphertext+tag
 */
export declare function encryptNote(recipientEncPubkey: Uint8Array, plaintext: Uint8Array): `0x${string}`;
/** returns null if the note is not for this viewing key */
export declare function decryptNote(viewingKey: Uint8Array, data: string): Uint8Array | null;
