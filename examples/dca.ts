/**
 * Dollar-cost averaging: buy `amount` HYPE worth of a token every `every`, `count` times, skipping slots above
 * `maxPrice`. The schedule lives only in this process's encrypted store; each buy is an ordinary private swap at a
 * randomly shifted time. Nothing about the plan reaches any server.
 *
 *   SOTTO_KEYSTORE=bot.json SOTTO_KEYSTORE_PASSWORD=… npx tsx dca.ts 0xTOKEN 0.05 6h 28 [maxPrice]
 */
import type { Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, runUntil } from './_cli.js'

export interface DcaConfig {
  token: string
  /** HYPE per buy (decimal string) */
  amount: string
  everyMs: number
  count: number
  /** WHYPE per token: skip a slot above it */
  maxPrice?: number
}

export async function setupDca(sotto: Sotto, c: DcaConfig) {
  return sotto.order({ kind: 'dca', token: c.token, amount: c.amount, intervalMs: c.everyMs, count: c.count, ...(c.maxPrice ? { maxPrice: c.maxPrice } : {}), label: 'dca example' })
}

export const parseDuration = (s: string) => {
  const m = /^(\d+(?:\.\d+)?)(s|m|h|d)$/.exec(s.trim())
  if (!m) throw new Error(`bad duration ${s} (use 30m, 6h, 1d)`)
  return Math.round(Number(m[1]) * { s: 1e3, m: 6e4, h: 36e5, d: 864e5 }[m[2] as 's']!)
}

if (isMain(import.meta.url)) {
  const [token, amount, every, count, maxPrice] = process.argv.slice(2)
  const sotto = await connectFromEnv()
  const o = await setupDca(sotto, { token, amount, everyMs: parseDuration(every), count: Number(count), ...(maxPrice ? { maxPrice: Number(maxPrice) } : {}) })
  console.log('DCA order', o.id, 'first buy now, then every', every)
  sotto.orders.start()
  await runUntil(sotto, async () => (await sotto.orders.get(o.id))!.status !== 'active')
}
