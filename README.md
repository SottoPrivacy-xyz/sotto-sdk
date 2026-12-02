# @sotto/sdk

Private balances, sends, swaps, quick meme trades, withdrawals, Hyperliquid perps from fresh accounts and
client-side orders on **Elysium** (EVM chain 99901), from Node or the browser.

- **Keys and proofs stay in your process.** Proofs (Noir + UltraHonk, no trusted setup) are made locally; the relayer
  only receives finished proofs. No key, seed or signature is ever sent anywhere.
- **Orders never leave your machine.** Limit, take-profit / stop-loss / trailing, DCA, TWAP, snipes and withdrawals in
  waves run in your process. Trigger levels and schedules are never sent to a server: each part goes out as an ordinary
  private transaction after a random delay.
- **Sub-second.** Measured click → inclusion on Elysium mainnet (see [Speed](#speed)).

Full docs: <https://sottoprivacy.xyz/docs/sdk>.

```bash
npm install @sotto/sdk
```

Node ≥ 20 (ESM), or any modern browser / bundler. TypeScript types included.

## Quickstart

```ts
import { Sotto, fileStore } from '@sotto/sdk/node'

const sotto = await Sotto.connect({
  seed: process.env.SOTTO_SEED!,          // or { privateKey } or { signer }
  store: fileStore('./sotto-state.json'), // encrypted device state (synced notes, tickets, orders)
})
console.log('my private address', sotto.address) // sotto1…

await sotto.deposit('HYPE', '1')                  // public → private (the deposit itself is public)
console.log(await sotto.balances())

const r = await sotto.send('sotto1q…friend', 'USDC', '25') // private → private
console.log(r.hash, r.timing.clickToIncludedMs, 'ms')

await sotto.swap({ from: 'USDC', to: 'HYPE', amount: '10', slippage: 0.5 })
await sotto.buy('0xMemeToken…', '0.1')            // quick buy (ticket / prepared swap / proof at call)
await sotto.sell('0xMemeToken…', { share: 0.5 })  // sell half the position
await sotto.withdraw({ token: 'USDC', amount: '100' }) // to a fresh one-time address, with gas drop
sotto.close()
```

Amounts are **decimal strings in whole tokens** (`'0.1'`) or **bigints in base units** (`100000000000000000n`).
Numbers are refused (precision). Tokens are addresses or `'HYPE'` / `'WHYPE'` / `'USDC'`.

## API at a glance

| Call | What it does | Public on chain |
|---|---|---|
| `Sotto.connect({ seed \| privateKey \| signer, network?, rpcUrl?, services?, store? })` | derive keys locally, build the client | nothing |
| `ready()` | load the prover, sync the private state (called by every action on first use) | nothing |
| `balances()`, `balance(token)` | private balances | nothing |
| `deposit(token, amount)` / `makePrivate` | public → private | depositor, token, amount |
| `send(to, token, amount)` | private → private | that *a* private transaction happened |
| `swap({ from, to, amount, slippage })` | swap inside the private balance | the trade at the venue, not who made it |
| `buy(token, amountHype)` / `sell(token, { share \| amount })` | quick meme trades; `result.path` = `ticket` / `prepared` / `fallback` | same as swap |
| `withdraw({ token, amount, to?, fresh?, gasDrop? })` | private → public (fresh one-time address by default) | token, amount, recipient |
| `prepare.send / withdraw / swap(...)` → `submit()` | prove ahead, submit at the click | as the action |
| `quick.watch(token, { buy, sellShare })` | keep a quick buy / sell proved ahead | nothing |
| `perps.fund / open / close / return / endSession` | Hyperliquid perps from a fresh one-time account | the account and its trades, on Hyperliquid |
| `hyperevm.send({ to, amount })` | private USDC to a HyperEVM address | the arrival on HyperEVM |
| `order(spec)`, `orders.start()` | client-side orders | each fill as an ordinary private trade / exit |
| `launches.find / watch / tradable` | new launches on supported launchpads | nothing (chain reads) |
| `on('included' \| 'mark' \| 'order' \| 'warning' \| 'error', fn)` | events | — |

Every action returns `{ hash, blockNumber, path, timing }` where `timing.clickToIncludedMs` is measured on your machine
and `timing.stages` holds each step (`proof-ready`, `submitted`, `relayer-sent`, `included`, `confirmed`).

### Errors

Every rejection is a `SottoError` with a stable `code`: `INVALID_ARGUMENT`, `INSUFFICIENT_BALANCE`, `NO_ROUTE`,
`SLIPPAGE`, `PRICE_CHECK`, `FEE_TOO_HIGH`, `RELAYER_REFUSED`, `SERVICE_UNAVAILABLE`, `NOT_READY`, `LIMIT`,
`EXIT_QUEUED`, `TIMEOUT`, `OUTCOME_UNKNOWN`, `KEY`, `UNKNOWN`. Error messages and `cause` are redacted (no URLs, so no
RPC API keys). `retryable` is true only when the action never reached the relayer; the
client retries those itself (`retry: { attempts, delayMs }`, default 2 attempts) and **never** retries an action
after it was submitted (it could land twice). Such errors carry the `hash`.

## Bots: key handling

```ts
import { Sotto, fileStore, loadKeystore, saveKeystore, scrubEnv } from '@sotto/sdk/node'

// once: encrypt the bot's seed into a keystore file (scrypt + XChaCha20-Poly1305, mode 0600)
await saveKeystore('./bot.keystore.json', { seed: '…' }, passwordFromPrompt)

// every start: password from a prompt or a secret manager (or SOTTO_KEYSTORE_PASSWORD)
const secret = await loadKeystore('./bot.keystore.json')
scrubEnv()
const sotto = await Sotto.connect({ ...secret, store: fileStore('./bot-state.json'), rpcUrl: process.env.SOTTO_RPC_URL })
sotto.startBackground() // relayer keep-alive, ticket stock, perps jobs
```

- Use **one seed per bot**, funded with what it may lose.
- Adding an install (a device, a bot) to a seed already in use, or restoring a seed without its state file: run
  `await sotto.scanFreshAccounts({ client })` once first (rerun with a larger `laneProbe` if addresses are missing).
- While the relayer's gateway returns 5xx, order parts pause with outcome unknown (never sent twice).
- On Windows, file modes do nothing: `saveKeystore` / `fileStore` reset the file ACL to your user (`icacls`); keep
  bot files out of shared or synced folders.
- Keys never leave the process; the SDK never logs amounts, keys or addresses.
- `secretFromEnv()` reads `SOTTO_SEED` / `SOTTO_PRIVATE_KEY` (fine for tests; environment variables leak into child
  processes and crash dumps).
- The same seed gives the same private address as the Sotto extension and site wallet. A `privateKey` or `signer`
  derives a **different** private wallet (from a signature of the Sotto key message).

## Client-side orders

```ts
await sotto.order({ kind: 'exit', token: MEME, takeProfit: 0.0021, stopLoss: 0.0012, trailingBps: 1500 })
await sotto.order({ kind: 'dca', token: MEME, amount: '0.05', intervalMs: 6 * 3600e3, count: 28 })
await sotto.order({ kind: 'twap', side: 'sell', token: MEME, total: '150000', parts: 10, durationMs: 12 * 3600e3 })
await sotto.order({ kind: 'snipe', token: NEW_TOKEN, amount: '0.1', maxPrice: 0.00001 })
await sotto.order({ kind: 'withdraw-waves', token: 'USDC', total: '2500', parts: 5, durationMs: 6 * 3600e3 })
await sotto.order({ kind: 'limit-buy', token: MEME, amount: '0.2', maxPrice: 0.0015 })
sotto.orders.start() // runs while this process runs
```

Prices are in the pay token (WHYPE) per one whole token. Price checks quote a fixed reference size (exits: the sell
side); right before a fill the order's own size is quoted once and the level becomes the proof's minimum output. A
condition must hold on two checks in a row. A part whose outcome is unknown pauses the order instead of being re-sent.
Orders need a persistent store (`fileStore`). Withdrawal waves use standard amounts (USDC 10 … 5,000, WHYPE 0.5 … 100) in random order; TWAP parts get
randomised sizes (±15 %, exact total); all parts get jittered times. **Orders only execute while the
process runs** — that is the price of never handing them to a server. Perps TP / SL are Hyperliquid's own trigger
orders on your fresh account (`perps.open({ tp, sl })`), which are public on Hyperliquid like the position itself.

## Speed

Click → included in a block on Elysium mainnet, **measured** on 2026-12-01 (client in Central Europe, Sotto services
in Tokyo, ~0.27 s round trip; medians, details in the speed report):

| Action | Site wallet | SDK |
|---|---|---|
| Private send | **0.64 s** | 0.85 s |
| Private swap | **0.86 s** | 1.00–1.21 s |
| Quick buy (ticket) | **0.75 s** | — |
| Quick sell | **0.86 s** | 1.09 s (ticket) |
| Withdraw to a fresh address | **0.78 s** | 0.94 s |

Paths that prove at the call (no ticket or prepared swap ready) take a few seconds; `prepare.*`, `quick.watch` and
`startBackground()` keep the fast paths ready.

## What our servers see

The relayer sees each finished proof and its public inputs (as everyone does on chain) and the IP that sent it. The
quote proxy sees the pair and size of a swap you quote (it becomes public in the trade anyway) and, for orders, only
reference-size price checks. No server ever sees your keys, your balance, your trigger levels, your schedules or
which parts belong to one plan. Details: <https://sottoprivacy.xyz/docs/sdk/privacy>.

## Examples

`examples/` (runnable with `npx tsx`): `dca.ts`, `take-profit-stop-loss.ts`, `twap.ts`, `withdraw-in-waves.ts`,
`sniper.ts`, `perps-bot.ts`. They read the key from `SOTTO_KEYSTORE` + `SOTTO_KEYSTORE_PASSWORD` (or `SOTTO_SEED`).

## Browser

```ts
import { Sotto, webStorageStore } from '@sotto/sdk'
const sotto = await Sotto.connect({ signer: { signMessage: (m) => wallet.signMessage(m) }, store: webStorageStore(localStorage) })
```

Run the client in a Web Worker for a smooth UI (proving uses WebAssembly). The prover files ship in
`@sotto/sdk/artifacts/*`; if your bundler does not copy them, serve them and pass `prover: artifactFiles('https://…/artifacts')`.
Never ask users to sign the Sotto key message on a site they do not trust: the signature is the key to their private
balance.
