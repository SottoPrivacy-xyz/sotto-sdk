/**
 * Export the view-only keys of a wallet, for a server that must SEE payments and cannot spend (checkout-server.ts,
 * telegram-bot.ts). Run it on YOUR OWN machine, where the seed is. Copy only the new file to the server.
 *
 *   SOTTO_KEYSTORE=shop.json SOTTO_KEYSTORE_PASSWORD=… npx tsx export-view-keys.ts ./sotto-view-keys.json
 *
 * Keep the file secret: whoever has it sees every payment others send to this address (amount, token, time), past and
 * future, and you cannot take that back. Use a NEW wallet for the server: of a wallet that is older than 2026-12-03 these
 * keys also read its own notes from before that day (change, deposits, swap results). Never copy the wallet's own state
 * file to the same server: these keys open it.
 */
import { closeSync, openSync, writeFileSync } from 'node:fs'
import { Sotto, restrictToOwner } from '@sottoprivacy/sdk/node'
import { isMain, secretForExample } from './_cli.js'

/** write the keys to a new file only the owner can read; returns the address they watch */
export function writeViewKeys(sotto: Sotto, path: string): string {
  const keys = sotto.exportIncomingKeys()
  // 'wx': never over an existing file. Access is restricted while the file is still empty
  const fd = openSync(path, 'wx', 0o600)
  try {
    if (!restrictToOwner(path)) console.warn(`could not restrict ${path} to your user: keep it in a folder only you can read`)
    writeFileSync(fd, JSON.stringify(keys))
  } finally {
    closeSync(fd)
  }
  return keys.address
}

if (isMain(import.meta.url)) {
  const path = process.argv[2] ?? './sotto-view-keys.json'
  // no store and no request: the keys are derived on this machine
  const sotto = await Sotto.connect(await secretForExample())
  console.log('view-only keys of', writeViewKeys(sotto, path))
  console.log('written to', path)
  await sotto.close()
}
