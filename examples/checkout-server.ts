/**
 * A private checkout: your shop asks for an invoice, the buyer gets a page with the exact amount and the payment link,
 * and your shop gets a signed webhook when the payment is on chain. The server holds VIEW-ONLY keys: it sees payments
 * and cannot spend them.
 *
 *   1. on your own machine:  npx tsx export-view-keys.ts ./sotto-view-keys.json
 *   2. on the server:        CHECKOUT_API_KEY=… CHECKOUT_WEBHOOK_SECRET=… CHECKOUT_WEBHOOK_URL=https://shop.example/sotto \
 *                            CHECKOUT_PUBLIC_URL=https://pay.example npx tsx checkout-server.ts
 *
 * Make each secret with `openssl rand -hex 32`. The server listens on this machine only (PORT, default 8787): put a
 * reverse proxy with TLS and rate limits in front of it.
 *
 *   POST /invoices           Authorization: Bearer <CHECKOUT_API_KEY>   { "orderId": "1042", "token": "USDC", "amount": "25" }
 *   GET  /pay/<invoice id>   the buyer's page
 *
 * Only your shop's backend may create invoices, so a buyer can never choose the price. Asking again for the same order
 * returns the same invoice, and new ones are limited (maxNewPerHour): each price has a limited number of unique amounts.
 * Your shop must also limit how many orders one customer can start, or one visitor uses up the limit for all.
 *
 * A payment counts when its block is FINAL, some minutes after it was made, so "paid" is never taken back. With
 * CHECKOUT_FINALITY=latest it counts as soon as it is in a block. A chain reorganisation can then remove it again: your
 * shop gets `invoice.reversed` and must go back to `invoice.status`. Choose that only for goods you can still hold back.
 *
 * Run ONE checkout server per address, with one state file: two would give out the same amounts. Use an address that only
 * the shop uses.
 *
 * The page (checkout-page.ts) has a "Pay with Sotto" button for buyers with the Sotto extension.
 *
 * In your shop: check every webhook with verifyWebhook() on the RAW body, handle each `id` once (the same one can come
 * again), and ship by itself on `invoice.paid` only. `invoice.late` needs a decision by you, and `invoice.overpaid` means
 * that there is money to give back (a buyer who pays twice causes `paid`, then `overpaid`). A payment does not say who sent
 * it: for a refund, ask the buyer for an address.
 */
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { fileURLToPath } from 'node:url'
import { SottoError, type Invoice, type PaymentWatcher } from '@sottoprivacy/sdk/node'
import { isMain, need, watcherFromEnv } from './_cli.js'
import { page, pagePolicy, statusOf } from './checkout-page.js'

export interface CheckoutConfig {
  /** what your shop's backend sends as `Authorization: Bearer …` */
  apiKey: string
  webhookUrl: string
  webhookSecret: string
  /** where buyers reach this server, e.g. https://pay.example */
  publicUrl: string
  /** how long a buyer has to pay (default 30 minutes) */
  expiresInMs?: number
  /**
   * New invoices in one hour (default 50). An unpaid amount is free again 7 days after its invoice ended, and a price of 1 USDC
   * or more has about 9,000 of them: with 50 an hour they never run out, even if all orders have the same price.
   */
  maxNewPerHour?: number
  /** the file of '@sottoprivacy/sdk/dapp', for the "Pay with Sotto" button; without it the page has the link only */
  dappScript?: string
  fetch?: typeof fetch
}

const MAX_BODY = 4_096

// ------------------------------------------------------------------ signatures (copy verifyWebhook into your shop)

const hmac = (secret: string, t: number | string, body: string) => createHmac('sha256', secret).update(`${t}.${body}`).digest()

/** the `Sotto-Signature` header: HMAC-SHA256 over the time and the exact body */
export const signWebhook = (secret: string, body: string, t = Math.floor(Date.now() / 1000)) => `t=${t},v1=${hmac(secret, t, body).toString('hex')}`

/** true only for a body signed with `secret` in the last 5 minutes. `body` is the raw text, not re-made JSON */
export function verifyWebhook(secret: string, header: string | undefined, body: string, now = Math.floor(Date.now() / 1000)): boolean {
  const m = /^t=(\d{1,12}),v1=([0-9a-f]{64})$/.exec(header ?? '')
  if (!m || Math.abs(now - Number(m[1])) > 300) return false
  return timingSafeEqual(Buffer.from(m[2], 'hex'), hmac(secret, m[1], body))
}

/** compares in constant time; hashing first hides the length too */
const sameSecret = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest())

// ------------------------------------------------------------------ the server

class HttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

/** the request body, at most MAX_BODY bytes: a larger one is refused at once and never kept in memory */
const readBody = (req: IncomingMessage) =>
  new Promise<string>((ok, no) => {
    const parts: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size <= MAX_BODY) parts.push(c)
      else no(new HttpError(413, 'the body is too large')) // the rest is thrown away, for at most requestTimeout
    })
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8')))
    req.on('error', no)
  })

/** what the API takes: checked field by field, everything else is ignored */
function readOrder(text: string): { orderId: string; token: 'USDC' | 'HYPE'; amount: string; label?: string } {
  let x: Record<string, unknown> | null
  try {
    x = JSON.parse(text)
  } catch {
    throw new HttpError(400, 'the body must be JSON')
  }
  if (!x || typeof x !== 'object') throw new HttpError(400, 'the body must be a JSON object')
  const { orderId, token, amount, label } = x
  if (typeof orderId !== 'string' || !/^[\w.-]{1,64}$/.test(orderId)) throw new HttpError(400, 'orderId: 1 - 64 letters, digits, . _ -')
  if (token !== 'USDC' && token !== 'HYPE') throw new HttpError(400, 'token: USDC or HYPE')
  if (typeof amount !== 'string' || !/^\d{1,9}(\.\d{1,6})?$/.test(amount)) throw new HttpError(400, "amount: a decimal string like '25' or '12.50'")
  if (label !== undefined && typeof label !== 'string') throw new HttpError(400, 'label: a string')
  return { orderId, token, amount, ...(label !== undefined ? { label } : {}) }
}

const orderOf = (i: Invoice) => (i.metadata as { orderId?: string } | undefined)?.orderId

export function createCheckout(shop: PaymentWatcher, c: CheckoutConfig): Server {
  const post = c.fetch ?? fetch
  const policy = pagePolicy(c.dappScript === undefined ? undefined : `${c.publicUrl}/sotto-dapp.js`)

  // ---------------- webhooks: an event counts as delivered when your shop answered 2xx; otherwise the SDK gives it to
  // this handler again a few seconds later, also after a restart
  shop.on('invoice', async ({ invoice: i, reversed }) => {
    const what = reversed ? 'reversed' : i.status
    const body = JSON.stringify({
      // paidAt: an invoice that is paid again after a reversal is a new event
      id: `${i.id}.${what}.${i.paidAt ?? 0}`, type: `invoice.${what}`, orderId: orderOf(i),
      invoice: { id: i.id, status: i.status, token: i.token, symbol: i.symbol, amount: i.amount, amountDue: i.amountDue, received: i.received, paidAt: i.paidAt },
    })
    const r = await post(c.webhookUrl, {
      method: 'POST', body, redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json', 'sotto-signature': signWebhook(c.webhookSecret, body) },
    })
    await r.body?.cancel()
    if (!r.ok) throw new Error(`the webhook of ${i.id} was answered with ${r.status}: it is sent again`)
  })

  // ---------------- invoices: one per order. One request at a time, so that two at once cannot make two invoices
  let orders: Map<string, string> | undefined
  let recent: number[] = [] // when the invoices of the last hour were made
  let queue: Promise<unknown> = Promise.resolve()
  const invoiceFor = (o: ReturnType<typeof readOrder>): Promise<{ invoice: Invoice; created: boolean }> => {
    const run = queue.then(async () => {
      // the list is newest first: turned around, the newest invoice of an order wins
      if (!orders) {
        const all = (await shop.invoices.list()).reverse()
        orders = new Map(all.flatMap((i) => (orderOf(i) ? [[orderOf(i)!, i.id] as const] : [])))
        recent = all.map((i) => i.createdAt)
      }
      const known = orders.get(o.orderId)
      const old = known ? await shop.invoices.get(known) : undefined
      if (old && old.status !== 'expired' && old.status !== 'cancelled') {
        const symbol = o.token === 'HYPE' ? 'WHYPE' : o.token
        if (old.symbol !== symbol || Number(old.amount) !== Number(o.amount)) throw new HttpError(409, 'this order already has an invoice with another price')
        return { invoice: old, created: false }
      }
      recent = recent.filter((t) => t > Date.now() - 3_600_000)
      if (recent.length >= (c.maxNewPerHour ?? 50)) throw new HttpError(429, 'too many new invoices in the last hour, try again later')
      const invoice = await shop.invoices.create({ token: o.token, amount: o.amount, label: o.label ?? `Order ${o.orderId}`, expiresInMs: c.expiresInMs ?? 30 * 60_000, metadata: { orderId: o.orderId } })
      orders.set(o.orderId, invoice.id)
      recent.push(invoice.createdAt)
      return { invoice, created: true }
    })
    queue = run.catch(() => {})
    return run
  }

  const send = (res: ServerResponse, status: number, type: string, body: string, headers: Record<string, string> = {}) => {
    res.writeHead(status, {
      'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'", ...headers,
    })
    res.end(body)
  }
  const json = (res: ServerResponse, status: number, x: unknown) => send(res, status, 'application/json', JSON.stringify(x))

  async function handle(req: IncomingMessage, res: ServerResponse) {
    const path = (req.url ?? '/').split('?')[0]
    if (req.method === 'POST' && path === '/invoices') {
      const key = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? ''
      // before the body is read
      if (!sameSecret(key, c.apiKey)) throw new HttpError(401, 'wrong API key')
      const { invoice: i, created } = await invoiceFor(readOrder(await readBody(req)))
      return json(res, created ? 201 : 200, { id: i.id, status: i.status, amount: i.amount, amountDue: i.amountDue, expiresAt: i.expiresAt, link: i.link, payUrl: `${c.publicUrl}/pay/${i.id}` })
    }
    if (req.method === 'GET' && path === '/sotto-dapp.js' && c.dappScript !== undefined) return send(res, 200, 'text/javascript', c.dappScript)
    // the id is 96 random bits: knowing it is the permission to see this page
    const m = req.method === 'GET' ? /^\/pay\/(inv_[0-9a-f]{24})(\/status)?$/.exec(path) : null
    const i = m ? await shop.invoices.get(m[1]) : undefined
    if (!i) throw new HttpError(404, 'not found')
    if (m![2]) return json(res, 200, statusOf(i))
    send(res, 200, 'text/html', page(i, { button: c.dappScript !== undefined }), { 'content-security-policy': policy })
  }

  const server = createServer((req, res) => {
    handle(req, res).catch((e) => {
      if (res.headersSent) return res.destroy()
      if (e instanceof HttpError) return json(res, e.status, { error: e.message })
      if (e instanceof SottoError && e.code === 'INVALID_ARGUMENT') return json(res, 400, { error: e.message })
      // the code only: no internals for the outside, no request data in the log
      console.error('[checkout]', e instanceof SottoError ? `${e.code}: ${e.message}` : (e as Error)?.name)
      json(res, 503, { error: 'not available, try again later' })
    })
  })
  server.requestTimeout = 10_000
  server.headersTimeout = 10_000
  return server
}

/** https, or plain http to this very machine (also http://shop.localhost, to try the button with a dev build of the extension) */
export function checkUrl(name: string, value: string): string {
  const u = new URL(value)
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && /^(127\.0\.0\.1|(.+\.)?localhost)$/.test(u.hostname))) throw new Error(`${name} must be an https URL`)
  return value
}

/** the one self-contained file behind '@sottoprivacy/sdk/dapp' (no keys, no prover, no imports) */
function dappFile(): string | undefined {
  try {
    return readFileSync(fileURLToPath(import.meta.resolve('@sottoprivacy/sdk/dapp')), 'utf8')
  } catch {
    console.warn('@sottoprivacy/sdk/dapp was not found: the page has no "Pay with Sotto" button')
    return undefined
  }
}

if (isMain(import.meta.url)) {
  const shop = watcherFromEnv('./checkout-state.json')
  const server = createCheckout(shop, {
    apiKey: need('CHECKOUT_API_KEY', 32), webhookSecret: need('CHECKOUT_WEBHOOK_SECRET', 32),
    webhookUrl: checkUrl('CHECKOUT_WEBHOOK_URL', need('CHECKOUT_WEBHOOK_URL')), publicUrl: checkUrl('CHECKOUT_PUBLIC_URL', need('CHECKOUT_PUBLIC_URL')).replace(/\/+$/, ''),
    dappScript: dappFile(),
  })
  const port = Number(process.env.PORT ?? 8787)
  server.listen(port, '127.0.0.1', () => console.log('checkout on port', port))
  const stop = () => {
    server.close()
    void shop.close()
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
  await shop.invoices.start({ finality: process.env.CHECKOUT_FINALITY === 'latest' ? 'latest' : 'finalized' })
}
