/**
 * Pay many people privately from a CSV file: salaries, rewards, refunds. It can be stopped, killed and started again;
 * nobody is paid twice and nobody is forgotten.
 *
 *   npx tsx payouts.ts check   payroll.csv                        read the file and show the totals
 *   npx tsx payouts.ts run     payroll-2026-12 payroll.csv [6h]   send (spread over 6 hours), or go on after a stop
 *   npx tsx payouts.ts status  payroll-2026-12
 *   npx tsx payouts.ts resolve payroll-2026-12 alice sent|retry   decide about an item whose outcome is unknown
 *
 * The file: a header line, then one payment per line. `to` is a sotto1… address, a sotto: payment link or an @name.
 *
 *   id,to,token,amount
 *   alice,sotto1…,USDC,1500
 *   bob,@bob,USDC,1200.50
 *
 * What keeps people from being paid twice is the run id ("payroll-2026-12") together with the state file (SOTTO_STATE):
 *  - the same list under a NEW run id is a new payout and pays everybody again;
 *  - so does the same list with another state file, or with an old copy of it. Never restore an old copy, and never run
 *    one payout on two machines;
 *  - a file you changed is refused under the same run id. Put only the new payments into a new run.
 */
import { readFileSync } from 'node:fs'
import { checkRecipient, type PayoutItem, type PayoutRun, type PayoutStatus, type Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain } from './_cli.js'
import { parseDuration } from './dca.js'

/** strict on purpose: a line that is not exactly understood stops everything before the first payment */
export function parsePayoutCsv(text: string): PayoutItem[] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/)
  if (lines[0].trim() !== 'id,to,token,amount') throw new Error('line 1 must be: id,to,token,amount')
  const items: PayoutItem[] = []
  const seen = new Set<string>()
  lines.forEach((line, n) => {
    if (n === 0 || !line.trim()) return
    const f = line.split(',').map((x) => x.trim())
    const bad = (why: string) => new Error(`line ${n + 1}: ${why}`)
    if (line.includes('"')) throw bad('quotes are not supported (no commas inside a field, amounts like 1200.50)')
    if (f.length !== 4 || f.some((x) => !x)) throw bad('expected 4 fields: id,to,token,amount')
    const [id, to, token, amount] = f
    if (!/^\d+(\.\d+)?$/.test(amount)) throw bad(`not an amount: ${amount}`)
    if (seen.has(id)) throw bad(`the id ${id} is used twice`)
    seen.add(id)
    try {
      checkRecipient(to)
    } catch (e) {
      throw bad((e as Error).message)
    }
    items.push({ id, to, token, amount })
  })
  if (!items.length) throw new Error('the file has no payments')
  return items
}

/** what is left to send, per token, in base units */
async function openTotals(sotto: Sotto, items: { token: string; amount: PayoutItem['amount'] }[]): Promise<Map<string, bigint>> {
  const sum = new Map<string, bigint>()
  for (const i of items) {
    const token = sotto.token(i.token)
    sum.set(token, (sum.get(token) ?? 0n) + (await sotto.units(token, i.amount)))
  }
  return sum
}

/** create the run or find it again, check the balance, and send what is left */
export async function runPayouts(sotto: Sotto, p: { id: string; items: PayoutItem[]; spreadMs?: number }, o: { log?: (line: string) => void; onRun?: (r: PayoutRun) => void } = {}): Promise<PayoutStatus> {
  const log = o.log ?? console.log
  const run = await sotto.payouts.create(p)
  o.onRun?.(run)
  const before = run.status()
  if (before.counts.sent) log(`${before.counts.sent} of ${before.counts.total} were already sent`)
  // an unknown item may already have been paid: it is not counted here
  for (const [token, amount] of await openTotals(sotto, before.items.filter((i) => i.state === 'pending' || i.state === 'failed'))) {
    if ((await sotto.balance(token)) < amount) throw new Error(`the private balance of ${token} does not cover what is left to send. Nothing was sent now: deposit more and run it again`)
  }
  const off = run.on('item', ({ item: i }) => {
    if (i.state !== 'sending' && i.state !== 'pending') log(`${i.id}: ${i.state}${i.hash ? ` ${i.hash}` : ''}${i.error ? ` (${i.error.code}: ${i.error.message})` : ''}`)
  })
  try {
    return await run.start()
  } finally {
    off()
  }
}

/** what a person has to do next; empty when everything is sent */
export function nextSteps(s: PayoutStatus): string[] {
  const out: string[] = []
  const ids = (state: string) => s.items.filter((i) => i.state === state).map((i) => i.id).join(', ')
  if (s.counts.failed) out.push(`Not sent: ${ids('failed')}. Certainly nothing went out. Fix the reason and run the same command again.`)
  if (s.counts.unknown) {
    out.push(
      `Outcome unknown: ${ids('unknown')}. The relayer has the payment and it may still arrive. Do not pay it in another way.`,
      '  1. Wait a few minutes and run the same command again: it looks the payment up on chain first, and goes on safely with one the relayer had refused.',
      `  2. Still unknown? Ask the recipient. It arrived: resolve ${s.id} <id> sent`,
      `     It did not arrive: resolve ${s.id} <id> retry, then run again. The new payment goes out only if the chain can accept just one of the two.`,
    )
  }
  if (s.counts.pending) out.push(`Still to send: ${s.counts.pending}${s.reason ? ` (${s.reason})` : ''}. Run the same command again.`)
  return out
}

const finish = (s: PayoutStatus) => {
  console.log(`${s.id}: ${s.state}, ${s.counts.sent} of ${s.counts.total} sent`)
  for (const l of nextSteps(s)) console.log(l)
  // for cron jobs and scripts: 0 = everybody is paid, 2 = somebody has to look
  process.exitCode = s.state === 'done' ? 0 : 2
}

if (isMain(import.meta.url)) {
  const [mode, a, b, c] = process.argv.slice(2)
  if (!['check', 'run', 'status', 'resolve'].includes(mode) || !a) throw new Error('usage: payouts.ts check <file> | run <run id> <file> [duration] | status <run id> | resolve <run id> <item id> sent|retry')
  const csv = mode === 'check' ? a : mode === 'run' ? b : undefined
  const items = csv ? parsePayoutCsv(readFileSync(csv, 'utf8')) : []
  const sotto = await connectFromEnv()
  try {
    if (mode === 'check') {
      console.log(items.length, 'payments')
      for (const [token, amount] of await openTotals(sotto, items)) console.log('total', amount, 'base units of', token, '- private balance', await sotto.balance(token))
    } else if (mode === 'run') {
      finish(
        await runPayouts(sotto, { id: a, items, ...(c ? { spreadMs: parseDuration(c) } : {}) }, {
          // Ctrl-C: the payment that is on its way is finished first
          onRun: (r) => void process.once('SIGINT', () => void r.stop()),
        }),
      )
    } else {
      const run = await sotto.payouts.get(a)
      if (!run) throw new Error(`no payout run ${a} in this state file`)
      if (mode === 'resolve') {
        if (!b || (c !== 'sent' && c !== 'retry')) throw new Error('usage: payouts.ts resolve <run id> <item id> sent|retry')
        const i = await run.resolve(b, c)
        console.log(`${i.id}: ${i.state}`)
      }
      finish(run.status())
    }
  } finally {
    await sotto.close()
  }
}
