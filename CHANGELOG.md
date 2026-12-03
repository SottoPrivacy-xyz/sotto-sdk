# Changelog

## 0.2.0 — post-quantum notes (breaking)

**Breaking: the private address is 198 characters.** `sotto.address` is now `sotto1` + note public key + X25519
encryption key + SHA3-256 of your ML-KEM-768 public key. The first 134 characters are unchanged for the same seed.
Addresses in the old 134-character form are refused (`INVALID_ARGUMENT`, "old Sotto address format"): ask
recipients for their current address.

- Notes to others are hybrid X25519 + ML-KEM-768 (HKDF-SHA256 of both shared secrets, XChaCha20-Poly1305); notes to
  yourself use a symmetric self-note key. Every encrypted output is 1,224 bytes, so a payment looks like change, a
  merge or a deposit. Older 159-byte notes are still read.
- `ready()` publishes your ML-KEM public key to the indexer's key directory once (an HTTP request through your
  `fetch` transport, never a transaction). New: `pqKeyStatus()`, `ensurePqKeyPublished()`.
- New: `paymentLink({ withKey })` → `sotto:<address>` or `sotto:<address>?pk=<ML-KEM key>`; `send()` accepts such
  links and uses the key directly after checking it against the address hash (no key directory needed).
- `send()` / `prepare.send()` check the recipient locally first (`checkRecipient`, exported).
- @names need the post-quantum name registry, which is not deployed yet: until then `send('@name', …)` fails with the
  new code `NAME_UNAVAILABLE`; it never falls back to an X25519-only note.
- New error codes: `RECIPIENT_KEY` (the recipient's ML-KEM key is not published, or a link / directory answer failed
  the hash check; nothing was sent) and `NAME_UNAVAILABLE`. Neither is retried automatically.
- New: `exportAuditorKeys()` (sensitive): viewing key, self-note key and ML-KEM key seed, everything an auditor needs
  to read the whole history (nothing to spend).
- A private transaction uses about 2.5 % more gas (the larger outputs); the first sync downloads about 5x more
  data per leaf.

Not quantum-resistant, and not changed by this release: the zero-knowledge proofs (UltraHonk over BN254) and the
ECDSA signatures of Elysium accounts.

## 0.1.4

The previous release (159-byte X25519 notes, 134-character addresses).
