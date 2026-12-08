# Changelog

## 0.3.0: for builders and bots

The first version on npm. 0.1.x and 0.2.0 below were internal versions.

**New for builders**

- **Received payments**: `sotto.payments` and `on('payment')`. Change, deposits and swap results are never reported as
  payments. Each payment is delivered at least once, also after a restart with a persistent store, and has a stable `id`.
- **View-only keys**: `exportIncomingKeys()` and `watchPayments({ keys })`, for a server that sees payments and cannot
  spend. Keep these keys secret, use a fresh account, and give the watcher its own store.
- **Invoices**: `sotto.invoices` and `on('invoice')`. Each invoice has a unique exact amount (`amountDue`), slightly above
  the one you asked for, and the payer must send exactly that.
- **Finality**: `start({ finality: 'finalized' })` reports a payment when its block is final. With the default `'latest'`, a payment
  that a chain reorganisation removes gives `payment-reversed`, and an `invoice` event with `reversed: true`. Every look at
  the chain is about one block, so several RPC nodes behind one URL cannot fake a reversal, and a final payment is taken back
  only by `payments.rescan()`.
- **Payment requests**: invoice links carry token, amount, label and expiry. `pay(link)` pays one exactly and only once,
  `parsePaymentRequest(link)` reads it. New error code `ALREADY_PAID`. After any error call `pay(link)` again: it goes on with
  the same payment. `{ again: true }` pays once more only if the link was known as paid before the call.
- **Payouts**: `sotto.payouts` pays up to 1,000 items per run and survives crashes. An item whose outcome is unknown is
  never sent again in a way that could pay twice; decide with `run.resolve()`.
- **Builder fee**: `Sotto.connect({ builder: { address, feeBps } })`, at most 1 %, on top of Sotto's fees. It is collected by
  the app's code, not by a contract. `quote()` returns it as `builderFee`, and the app must show it to its users.
- **Pay with Sotto on your website**: the new entry `@sottoprivacy/sdk/dapp` asks the visitor's Sotto extension for a payment, an
  address or a swap (`connectSotto()`, `requestPayment()`). It holds no keys. It needs a version of the extension that
  supports dApps; older ones give `UPDATE_REQUIRED`.

**New for bots**

- `sotto.spot`: Hyperliquid spot on the perps session's account.
- `sotto.perps.recover()` finds the one-time accounts of a seed again, after a restore without the store or when one is missing.
  With many accounts it takes minutes; after an error, call it again and it goes on.
- `hyperevm.send({ asset: 'HYPE' })`: the recipient gets native HYPE.

**Changed**

- **`fileStore` belongs to one process.** It keeps a lock file (`<path>.lock`), and a second process gets `NOT_READY`.
  `flush()` and `close()` are new. If you ran several programs on one file, give each its own seed and file.
- **`close()` returns a promise.** Await it before another client uses the same store. It takes at most 30 seconds
  (`close({ waitMs })`). A closed client stays closed.
- **One call acts at most once, also when the relayer lies.** When a refused transaction is replaced inside one call, the new
  one always spends a note of every earlier one, so at most one of them can land. If notes are in use by another device of the
  same seed, the call now waits up to 15 seconds for that transaction instead of switching to other notes. A quick trade whose
  ticket order reverted on chain is not repeated in the same call.
- **A time limit for submissions.** If the relayer does not say within 60 seconds that it sent a transaction, the call fails
  with `OUTCOME_UNKNOWN`. It may still land.
- **`OUTCOME_UNKNOWN` after every submission without a clean refusal.** Before, such a call could also end with `SLIPPAGE`,
  `TIMEOUT`, `SERVICE_UNAVAILABLE` or another code, although its transaction could still land. A clean refusal of the relayer
  stays `RELAYER_REFUSED`.
- **The same call again after such an error acts at most once, also after a crash.** Each transaction is written to the store
  before the relayer gets it, and the same call again excludes it. If the first one landed, the second call fails with
  `ALREADY_PAID` and its `hash`, once, however old it is. `send` compares the exact amount; withdrawals, swaps, quick trades,
  `hyperevm.send` and `perps.fund` count amounts within 3 % as the same.
- **The same action in two tabs is sent once.** The other call fails with `NOT_READY` and `retryable: false`, also if the first
  one is finished by then, and the client does not repeat it.
- **Orders and perps in several tabs.** Each part of an order goes out once, whichever tabs are open. Before, every open tab sent
  it. A tab keeps the perps accounts and transfers that another tab stored, and a return is sent by one of them. A return
  that could not be sent is tried again by itself. `perps.endSession()` also closes HIP-3 dexes the store has no record of. Two tabs never get
  the same one-time address. In a browser, orders and perps fundings now need https (Web Locks) and fail with `NOT_READY` without it.
- **Cancel and pause of an order work at once.** They no longer wait for the orders that are running, in this tab or another one,
  and nothing of the order is sent after they return. If a part was already handed over, the returned order has `inFlight` and a
  `note`. Before, an order that was cancelled while another one was being sent could still be executed.
- **A quote service that does not answer** no longer blocks orders, `orders.cancel()` and the next client. Quotes end after 10 seconds.
- **A tab or process that ends while it prepares an order part** no longer pauses the order as unknown: nothing was sent, so the
  order goes on.
- **Payouts stop at an error that says so.** An item that failed with `retryable: false` is not tried again by itself.
- **No record, no transaction.** If the store cannot be written, or does not answer, an action fails with `NOT_READY` before
  anything is sent. If 4,000 transactions are open, or 2,000 tries of one action, new ones fail with `LIMIT`.
  `resetOpenRecord()` is new: the way out when the record is damaged. With `fileStore`, the record adds one write to the disk per
  transaction.
- **A closed client does not write.** A write to the store after `close()` is an error. Before, it was dropped silently.
- **Orders go on after a refused route.** If the relayer refused the best route and the next one was beyond the order's level,
  the order was paused as unknown. Now it is tried again later and excludes the refused transaction. A lost answer still
  pauses it.
- **Quotes skip routes that the relayer refused in the last ten minutes**, as swaps do.
- **`hyperevm.send`**: a transfer without a clear answer stays `submitting` (with an `error` text) and is watched, instead of
  `failed`.
- **One-time addresses** of a withdrawal that was submitted are not given to another withdrawal, also if the relayer refused it.
- **@names can be paid.** The post-quantum name registry is deployed. `NAME_UNAVAILABLE` now means that nobody registered
  the name, or that it has no post-quantum key yet.

**Know before you use payouts:** putting back an old copy of the store, or running the same payout from two stores, can pay
twice.

## 0.2.0: post-quantum notes (internal, breaking)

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
- @names needed a post-quantum name registry that was not deployed yet (it is now, see 0.3.0): `send('@name', …)` failed
  with the new code `NAME_UNAVAILABLE` and never fell back to an X25519-only note.
- New error codes: `RECIPIENT_KEY` (the recipient's ML-KEM key is not published, or a link / directory answer failed
  the hash check; nothing was sent) and `NAME_UNAVAILABLE`. Neither is retried automatically.
- New: `exportAuditorKeys()` (sensitive): viewing key, self-note key and ML-KEM key seed, everything an auditor needs
  to read the whole history (nothing to spend).
- A private transaction uses about 2.5 % more gas (the larger outputs); the first sync downloads about 5x more
  data per leaf.

Not quantum-resistant, and not changed by this release: the zero-knowledge proofs (UltraHonk over BN254) and the
ECDSA signatures of Elysium accounts.

## 0.1.4 (internal)

The version before (159-byte X25519 notes, 134-character addresses).
