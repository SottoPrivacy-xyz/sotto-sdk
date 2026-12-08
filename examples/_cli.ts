/**
 * Shared start-up of the examples.
 *
 * connectFromEnv: a client that can SPEND. Key from an encrypted keystore (SOTTO_KEYSTORE + SOTTO_KEYSTORE_PASSWORD) or
 * from SOTTO_SEED / SOTTO_PRIVATE_KEY, state in a local file (SOTTO_STATE), own RPC from SOTTO_RPC_URL. Prints only public
 * data. Use a DEDICATED seed funded with what it may lose.
 *
 * watcherFromEnv: a VIEW-ONLY client for servers that receive payments. Keys from the file that export-view-keys.ts
 * wrote (SOTTO_VIEW_KEYS_FILE), state in its OWN file, never the wallet's.
 *
 * A state file belongs to one process: give every program you run at the same time its own SOTTO_STATE.
 */
import { readFileSync } from 'node:fs'
import { Sotto, filePermissionWarning, fileStore, loadKeystore, secretFromEnv, scrubEnv, watchPayments, type ConnectOptions, type PaymentWatcher, type Secret } from '@sottoprivacy/sdk/node'

export async function secretForExample(): Promise<Secret> {
  const secret = process.env.SOTTO_KEYSTORE ? await loadKeystore(process.env.SOTTO_KEYSTORE) : secretFromEnv()
  scrubEnv()
  return secret
}

export async function connectFromEnv(o: Pick<ConnectOptions, 'builder'> = {}): Promise<Sotto> {
  const env = process.env
  const secret = await secretForExample()
  const sotto = await Sotto.connect({
    ...secret,
    ...o,
    store: fileStore(env.SOTTO_STATE ?? './sotto-state.json'),
    ...(env.SOTTO_RPC_URL ? { rpcUrl: env.SOTTO_RPC_URL } : {}),
  })
  sotto.on('error', (e) => console.error(`[${e.where}]`, e.error.message))
  sotto.on('order', (e) => console.log('order', e.type, e.id, e.hash ?? '', e.reason ?? '', e.error ?? ''))
  console.log('private address', sotto.address)
  return sotto
}

/** the view-only client of the payment examples; refuses to run next to a key that can spend */
export function watcherFromEnv(stateFile: string): PaymentWatcher {
  const env = process.env
  if (env.SOTTO_SEED || env.SOTTO_PRIVATE_KEY || env.SOTTO_KEYSTORE) throw new Error('this program needs view-only keys and must not hold a key that can spend: unset SOTTO_SEED, SOTTO_PRIVATE_KEY and SOTTO_KEYSTORE')
  const file = env.SOTTO_VIEW_KEYS_FILE ?? './sotto-view-keys.json'
  const keys = readFileSync(file, 'utf8')
  const warning = filePermissionWarning(file)
  if (warning) console.warn(warning)
  const watcher = watchPayments({ keys, store: fileStore(env.SOTTO_STATE ?? stateFile), ...(env.SOTTO_RPC_URL ? { rpcUrl: env.SOTTO_RPC_URL } : {}) })
  watcher.on('error', (e) => console.error(`[${e.where}]`, e.error.message))
  console.log('watching', watcher.address)
  return watcher
}

/** an environment variable that must be set; `min` characters for secrets. The error never contains the value */
export function need(name: string, min = 1): string {
  const v = process.env[name]?.trim() ?? ''
  if (v.length < min) throw new Error(`set ${name}${min > 1 ? ` (at least ${min} characters)` : ''}`)
  return v
}

/** run until Ctrl-C (or `done()` says so), then close the client */
export async function runUntil(sotto: Pick<Sotto, 'close'>, done: () => Promise<boolean> | boolean, everyMs = 5_000) {
  let stop = false
  process.once('SIGINT', () => (stop = true))
  while (!stop && !(await done())) await new Promise((r) => setTimeout(r, everyMs))
  await sotto.close()
}

export const isMain = (url: string) => process.argv[1] !== undefined && url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()!)
