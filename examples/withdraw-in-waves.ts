/**
 * Withdraw in waves: split a withdrawal into `parts` of varied size at jittered times over `duration`, each to a NEW
 * one-time address of your seed with a gas drop. The schedule stays on this machine (no server ever holds the plan or
 * pre-signed parts), so the parts are separate, unrelated-looking exits. Recover each address's key with
 * `sotto.freshAccount(index)` (the index is in the order's fills / the wallet history).
 *
 *   npx tsx withdraw-in-waves.ts USDC 2500 5 6h
 */
import type { Sotto } from '@sottoprivacy/sdk/node'
import { connectFromEnv, isMain, runUntil } from './_cli.js'
import { parseDuration } from './dca.js'

export interface WavesConfig {
  token: string
  total: string
  parts: number
  durationMs: number
  /** explicit recipients instead of fresh addresses (cycled) */
  to?: `0x${string}`[]
}

export function setupWaves(sotto: Sotto, c: WavesConfig) {
  return sotto.order({ kind: 'withdraw-waves', token: c.token, total: c.total, parts: c.parts, durationMs: c.durationMs, ...(c.to ? { to: c.to } : {}), label: 'waves example' })
}

if (isMain(import.meta.url)) {
  const [token, total, parts, duration] = process.argv.slice(2)
  const sotto = await connectFromEnv()
  const o = await setupWaves(sotto, { token, total, parts: Number(parts), durationMs: parseDuration(duration) })
  for (const s of o.slots ?? []) console.log('wave at', new Date(s.at).toISOString())
  sotto.orders.start()
  await runUntil(sotto, async () => (await sotto.orders.get(o.id))!.status !== 'active')
}
