/**
 * Sniper: watch the supported Elysium launchpads for new launches and buy each one privately on its first liquidity,
 * within hard limits (per-launch size, total budget, number of launches, launchpads allowed, optional max price).
 * EVERY buy goes through a client-side `snipe` order (it waits on this machine, never on a server): it buys only when
 * the price is at most `maxPrice` and a buy-and-sell-back round trip loses at most `maxLossBps` (anti-snipe windows,
 * sniper fees and heavy launch taxes show up as that loss), confirmed on two checks in a row. Optionally places a
 * take-profit / stop-loss after each fill.
 *
 *   npx tsx sniper.ts watch 0.05 --budget 1 --max 10 --tp 100 --sl -50 [--pads montra,ascend] [--max-loss 20]
 *   npx tsx sniper.ts token 0xTOKEN 0.1 [maxPrice]        # one known token, pre-listing: buy on first liquidity
 *
 * Sniping is risky: most launches go to zero, taxes and anti-snipe fees apply. Use a dedicated bot seed.
 */
import type { Launch, Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, runUntil } from './_cli.js'
import { currentPrice } from './take-profit-stop-loss.js'

export interface SniperConfig {
  /** HYPE per launch */
  amount: string
  /** total HYPE the bot may spend */
  budget: string
  /** at most this many buys */
  maxLaunches: number
  /** accepted launchpad ids (default: all integrated) */
  launchpads?: string[]
  /** wait at most this long for first liquidity of a launch (default 10 min) */
  waitMs?: number
  /** never pay more than this (WHYPE per token) */
  maxPrice?: number
  /** at most this round-trip loss in bps (default 2,000 = 20 %) */
  maxLossBps?: number
  takeProfitPct?: number
  stopLossPct?: number
}

export class Sniper {
  spent = 0n
  bought: { token: string; launchpad: string; orderId: string; hash?: string; state: 'waiting' | 'filled' | 'unknown' }[] = []
  skipped: { token: string; reason: string }[] = []
  private seen = new Set<string>()
  private readonly now: () => number

  constructor(private readonly sotto: Sotto, private readonly c: SniperConfig, o: { now?: () => number } = {}) {
    this.now = o.now ?? Date.now
  }

  /** handle one launch (called by the watcher): a snipe order with the limits; the budget is reserved at once */
  async onLaunch(l: Launch): Promise<void> {
    const key = l.token.toLowerCase()
    if (this.seen.has(key)) return
    this.seen.add(key)
    const skip = (reason: string) => void this.skipped.push({ token: l.token, reason })
    if (!l.integrated) return skip('launchpad needs an owner allowlist first')
    if (this.c.launchpads && !this.c.launchpads.includes(l.launchpad)) return skip(`launchpad ${l.launchpad} not selected`)
    if (this.bought.length >= this.c.maxLaunches) return skip('max launches reached')
    const amount = await this.sotto.units('HYPE', this.c.amount)
    const budget = await this.sotto.units('HYPE', this.c.budget)
    if (this.spent + amount > budget || this.bought.length >= this.c.maxLaunches) return skip('budget used up')
    // reserved before any await below: parallel launches can never overspend
    this.spent += amount
    const slot = { token: l.token, launchpad: l.launchpad, orderId: '', state: 'waiting' as const }
    this.bought.push(slot)
    try {
      const o = await this.sotto.order({
        kind: 'snipe', token: l.token, amount, expiresAt: this.now() + (this.c.waitMs ?? 10 * 60_000), label: `snipe ${l.launchpad}`,
        ...(this.c.maxPrice !== undefined ? { maxPrice: this.c.maxPrice } : {}), ...(this.c.maxLossBps !== undefined ? { maxLossBps: this.c.maxLossBps } : {}),
      })
      slot.orderId = o.id
    } catch (e) {
      // the order was never placed: nothing can have been spent
      this.spent -= amount
      this.bought.splice(this.bought.indexOf(slot), 1)
      skip(`order refused: ${(e as Error).message}`)
    }
  }

  /**
   * Follow the snipe orders: a fill places the TP / SL; an order that expired / was cancelled / failed without a fill
   * gives its budget and slot back; an order paused with an unknown outcome keeps both (it may have bought).
   */
  async settle(): Promise<void> {
    const amount = await this.sotto.units('HYPE', this.c.amount)
    for (const b of [...this.bought]) {
      if (b.state !== 'waiting' || !b.orderId) continue
      const o = await this.sotto.orders.get(b.orderId)
      if (!o) continue
      const fill = o.fills.find((f) => !f.unknown)
      if (fill) {
        b.state = 'filled'
        b.hash = fill.hash
        try {
          await this.protect(b.token)
        } catch (e) {
          this.skipped.push({ token: b.token, reason: `TP / SL not placed: ${(e as Error).message}` })
        }
      } else if (o.fills.some((f) => f.unknown)) b.state = 'unknown'
      else if (o.status === 'expired' || o.status === 'cancelled' || o.status === 'failed') {
        this.spent -= amount
        this.bought.splice(this.bought.indexOf(b), 1)
        this.skipped.push({ token: b.token, reason: `no buy: order ${o.status}` })
      }
    }
  }

  /** take-profit / stop-loss on a fresh position (levels relative to the price now) */
  async protect(token: string) {
    if (this.c.takeProfitPct === undefined && this.c.stopLossPct === undefined) return
    const p = await currentPrice(this.sotto, token)
    await this.sotto.order({
      kind: 'exit', token,
      ...(this.c.takeProfitPct !== undefined ? { takeProfit: p * (1 + this.c.takeProfitPct / 100) } : {}),
      ...(this.c.stopLossPct !== undefined ? { stopLoss: p * (1 + this.c.stopLossPct / 100) } : {}),
      label: 'sniper exit',
    })
  }
}

const flag = (args: string[], name: string) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : undefined
}

if (isMain(import.meta.url)) {
  const [mode, ...rest] = process.argv.slice(2)
  const sotto = await connectFromEnv()
  sotto.startBackground() // keep tickets / relayer warm for the fastest buys
  sotto.orders.start()
  if (mode === 'token') {
    const [token, amount, maxPrice] = rest
    const o = await sotto.order({ kind: 'snipe', token, amount, ...(maxPrice ? { maxPrice: Number(maxPrice) } : {}), expiresAt: Date.now() + 24 * 36e5 })
    console.log('snipe order', o.id, 'waits for first liquidity of', token)
    await runUntil(sotto, async () => (await sotto.orders.get(o.id))!.status !== 'active')
  } else {
    const tp = flag(rest, 'tp')
    const sl = flag(rest, 'sl')
    const sn = new Sniper(sotto, {
      amount: rest[0], budget: flag(rest, 'budget') ?? rest[0], maxLaunches: Number(flag(rest, 'max') ?? 1),
      ...(flag(rest, 'max-loss') ? { maxLossBps: Math.round(Number(flag(rest, 'max-loss')) * 100) } : {}),
      ...(flag(rest, 'pads') ? { launchpads: flag(rest, 'pads')!.split(',') } : {}),
      ...(tp ? { takeProfitPct: Number(tp) } : {}), ...(sl ? { stopLossPct: Number(sl) } : {}),
    })
    const stop = sotto.launches.watch((l) => void sn.onLaunch(l).then(() => console.log('launch', l.launchpad, l.token, sn.bought.at(-1)?.token === l.token ? 'SNIPE ORDER' : sn.skipped.at(-1)?.reason)), { onError: (e) => console.error('watch', (e as Error).message) })
    await runUntil(sotto, async () => {
      await sn.settle()
      return sn.bought.filter((b) => b.state !== 'waiting').length >= Number(flag(rest, 'max') ?? 1)
    }, 2_000)
    stop()
  }
}
