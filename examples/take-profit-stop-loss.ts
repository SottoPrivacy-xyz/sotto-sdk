/**
 * Take-profit / stop-loss (+ optional trailing stop) on a token you hold privately: one order, whichever level comes
 * first sells (one-cancels-other). Levels are relative to the current price and stay ONLY in this process; the sell is
 * an ordinary private swap fired after a short random delay.
 *
 *   npx tsx take-profit-stop-loss.ts 0xTOKEN +60% -25% [trail%] [share]
 */
import type { Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, runUntil } from './_cli.js'

export interface ExitConfig {
  token: string
  /** +60 = sell when the price is 60 % above now */
  takeProfitPct?: number
  /** -25 = sell when the price is 25 % below now */
  stopLossPct?: number
  /** trailing stop distance in % from the highest price seen */
  trailingPct?: number
  /** share of the position to sell (0-1, default all) */
  share?: number
}

/** the current price at the engine's reference size (WHYPE per token) */
export async function currentPrice(sotto: Sotto, token: string): Promise<number> {
  const q = await sotto.quote('HYPE', token, '0.1')
  return 0.1 / (Number(q.amountOut) / 10 ** (await sotto.decimals(token)))
}

export async function setupExit(sotto: Sotto, c: ExitConfig) {
  const p = await currentPrice(sotto, c.token)
  return sotto.order({
    kind: 'exit',
    token: c.token,
    ...(c.takeProfitPct !== undefined ? { takeProfit: p * (1 + c.takeProfitPct / 100) } : {}),
    ...(c.stopLossPct !== undefined ? { stopLoss: p * (1 + c.stopLossPct / 100) } : {}),
    ...(c.trailingPct !== undefined ? { trailingBps: Math.round(c.trailingPct * 100) } : {}),
    fractionBps: Math.round((c.share ?? 1) * 10_000),
    label: 'tp/sl example',
  })
}

const pct = (s?: string) => (s === undefined || s === '-' ? undefined : Number(s.replace('%', '')))

if (isMain(import.meta.url)) {
  const [token, tp, sl, trail, share] = process.argv.slice(2)
  const sotto = await connectFromEnv()
  const o = await setupExit(sotto, { token, takeProfitPct: pct(tp), stopLossPct: pct(sl), trailingPct: pct(trail), ...(share ? { share: Number(share) } : {}) })
  console.log('exit order', o.id)
  sotto.orders.start()
  await runUntil(sotto, async () => (await sotto.orders.get(o.id))!.status !== 'active')
}
