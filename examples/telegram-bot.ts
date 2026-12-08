/**
 * A Telegram bot that makes invoices and reports payments. It holds VIEW-ONLY keys: whoever takes over the bot or its
 * server cannot spend.
 *
 *   you:  /invoice 25 USDC Logo design        the bot answers with the exact amount and the payment link: forward it
 *   bot:  Paid: 25.003512 USDC for Logo design
 *
 *   1. on your own machine:  npx tsx export-view-keys.ts ./sotto-view-keys.json
 *   2. on the server:        TELEGRAM_BOT_TOKEN=… TELEGRAM_ADMINS=123456789 npx tsx telegram-bot.ts
 *
 * TELEGRAM_ADMINS: the numeric Telegram user ids that may use the bot, separated by commas. Everybody else is ignored.
 * A payment is reported when its block is final, some minutes after it was made. Run ONE bot per address, with one state
 * file: two would give out the same amounts.
 * Telegram can read what the bot writes: amounts, labels and your payment link. Use a wallet of its own for it.
 */
import type { Invoice, PaymentWatcher } from '@sottoprivacy/sdk/node'
import { SottoError } from '@sottoprivacy/sdk/node'
import { isMain, need, watcherFromEnv } from './_cli.js'

export interface TelegramConfig {
  token: string
  /** Telegram user ids that may use the bot */
  admins: number[]
  fetch?: typeof fetch
}

interface Update {
  update_id: number
  message?: { text?: string; from?: { id: number }; chat: { id: number; type: string } }
}

const HELP = 'Send /invoice <amount> <USDC or HYPE> [what it is for]\nExample: /invoice 25 USDC Logo design'

const REPORT: Record<Exclude<Invoice['status'], 'open' | 'cancelled'>, string> = {
  paid: 'Paid',
  late: 'Paid too late, please decide',
  overpaid: 'Paid more than once, please check',
  underpaid: 'Paid in part',
  expired: 'Expired, not paid',
}

const symbolOf = (s: string) => (s === 'WHYPE' ? 'HYPE' : s)

class TelegramError extends Error {
  constructor(method: string, readonly status?: number) {
    super(`telegram ${method}: ${status ?? 'no answer'}`)
  }
}

export class TelegramBot {
  readonly #token: string
  readonly #admins: Set<number>
  readonly #fetch: typeof fetch
  #offset = 0

  constructor(private readonly shop: PaymentWatcher, c: TelegramConfig) {
    if (!/^\d+:[\w-]+$/.test(c.token)) throw new Error('this is not a Telegram bot token')
    this.#token = c.token
    this.#admins = new Set(c.admins)
    this.#fetch = c.fetch ?? fetch
    // a handler that throws gets the same event again a few seconds later, also after a restart
    shop.on('invoice', async ({ invoice: i }) => {
      const chat = (i.metadata as { chat?: number } | undefined)?.chat
      if (chat === undefined || i.status === 'open' || i.status === 'cancelled') return
      const amount = i.status === 'expired' ? i.amountDue : i.received
      await this.report(chat, `${REPORT[i.status]}: ${amount} ${symbolOf(i.symbol)}${i.label ? ` for ${i.label}` : ''}`)
    })
    // a payment that belongs to no invoice (somebody typed a rounded amount)
    shop.on('payment', async (p) => {
      if ((await shop.invoices.list()).some((i) => i.payments.includes(p.id))) return
      // the symbol of a token other than USDC and HYPE is not checked: its address says which token it is
      const token = p.symbol === 'USDC' || p.symbol === 'WHYPE' ? `${p.formatted} ${symbolOf(p.symbol)}` : `${p.amount} base units of token ${p.token}`
      for (const chat of this.#admins) await this.report(chat, `Received ${token}. It matches no invoice so far.`)
    })
  }

  /** one round of long polling; returns how many messages were handled */
  async poll(waitS = 50): Promise<number> {
    const updates = (await this.api('getUpdates', { offset: this.#offset, timeout: waitS, allowed_updates: ['message'] }, (waitS + 15) * 1000)) as Update[]
    for (const u of updates) {
      this.#offset = u.update_id + 1
      await this.handle(u).catch((e) => console.error('[telegram]', (e as Error).message))
    }
    return updates.length
  }

  async handle(u: Update): Promise<void> {
    const m = u.message
    // private chats with the admins only: in a group everybody could read the answers
    if (!m?.text || m.chat.type !== 'private' || !m.from || !this.#admins.has(m.from.id)) return
    const c = /^\/invoice\s+(\d+(?:\.\d+)?)\s+(USDC|HYPE)(?:\s+(.+))?$/i.exec(m.text.trim())
    if (!c) return this.say(m.chat.id, [HELP])
    let i: Invoice
    try {
      i = await this.shop.invoices.create({ token: c[2].toUpperCase(), amount: c[1], ...(c[3] ? { label: c[3] } : {}), expiresInMs: 24 * 3_600_000, metadata: { chat: m.chat.id } })
    } catch (e) {
      return this.say(m.chat.id, [e instanceof SottoError ? `No invoice: ${e.message}` : 'No invoice: something went wrong'])
    }
    await this.say(m.chat.id, [
      `Invoice${i.label ? ` for ${i.label}` : ''}\n\nSend exactly `, { code: i.amountDue }, ` ${symbolOf(i.symbol)} privately from a Sotto wallet, to the last digit. Another amount cannot be matched.\n\nRecipient (payment link):\n`,
      { code: i.link }, `\n\nValid until ${new Date(i.expiresAt).toUTCString()}`,
    ])
  }

  /** a report that must arrive: throws when Telegram should be asked again, gives up when it refuses for good */
  private async report(chat: number, text: string) {
    try {
      await this.say(chat, [text])
    } catch (e) {
      const s = (e as TelegramError).status
      if (s === undefined || s === 401 || s === 429 || s >= 500) throw e
      console.error('[telegram] a report was refused:', (e as Error).message)
    }
  }

  /** plain text with parts to copy. No HTML or Markdown mode, so a label cannot add links or formatting */
  private async say(chat: number, parts: (string | { code: string })[]) {
    let text = ''
    const entities: { type: 'code'; offset: number; length: number }[] = []
    for (const p of parts) {
      if (typeof p !== 'string') entities.push({ type: 'code', offset: text.length, length: p.code.length })
      text += typeof p === 'string' ? p : p.code
    }
    await this.api('sendMessage', { chat_id: chat, text, entities, link_preview_options: { is_disabled: true } })
  }

  private async api(method: string, params: object, timeoutMs = 15_000): Promise<unknown> {
    let r: Response
    try {
      r = await this.#fetch(`https://api.telegram.org/bot${this.#token}/${method}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(timeoutMs),
      })
    } catch {
      // the original error may name the URL, and the token is a part of it
      throw new TelegramError(method)
    }
    const x = (await r.json().catch(() => null)) as { ok?: boolean; result?: unknown } | null
    if (!r.ok || !x?.ok) throw new TelegramError(method, r.status)
    return x.result
  }
}

if (isMain(import.meta.url)) {
  const token = need('TELEGRAM_BOT_TOKEN')
  delete process.env.TELEGRAM_BOT_TOKEN
  const admins = need('TELEGRAM_ADMINS').split(',').map(Number)
  if (!admins.every((x) => Number.isSafeInteger(x) && x > 0)) throw new Error('TELEGRAM_ADMINS: numeric user ids, separated by commas')
  const shop = watcherFromEnv('./telegram-state.json')
  const bot = new TelegramBot(shop, { token, admins })
  // 'now': a new state file does not report the payments of the past. 'finalized': what was reported is never taken back
  await shop.invoices.start({ from: 'now', finality: 'finalized' })
  let stop = false
  process.once('SIGINT', () => {
    stop = true
    void shop.close()
    console.log('stopping (the open request to Telegram may take up to a minute)')
  })
  while (!stop) {
    await bot.poll().catch(async (e) => {
      console.error('[telegram]', (e as Error).message)
      await new Promise((r) => setTimeout(r, 5_000))
    })
  }
}
