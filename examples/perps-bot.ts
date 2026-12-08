/**
 * Perps bot: fund a FRESH one-time Hyperliquid account privately from the vault, open a position with Hyperliquid's
 * native TP / SL trigger orders, hold, close, and return the funds to the private balance on a private (random) delay.
 * The account's key is derived from your seed and stays in this process; Hyperliquid sees the account (public there,
 * like any account) but not who funded it, and not your IP (requests go through the Sotto proxy).
 *
 *   npx tsx perps-bot.ts BTC long 200 3 --tp 4 --sl -2 --hold 30m [--fund 500]
 */
import type { Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain } from './_cli.js'
import { parseDuration } from './dca.js'

export interface PerpsBotConfig {
  coin: string
  side: 'long' | 'short'
  /** position notional in USD */
  sizeUsd: string
  leverage: number
  /** take-profit / stop-loss as % price move in the position's favour / against it */
  tpPct?: number
  slPct?: number
  holdMs: number
  /** standard funding size in USDC if no account is active (100 / 500 / 1000 / 5000) */
  fundUsdc?: string
  /** end the session (close all + return funds privately) at the end (default true) */
  endSession?: boolean
}

export async function runPerpsBot(sotto: Sotto, c: PerpsBotConfig, h: { sleep?: (ms: number) => Promise<void>; log?: (...a: unknown[]) => void; maxWaitMs?: number } = {}) {
  const sleep = h.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)))
  const log = h.log ?? console.log
  let st = (await sotto.perps.status()) as { active: unknown; jobs?: { stage: string }[] }
  if (!st.active) {
    log('funding a fresh account with', c.fundUsdc ?? '100', 'USDC')
    await sotto.perps.fund(c.fundUsdc ?? '100')
    // funding settles through the bridge in ~10-60 s: advance the job until the account is ready
    for (let waited = 0; ; waited += 5_000) {
      await sotto.perps.tick()
      st = (await sotto.perps.status()) as typeof st
      if ((st.jobs ?? []).some((j) => j.stage === 'ready' || j.stage === 'credited')) break
      if ((st.jobs ?? []).some((j) => j.stage === 'refunded' || j.stage === 'failed')) throw new Error('funding failed (refunded to the private balance)')
      if (waited > (h.maxWaitMs ?? 10 * 60_000)) throw new Error('funding did not settle in time; it continues in the background')
      await sleep(5_000)
    }
  }
  const px = Number((await sotto.perps.mids())[c.coin])
  if (!(px > 0)) throw new Error(`no price for ${c.coin}`)
  const dir = c.side === 'long' ? 1 : -1
  const tp = c.tpPct !== undefined ? String(px * (1 + (dir * c.tpPct) / 100)) : undefined
  const sl = c.slPct !== undefined ? String(px * (1 + (dir * c.slPct) / 100)) : undefined
  log('open', c.side, c.coin, c.sizeUsd, 'USD at ~', px, 'tp', tp, 'sl', sl)
  const order = await sotto.perps.open({ coin: c.coin, side: c.side, size: c.sizeUsd, sizeIn: 'usd', leverage: c.leverage, ...(tp ? { tp } : {}), ...(sl ? { sl } : {}) })
  await sleep(c.holdMs)
  log('close', c.coin)
  await sotto.perps.close(c.coin)
  if (c.endSession ?? true) await sotto.perps.endSession({ timing: 'private' })
  return order
}

if (isMain(import.meta.url)) {
  const [coin, side, size, lev, ...rest] = process.argv.slice(2)
  const f = (n: string) => (rest.includes(`--${n}`) ? rest[rest.indexOf(`--${n}`) + 1] : undefined)
  const sotto = await connectFromEnv()
  sotto.startBackground()
  await runPerpsBot(sotto, {
    coin, side: side as 'long' | 'short', sizeUsd: size, leverage: Number(lev),
    ...(f('tp') ? { tpPct: Number(f('tp')) } : {}), ...(f('sl') ? { slPct: Number(f('sl')) } : {}),
    holdMs: parseDuration(f('hold') ?? '30m'), ...(f('fund') ? { fundUsdc: f('fund') } : {}),
  })
  console.log('done; the return runs on a private delay in the background (keep the bot running or run it again later)')
  await sotto.close()
}
