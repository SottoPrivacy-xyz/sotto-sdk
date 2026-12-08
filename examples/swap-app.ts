/**
 * A small swap app with its own fee (a "builder fee"). It shows the fee before every trade and asks.
 *
 *   APP_FEE_ADDRESS=sotto1… npx tsx swap-app.ts
 *   > swap USDC HYPE 10
 *   > fees
 *   > quit
 *
 * The app fee comes ON TOP of Sotto's own fees. It is collected by this program, not by a contract: it is added up in the
 * user's encrypted state file and paid to APP_FEE_ADDRESS as one private payment once it is worth it, while the app runs.
 * So somebody who changes the code can leave it out, and you must tell your users about it, as describeTrade() does.
 */
import { createInterface } from 'node:readline/promises'
import { SottoError, type ActionResult, type BuilderOptions, type Quote, type Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, need } from './_cli.js'

/** 20 = 0.2 % of each trade; at most 100 (1 %) */
export const appFee = (address: string): BuilderOptions => ({ address, feeBps: 20 })

const SLIPPAGE_BPS = 50

/** base units → whole tokens */
export function format(v: bigint, decimals: number): string {
  const s = v.toString().padStart(decimals + 1, '0')
  const frac = s.slice(s.length - decimals).replace(/0+$/, '')
  return decimals && frac ? `${s.slice(0, -decimals)}.${frac}` : decimals ? s.slice(0, -decimals) : s
}

export interface Trade {
  from: string
  to: string
  amount: string
}

/** everything the user must know before saying yes */
export async function describeTrade(sotto: Sotto, t: Trade): Promise<{ quote: Quote; lines: string[] }> {
  const quote = await sotto.quote(t.from, t.to, t.amount)
  const [dIn, dOut, relayer] = await Promise.all([sotto.decimals(t.from), sotto.decimals(t.to), sotto.fee('HYPE', 'swap')])
  const least = (quote.amountOut * BigInt(10_000 - SLIPPAGE_BPS)) / 10_000n
  const f = quote.builderFee
  return {
    quote,
    lines: [
      `You pay         ${format(quote.amountIn, dIn)} ${t.from}`,
      `You get about   ${format(quote.amountOut, dOut)} ${t.to} (at least ${format(least, dOut)}), Sotto's 0.3 % swap fee is already taken off`,
      `Relayer fee     about ${format(relayer, 18)} HYPE`,
      // a quote without builderFee: no app fee on this pair
      f ? `App fee         ${format(f.amount, f.decimals)} ${f.symbol === 'WHYPE' ? 'HYPE' : f.symbol} (${f.bps / 100} %), on top, paid later from your private balance` : 'App fee         none',
    ],
  }
}

/** show, ask, trade. Nothing is traded without a "y" */
export async function confirmAndSwap(sotto: Sotto, t: Trade, ui: { print: (line: string) => void; ask: (question: string) => Promise<string> }): Promise<ActionResult | null> {
  for (const l of (await describeTrade(sotto, t)).lines) ui.print(l)
  if (!/^y(es)?$/i.test((await ui.ask('Trade? [y/N] ')).trim())) return null
  const r = await sotto.swap({ from: t.from, to: t.to, amount: t.amount, slippageBps: SLIPPAGE_BPS })
  ui.print(`Done: ${r.hash}`)
  return r
}

/** the app fees of this user: waiting, on their way, paid */
export async function feeReport(sotto: Sotto): Promise<string[]> {
  const rows = await sotto.builder.owed()
  if (!rows.length) return ['No app fees yet']
  return rows.map((b) => `${b.symbol === 'WHYPE' ? 'HYPE' : b.symbol}: ${b.formatted} to pay, ${format(b.inFlight, b.decimals)} on its way, ${format(b.settled, b.decimals)} paid`)
}

if (isMain(import.meta.url)) {
  const sotto = await connectFromEnv({ builder: appFee(need('APP_FEE_ADDRESS')) })
  sotto.on('builder', (e) => console.log(e.type === 'accrued' ? `App fee of that trade: ${e.formatted} ${e.symbol}` : `App fees paid: ${e.formatted} ${e.symbol} (${e.hash})`))
  // also pays the app fee, at a random time after it is worth a transaction
  sotto.startBackground()
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  const ui = { print: (l: string) => console.log(l), ask: (q: string) => rl.question(q) }
  for (;;) {
    const [cmd, from, to, amount] = (await ui.ask('> ')).trim().split(/\s+/)
    if (cmd === 'quit') break
    try {
      if (cmd === 'fees') for (const l of await feeReport(sotto)) ui.print(l)
      else if (cmd === 'swap' && amount) await confirmAndSwap(sotto, { from, to, amount }, ui)
      else ui.print('swap <from> <to> <amount>   |   fees   |   quit')
    } catch (e) {
      // a trade whose outcome is unknown may still go through: say so instead of "failed"
      const x = e as SottoError
      if (x.code === 'ALREADY_PAID') ui.print(`Your earlier trade of this pair and about this amount went through (${x.hash}). No second one was made. Enter it again if you want another.`)
      else ui.print(x.hash || (!x.retryable && ['OUTCOME_UNKNOWN', 'RELAYER_REFUSED'].includes(x.code)) ? `The trade may still go through. The same pair with the same amount again replaces it, so at most one happens. Check your balance before any other trade (${x.message})` : `Not traded: ${x.message}`)
    }
  }
  rl.close()
  await sotto.close()
}
