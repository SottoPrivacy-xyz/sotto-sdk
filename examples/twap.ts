/**
 * TWAP: buy (spend HYPE) or sell (a token amount) in `parts` over `duration`. Part sizes vary ±15 % and times are
 * jittered, so the parts do not line up as one plan on chain; the plan itself never leaves this process.
 *
 *   npx tsx twap.ts buy 0xTOKEN 2 8 4h [limitPrice]
 *   npx tsx twap.ts sell 0xTOKEN 150000 10 12h
 */
import type { Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, runUntil } from './_cli.js'
import { parseDuration } from './dca.js'

export interface TwapConfig {
  side: 'buy' | 'sell'
  token: string
  /** buy: HYPE to spend; sell: tokens to sell (decimal string) */
  total: string
  parts: number
  durationMs: number
  limitPrice?: number
}

export function setupTwap(sotto: Sotto, c: TwapConfig) {
  return sotto.order({ kind: 'twap', side: c.side, token: c.token, total: c.total, parts: c.parts, durationMs: c.durationMs, ...(c.limitPrice ? { limitPrice: c.limitPrice } : {}), label: 'twap example' })
}

if (isMain(import.meta.url)) {
  const [side, token, total, parts, duration, limit] = process.argv.slice(2)
  const sotto = await connectFromEnv()
  const o = await setupTwap(sotto, { side: side as 'buy' | 'sell', token, total, parts: Number(parts), durationMs: parseDuration(duration), ...(limit ? { limitPrice: Number(limit) } : {}) })
  console.log('TWAP', o.id, o.slots?.length, 'parts')
  sotto.orders.start()
  await runUntil(sotto, async () => (await sotto.orders.get(o.id))!.status !== 'active')
}
