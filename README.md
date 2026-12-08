# @sottoprivacy/sdk

Sotto is a privacy layer on **Elysium** (EVM chain 99901). Tokens you deposit become a private balance. You can send,
swap, get paid and pay others from it, and the chain does not name the owner. Deposits and withdrawals are public. This
package is the Sotto wallet as a TypeScript library, for Node and the browser.

Keys and proofs stay in your process. The zero-knowledge proofs (Noir + UltraHonk, no trusted setup) are made locally,
and the relayer, the server that submits transactions and pays their gas, only receives finished proofs. No seed and no
key is ever sent.

```bash
npm install @sottoprivacy/sdk
```

Node 20 or newer (ESM), or any modern browser or bundler. Types are included.

| You want to | Start here |
|---|---|
| take payments, also on your website, pay many people, earn a fee in your app | [For builders](#for-builders) |
| trade from a script or a bot that runs all day | [For bots](#for-bots) |
| look something up | [Reference](#reference) |

Full docs: <https://sottoprivacy.xyz/docs/sdk>. Runnable programs for both paths are in [`examples/`](#examples).

## Connect

```ts
import { Sotto, fileStore } from '@sottoprivacy/sdk/node'

const sotto = await Sotto.connect({
  seed: process.env.SOTTO_SEED!,          // or { privateKey } or { signer }
  store: fileStore('./sotto-state.json'), // encrypted state: synced notes, orders, invoices, payouts
})
console.log(sotto.address)                // your private address: sotto1… (198 characters)

await sotto.deposit('USDC', '100')        // public → private. The deposit itself is public
await sotto.send('sotto1…', 'USDC', '25') // private → private: an address, a sotto: payment link or an @name
console.log(await sotto.balances())
await sotto.close()                       // wait for it before another client uses the file
```

Amounts are **decimal strings in whole tokens** (`'0.1'`) or **bigints in base units**. Numbers are refused, because
they lose precision. A token is its address, or `'HYPE'`, `'WHYPE'` or `'USDC'`.

**One store file, one process.** `fileStore` locks its file. A second process that opens the same file gets a
`NOT_READY` error. Give every program its own seed and its own file.

## For builders

### Get paid: invoices on a server that cannot spend

Export view-only keys once, on your own machine:

```ts
const keys = sotto.exportIncomingKeys() // SECRET. JSON.stringify(keys) is the form to store
```

The server works with these keys only:

```ts
import { readFileSync } from 'node:fs'
import { fileStore, watchPayments } from '@sottoprivacy/sdk/node'

const shop = watchPayments({
  keys: readFileSync('./sotto-view-keys.json', 'utf8'),
  store: fileStore('./shop-state.json'), // its own file, never the wallet's
  rpcUrl: process.env.SOTTO_RPC_URL,     // your own Elysium RPC
})
shop.on('invoice', async ({ invoice }) => {
  if (invoice.status === 'paid') await markOrderPaid(invoice.metadata) // can come twice: handle each invoice.id once
})
await shop.invoices.start({ finality: 'finalized' }) // count a payment when its block is final

const inv = await shop.invoices.create({ token: 'USDC', amount: '25', label: 'Order 1042', metadata: { orderId: 1042 } })
inv.amountDue // '25.003512': the buyer must pay exactly this
inv.link      // sotto:sotto1…?pk=…&token=USDC&amount=25.003512&label=Order%201042&exp=…
```

What you must know:

- **The exact amount identifies the invoice.** A private payment has no memo and no sender. So each invoice gets its own
  amount, slightly above the one you asked for: at most 1 % more, and at most 0.01 USDC or 0.0002 HYPE. The buyer must
  pay exactly `amountDue`, to the last digit. Always show that number, because not every wallet fills it in from the
  link. Any other amount is never credited by a guess: find it with `invoices.unmatched()` and credit it with
  `invoices.assign()`.
- **By default an invoice is paid on the latest block.** The chain can still drop that block. Then you get
  `payment-reversed`, and an `invoice` event with `reversed: true`: do not deliver. With `finality: 'finalized'`, as above,
  this cannot happen, but you learn of a payment some minutes later.
- **Deliver on `paid`.** If the buyer pays twice, `paid` always comes before `overpaid`, which then means that there is
  money to give back.
- **Limit new invoices.** Each price has a limited number of unique amounts (about 9,000 at a time from 1 USDC on), and the
  amount of an unpaid invoice stays taken for 7 days after it ended. Give out the open invoice of an order again, and
  limit how many one visitor can cause.
- **One invoice store per address.** Two stores can give out the same amount, and then one payment matches two orders.
- **View-only keys are secret.** They cannot spend. But whoever has them sees every payment others send to this address,
  past and future. They also read the wallet's own notes (change, deposits, swap results) made before 2026-12-03, so **use a
  fresh account for a shop server** (a new seed, or another `accountIndex`). Never put the wallet's own store file next
  to them: they open it. A watcher always gets its own store.
- **What the watcher trusts the indexer for.** Every payment is checked against your address and, through your RPC,
  against the vault contract, so the indexer alone cannot invent one. It can delay or hide a payment
  (`payments.rescan()` reads everything again), and `hash`, `blockNumber` and the symbol and decimals of tokens other
  than USDC and HYPE are its word. For a token it does not know, `decimals` and `formatted` are absent: use `amount`. Somebody who controls both the indexer and your RPC could show you payments that do
  not exist, so use your own node for large amounts. Payments in the old note format are not reported.

The payer's side in code: `sotto.pay(inv.link)` pays exactly the invoice, once. Every state, the exact rules and a
complete checkout server with signed webhooks: [payments and invoices](https://sottoprivacy.xyz/docs/sdk/payments).

### Pay many people: payouts

```ts
const run = await sotto.payouts.create({
  id: 'payroll-2026-12',
  items: [
    { id: 'alice', to: 'sotto1…', token: 'USDC', amount: '1500' },
    { id: 'bob', to: '@bob', token: 'USDC', amount: '1200.50' },
  ],
  spreadMs: 6 * 3_600_000, // optional: at random times over 6 hours
})
const status = await run.start()
for (const item of status.items) if (item.state === 'unknown') console.log('please check', item.id)
```

A run survives crashes. Start the same script again and it goes on where it stopped. An item whose outcome is `unknown`
may still arrive, so do not pay it in another way. `start()` looks it up on chain, and sends again only what the relayer
had refused, so that the chain accepts one of the two. For the rest you decide with `run.resolve(id, 'sent' | 'retry')`.

**Two mistakes can still pay twice:** putting back an old copy of the store file, and running the same payout from two
stores. The SDK cannot see either. The same list under a new run `id` is a new payout too. There is also one rare case that
is nobody's mistake, a deep chain reorganisation. More:
[payouts](https://sottoprivacy.xyz/docs/sdk/payouts).

### Earn a fee: the builder fee

```ts
const app = await Sotto.connect({
  signer,
  store,
  builder: { address: 'sotto1…', feeBps: 20 }, // 0.2 % of each trade; at most 100 (1 %)
})
const q = await app.quote('USDC', 'HYPE', '100')
console.log(q.builderFee?.formatted, q.builderFee?.symbol) // '0.2' 'USDC': show it before the trade
app.startBackground()                                     // also pays the collected fees to you
```

The fee is charged on swaps, buys, sells and order fills. It is **on top of Sotto's own fees**, and it is **collected by
your app's code, not by a contract**: it adds up in the user's store and is paid to you as one private payment. Somebody
who runs changed code can skip it. **Your app must show the fee to its users.** More:
[builder fee](https://sottoprivacy.xyz/docs/sdk/builder-fee).

### Pay with Sotto on your website: `@sottoprivacy/sdk/dapp`

A small client for web pages, without keys. It asks the visitor's Sotto extension, and the visitor confirms every payment
in its window. Use it with an invoice from your server:

```ts
import { connectSotto, SottoDappError } from '@sottoprivacy/sdk/dapp'

const wallet = await connectSotto() // on a click; a window the first time
try {
  await wallet.requestPayment({ to: inv.link, token: 'USDC', amount: inv.amountDue, label: 'Order 1042' })
} catch (e) {
  if (!(e instanceof SottoDappError) || e.sent !== false) hidePayButton() // it may have been sent: do not pay again
}
```

- **The visitor needs a version of the Sotto extension that supports dApps.** Older ones give `UPDATE_REQUIRED`, so keep the
  payment link as a second way.
- **A result in the browser is not a proof of payment.** Deliver when your server sees the invoice as `paid`.
- **After `OUTCOME_UNKNOWN`, never ask the buyer to pay again.** Wait until your server sees the payment.
- Your site never gets balances or the public address. `requestAddress()` gives the private address if the visitor agrees; it
  is the same on every site they share it with.
- It needs https and the top page, not an iframe. Plain http works only with a development build of the extension.

More: [Pay with Sotto on your website](https://sottoprivacy.xyz/docs/sdk/websites).

## For bots

```ts
import { Sotto, fileStore, loadKeystore, scrubEnv } from '@sottoprivacy/sdk/node'

const secret = await loadKeystore('./bot.keystore.json') // password: an argument or SOTTO_KEYSTORE_PASSWORD
scrubEnv()
const sotto = await Sotto.connect({ ...secret, store: fileStore('./bot-state.json'), rpcUrl: process.env.SOTTO_RPC_URL })
sotto.startBackground() // keeps the fast paths ready: relayer connection, pre-proved tickets, perps jobs

const r = await sotto.buy(MEME, '0.1')                 // spend 0.1 HYPE from the private balance
console.log(r.hash, r.path, r.timing.clickToIncludedMs)
await sotto.sell(MEME, { share: 0.5 })                 // sell half the position
await sotto.swap({ from: 'USDC', to: 'HYPE', amount: '10', slippage: 0.5 }) // 0.5 %
await sotto.withdraw({ token: 'USDC', amount: '100' }) // public: to a fresh one-time address, with a little gas
```

### Keys

Make the keystore once (scrypt + XChaCha20-Poly1305, readable by your user only):

```ts
import { saveKeystore } from '@sottoprivacy/sdk/node'
await saveKeystore('./bot.keystore.json', { seed: seedFromPrompt }, passwordFromPrompt)
```

- Use **one seed per bot**, funded with what it may lose.
- `secretFromEnv()` reads `SOTTO_SEED` / `SOTTO_PRIVATE_KEY`. That is fine for tests, but environment variables leak into
  child processes and crash dumps.
- The same seed gives the same private address as the Sotto extension and site wallet. A `privateKey` or `signer` gives a
  **different** private wallet, derived from a signature of the Sotto key message.
- Adding a device or a bot to a seed already in use, or restoring a seed without its state file: run
  `await sotto.scanFreshAccounts({ client })` once first. Run it again with a larger `laneProbe` if addresses are missing.
- On Windows, file modes do nothing: `saveKeystore` and `fileStore` limit the file to your user (`icacls`). Keep bot
  files out of shared or synced folders.

### Orders that never leave your machine

```ts
await sotto.order({ kind: 'exit', token: MEME, takeProfit: 0.0021, stopLoss: 0.0012, trailingBps: 1500 })
await sotto.order({ kind: 'dca', token: MEME, amount: '0.05', intervalMs: 6 * 3600e3, count: 28 })
await sotto.order({ kind: 'twap', side: 'sell', token: MEME, total: '150000', parts: 10, durationMs: 12 * 3600e3 })
await sotto.order({ kind: 'snipe', token: NEW_TOKEN, amount: '0.1', maxPrice: 0.00001 })
await sotto.order({ kind: 'withdraw-waves', token: 'USDC', total: '2500', parts: 5, durationMs: 6 * 3600e3 })
await sotto.order({ kind: 'limit-buy', token: MEME, amount: '0.2', maxPrice: 0.0015 })
sotto.orders.start()
```

Trigger levels and schedules are never sent to a server. Each part goes out as an ordinary private transaction after a
random delay. The price of that: **orders only execute while your process runs.** They need a persistent store.

- Prices are in the pay token (WHYPE) per one whole token. A condition must hold on two checks in a row.
- Right before a fill the order's own size is quoted once. For limit buys, take-profits and other levels with a price
  limit, the level becomes the proof's minimum output.
- A part whose outcome is unknown pauses the order instead of being sent again. This also happens while the relayer's
  gateway answers 5xx.
- Withdrawal waves use standard amounts (USDC 10 … 5,000, WHYPE 0.5 … 100) in random order. TWAP parts get random sizes
  (±15 %, exact total).

Details: [orders](https://sottoprivacy.xyz/docs/sdk/orders) and [bots](https://sottoprivacy.xyz/docs/sdk/bots).

### Perps and spot on Hyperliquid

```ts
await sotto.perps.fund('500')                       // a fresh one-time account, funded from the private balance
await sotto.perps.open({ coin: 'BTC', side: 'long', size: '200', leverage: 3, tp: '110000', sl: '95000' })
await sotto.perps.close('BTC')
await sotto.perps.endSession({ timing: 'private' }) // the funds return after a random delay
```

The account and its trades are public on Hyperliquid, like any account. The link to your wallet is not.
Take-profit and stop-loss are Hyperliquid's own trigger orders, so they work while your bot is off.

### Speed

Click → included in a block on Elysium mainnet, **measured** on 2026-12-01 (client in Central Europe, Sotto services
in Tokyo, ~0.27 s round trip; medians):

| Action | Site wallet | SDK |
|---|---|---|
| Private send | **0.64 s** | 0.85 s |
| Private swap | **0.86 s** | 1.00–1.21 s |
| Quick buy (ticket) | **0.75 s** | — |
| Quick sell | **0.86 s** | 1.09 s (ticket, one run) |
| Withdraw to a fresh address | **0.78 s** | 0.94 s |

The SDK column was measured with the engine before 0.3.0: medians of 5 to 7 runs, except the quick sell, which is a single
run. Since 0.3.0 the SDK also saves a record of each action before it sends it, which adds a little time that depends on
your disk.

When no ticket or prepared swap is ready, the proof is made at the call, which takes a few seconds. `prepare.*`,
`quick.watch` and `startBackground()` keep the fast paths ready.

## Reference

### Entry points

| Import | For |
|---|---|
| `@sottoprivacy/sdk/node` | Node: everything, plus `fileStore` and keystore files |
| `@sottoprivacy/sdk` | browsers and bundlers: everything except files |
| `@sottoprivacy/sdk/dapp` | websites whose visitors have the Sotto extension: a small client without keys |

### API at a glance

| Call | What it does | Public on chain |
|---|---|---|
| `Sotto.connect({ seed \| privateKey \| signer, store?, rpcUrl?, builder?, … })` | derive keys locally, build the client | nothing |
| `ready()` | load the prover, sync the private state (every action calls it on first use) | nothing |
| `balances()`, `balance(token)` | private balances | nothing |
| `deposit(token, amount)` / `makePrivate` | public → private | depositor, token, amount |
| `send(to, token, amount)` | private → private; `to` = `sotto1…` address, `sotto:` payment link or `@name` | that *a* private transaction happened |
| `pay(link, { again? })` | pay a payment request exactly, once | as `send` |
| `parsePaymentRequest(link)` (export) | read a payment link: address, token, amount, label, expiry | nothing |
| `payments.start / stop / list / sync / rescan` | private payments others sent to you | nothing |
| `invoices.create / get / list / cancel / unmatched / assign / start / stop` | ask for an exact amount, learn when it is paid | nothing |
| `exportIncomingKeys()` → `watchPayments({ keys })` (export) | **secret** view-only keys, and the client that uses them | nothing |
| `payouts.create / get / list`, `run.start / stop / status / resolve / on` | many private payments that survive crashes | as `send`, one per item |
| `builder.owed / settle` | your app's own fee | as `send`, one per settlement |
| `paymentLink({ withKey? })` | `sotto:<address>`, with `?pk=<your ML-KEM key>` when `withKey` | nothing |
| `pqKeyStatus()`, `ensurePqKeyPublished()` | your ML-KEM key in the key directory (published by `ready()`) | nothing (an HTTP request to the indexer) |
| `exportAuditorKeys()` | **secret**: keys that read your whole private history | nothing |
| `quote(from, to, amount)` | the best route, after Sotto's 0.3 % swap fee; `builderFee` on top | nothing |
| `swap({ from, to, amount, slippage })` | swap inside the private balance | the trade at the venue, not who made it |
| `buy(token, amountHype)` / `sell(token, { share \| amount })` | quick trades; `result.path` = `ticket` / `prepared` / `fallback` / `direct` | as swap |
| `withdraw({ token, amount, to?, fresh?, gasDrop? })` | private → public (a fresh one-time address by default) | token, amount, recipient |
| `prepare.send / withdraw / swap(...)` → `submit()` | prove ahead, submit at the click | as the action |
| `quick.watch(token, { buy, sellShare })` | keep a quick buy / sell proved ahead | nothing |
| `perps.fund / open / close / return / endSession` | Hyperliquid perps from a fresh one-time account | the account and its trades, on Hyperliquid |
| `spot.buy / sell / state / markets` | Hyperliquid spot on the same account | the account and its trades, on Hyperliquid |
| `hyperevm.send({ to, amount, asset? })` | private USDC to a HyperEVM address, paid out as USDC or native HYPE (`asset: 'HYPE'`) | the arrival on HyperEVM |
| `order(spec)`, `orders.start()` | client-side orders | each fill, as an ordinary private trade or exit |
| `launches.find / watch / tradable` | new launches on supported launchpads | nothing (chain reads) |
| `on(event, fn)` | `included`, `mark`, `payment`, `payment-reversed`, `invoice`, `builder`, `order`, `warning`, `error`, `progress` | — |

Trades, sends and withdrawals return `{ hash, blockNumber, path, timing }`. `timing.clickToIncludedMs` is measured on your machine,
and `timing.stages` holds each step.

`payment` and `invoice` events are delivered **at least once**, also after a restart when the store is persistent. A
handler that throws gets the event again. So handle each `payment.id` once, and each `invoice.id` once per status. After a
reversal the same payment can come back with the same id.

Every option and result, and all limits of repeated calls: [API reference](https://sottoprivacy.xyz/docs/sdk/api).

### Errors

Every rejection is a `SottoError` with a stable `code`: `INVALID_ARGUMENT`, `INSUFFICIENT_BALANCE`, `NO_ROUTE`,
`SLIPPAGE`, `PRICE_CHECK`, `FEE_TOO_HIGH`, `RELAYER_REFUSED`, `SERVICE_UNAVAILABLE`, `NOT_READY` (also: the store is in use
by another process or client, or cannot be written, or another tab made the same action), `LIMIT`, `EXIT_QUEUED`, `TIMEOUT`, `OUTCOME_UNKNOWN` (it may still land: look before you
act again), `KEY`, `RECIPIENT_KEY` (the recipient's post-quantum key is not published, or does not match the address;
nothing was sent), `NAME_UNAVAILABLE` (nobody registered this @name, or it has no post-quantum key yet), `ALREADY_PAID`
(`pay(link)`: this wallet already paid it; any action: your earlier try of the same one went through, see `hash`), `UNKNOWN`.

Messages and `cause` are redacted: no URLs, so no RPC API keys. `retryable` is true only when the action never reached the
relayer and repeating it is safe. The client starts those again itself (`retry: { attempts, delayMs }`, default 2 attempts).

After a submission the rules are stricter, because a relayer that refused a transaction, or did not answer, may still send
it later:

- **One call acts at most once.** Inside one call the wallet may replace a refused transaction (an outdated state, a bad
  route). The new one always spends a note of every earlier one, so the chain accepts at most one of them.
- **An error after a submission says so.** It is `RELAYER_REFUSED` if the relayer refused the transaction, and
  `OUTCOME_UNKNOWN` in every other case, also if the price or the fee stopped the second try inside the call. Both have
  `retryable: false`, and the transaction may still go through.
- **The same call again is safe, also after a crash.** Every transaction is written to the store before the relayer gets it.
  If you make the same call again, the new transaction excludes the old one, so at most one of them goes through. If the old one
  is on chain already, you get `ALREADY_PAID` with its `hash` and nothing is sent. You are told once, however old it is; the call
  after that is a new action. This needs the same persistent store.
- **"The same" is not always the exact amount.** For `send` it is: same recipient, token and amount. For withdrawals, swaps,
  quick trades, `hyperevm.send` and `perps.fund`, amounts within 3 % count as the same, because public amounts are rounded. So if
  an earlier one is still open and you want a second one of nearly the same size, you can get `ALREADY_PAID` once: call again.
- **Anything else is a new action** and can go through in addition to the open one. Check the balance first.
- **Two tabs on one store:** if both make the same call at the same time, one is sent. The other gets `NOT_READY` with
  `retryable: false`, and the client does not repeat it. Show the user the balance first. Browsers need https for this.
- **Nothing is sent without that record.** If the store cannot be written, you get `NOT_READY`. If 4,000 transactions
  are open, new actions get `LIMIT`; repeating one of the open ones still works, up to 2,000 open tries per action.
- **A damaged record stops payments.** You get `NOT_READY` with `retryable: false`. Check which of your last payments arrived,
  then call `resetOpenRecord({ earlierPaymentsChecked: true })`. An earlier payment that is still open can land after that.
- **For lists of payments, and for payments your program repeats by itself, use `payouts` or `pay(link)`.** They know each
  payment by its id or link, not by its amount, so two equal payments stay two.
- **Nothing waits for ever.** If the relayer does not say within 60 seconds that it sent the transaction, the call ends with
  an error, and payouts report the item as `unknown`. `close()` takes at most 30 seconds (`close({ waitMs })`). Quotes end after
  10 seconds without an answer, and `orders.cancel()` does not wait for orders that are running. If the store
  does not answer, a send, withdrawal or trade ends with `NOT_READY` within about 30 seconds and nothing is sent. Every call of a
  store of your own must end: until it does, that store stays blocked.

### The store

| Store | Use |
|---|---|
| `fileStore(path)` (Node) | one JSON file, values encrypted with a key made from your viewing key. Belongs to **one process** (`<path>.lock`) |
| `webStorageStore(localStorage)` | browsers. A second tab gets `NOT_READY` for payments, invoices, payouts and for calls of `builder`; its trades still count for the builder fee. Orders and perps work in several tabs. Payouts, the builder fee, orders and perps fundings need https |
| none (memory) | tests. Orders, payouts and perps funding refuse it; invoices and owed builder fees are lost at exit (the builder fee warns: `BUILDER_FEE_NOT_PERSISTED`) |

Keep the file: it knows what was already sent. **Never put an old copy back while payouts are unfinished.** It has
forgotten the payments since then, and they would go out again.

### Post-quantum notes

A private balance is made of *notes*: encrypted records on chain. Notes to others are encrypted with X25519 **and**
ML-KEM-768 together, so somebody who stores the chain today and gets a quantum computer later has to break both.

- **What this does not cover.** The zero-knowledge proofs (UltraHonk over BN254) and the ECDSA signatures of Elysium
  accounts are **not** quantum-resistant. The post-quantum part protects the *contents of notes on chain* (amounts,
  tokens, note keys), not the proof system and not public accounts.
- **Address.** `sotto1` + 192 hex characters (198 in all): note public key, X25519 encryption key and the SHA3-256 hash
  of your ML-KEM-768 public key. The old 134-character form is refused.
- **Keys** are derived from your seed (HKDF-SHA256, their own labels), so the recovery phrase restores everything.
- **Notes to yourself** (change, deposits, swap results) use a symmetric key from your seed.
- **One size.** Every encrypted output is 1,224 bytes, dummies included, so a payment cannot be told from change by its
  outputs. Older 159-byte notes are still read.
- **Key directory.** The ML-KEM key (1,184 bytes) does not fit in an address. `ready()` publishes it once to the
  indexer's key directory: an HTTP request, never a transaction. A sender accepts a key only if it matches the hash in
  the address, so the directory can withhold a key but not replace one. Lookups fetch a whole group of keys, so the
  indexer does not learn whom you pay.
- **Payment links.** `paymentLink({ withKey: true })` and every invoice link carry the key (about 1,790 characters for the
  address and the key), so the payer needs no directory.
- **@names** are resolved on chain through the name registry, which holds the hash of the ML-KEM key. A name nobody
  registered, or one without that hash, gives `NAME_UNAVAILABLE`. There is no fallback to weaker encryption.
- **Auditors.** `exportAuditorKeys()` returns everything needed to read your whole private history, and nothing to spend.

### What our servers see

The relayer sees each finished proof with its public inputs (as everyone does on chain) and the IP that sent it. The
quote proxy sees the pair and size of a swap you quote and, for orders, price checks of a reference size and one
full-size quote right before a fill. The indexer serves the same list to everybody, so it does not learn which payments
are yours. No server sees your keys, balance, invoices, payout lists, trigger levels or schedules. Details:
<https://sottoprivacy.xyz/docs/sdk/privacy>.

### Browser

```ts
import { Sotto, webStorageStore } from '@sottoprivacy/sdk'
const sotto = await Sotto.connect({ signer: { signMessage: (m) => wallet.signMessage(m) }, store: webStorageStore(localStorage) })
```

Run the client in a Web Worker for a smooth UI (proving uses WebAssembly). The prover files ship in
`@sottoprivacy/sdk/artifacts/*`. If your bundler does not copy them, serve them and pass `prover: artifactFiles('https://…/artifacts')`.
Never ask users to sign the Sotto key message on a site they do not trust: the signature is the key to their private
balance.

## Examples

They ship in `node_modules/@sottoprivacy/sdk/examples/` and run with `npx tsx`.

| For builders | |
|---|---|
| `export-view-keys.ts` | write the view-only keys to a file, on your own machine |
| `checkout-server.ts`, `checkout-page.ts` | invoices, a payment page with a "Pay with Sotto" button and signed webhooks, on a server that cannot spend |
| `telegram-bot.ts` | make invoices in Telegram and get a message when they are paid |
| `payouts.ts` | pay everybody in a CSV file; can be stopped and started again |
| `swap-app.ts` | a swap app that shows and collects its own fee |

| For bots | |
|---|---|
| `dca.ts`, `twap.ts`, `take-profit-stop-loss.ts` | client-side orders |
| `withdraw-in-waves.ts` | a withdrawal in parts, each to a new address |
| `sniper.ts` | buy new launches within hard limits |
| `perps-bot.ts` | Hyperliquid perps from a fresh account |

They are tested against a mock backend, not with real funds. Read one before you run it with money.
