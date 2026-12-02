/**
 * Shared start-up of the examples: key from an encrypted keystore (SOTTO_KEYSTORE + SOTTO_KEYSTORE_PASSWORD) or from
 * SOTTO_SEED / SOTTO_PRIVATE_KEY, state in a local file, own RPC from SOTTO_RPC_URL. Prints only public data.
 * Use a DEDICATED bot seed funded with what it may lose.
 */
import { Sotto, fileStore, loadKeystore, secretFromEnv, scrubEnv, type Secret } from '@sotto/sdk/node'

export async function connectFromEnv(): Promise<Sotto> {
  const env = process.env
  const secret: Secret = env.SOTTO_KEYSTORE ? await loadKeystore(env.SOTTO_KEYSTORE) : secretFromEnv()
  scrubEnv()
  const sotto = await Sotto.connect({
    ...secret,
    store: fileStore(env.SOTTO_STATE ?? './sotto-state.json'),
    ...(env.SOTTO_RPC_URL ? { rpcUrl: env.SOTTO_RPC_URL } : {}),
  })
  sotto.on('error', (e) => console.error(`[${e.where}]`, e.error.message))
  sotto.on('order', (e) => console.log('order', e.type, e.id, e.hash ?? '', e.reason ?? '', e.error ?? ''))
  console.log('private address', sotto.address)
  return sotto
}

/** run until Ctrl-C (or `done()` says so), then close the client */
export async function runUntil(sotto: Sotto, done: () => Promise<boolean> | boolean, everyMs = 5_000) {
  let stop = false
  process.once('SIGINT', () => (stop = true))
  while (!stop && !(await done())) await new Promise((r) => setTimeout(r, everyMs))
  sotto.close()
}

export const isMain = (url: string) => process.argv[1] !== undefined && url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop()!)
