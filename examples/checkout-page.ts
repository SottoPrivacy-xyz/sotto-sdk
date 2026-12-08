/**
 * The buyer's page of checkout-server.ts: the exact amount, the payment link and, when the server has the file of
 * '@sottoprivacy/sdk/dapp', a "Pay with Sotto" button that asks the buyer's Sotto extension for exactly this payment.
 *
 * What the extension answers is NOT a proof of payment: the buyer controls the browser. The page only shows it. The
 * order is paid when the SERVER sees the payment, and the page asks the server for that.
 */
import { createHash } from 'node:crypto'
import type { Invoice } from '@sottoprivacy/sdk/node'

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
export const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ENTITIES[c])

const STATUS_TEXT: Record<Invoice['status'], string> = {
  open: 'Waiting for your payment',
  paid: 'Paid. Thank you!',
  late: 'Your payment arrived after the time was up. Please contact the shop.',
  overpaid: 'Paid more than once. Please contact the shop.',
  underpaid: 'A part of the amount is missing. Please contact the shop.',
  expired: 'This invoice has expired. Please do not pay it.',
  cancelled: 'This invoice was cancelled. Please do not pay it.',
}
/** an invoice stays `open` a little after its time, for payments on their way: no new one should start then */
const payable = (i: Invoice) => i.status === 'open' && Date.now() < i.expiresAt
/** what the page asks for every few seconds: nothing of the order itself */
export const statusOf = (i: Invoice) => ({ status: i.status, payable: payable(i), text: i.status === 'open' && !payable(i) ? 'The time is up. Please do not pay now. If you have just paid, wait a moment.' : STATUS_TEXT[i.status] })

// The style and the script are constant (nothing of an order is ever inside them), so the page's policy names them by hash.
const STYLE = 'body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:3rem auto;padding:0 1rem}strong{font-size:1.5rem}textarea{width:100%;height:7rem;box-sizing:border-box}'
const SCRIPT = `
const $ = (id) => document.getElementById(id)
for (const b of document.querySelectorAll('[data-copy]')) b.onclick = () => navigator.clipboard.writeText($(b.dataset.copy).textContent)

// "started": this browser asked the wallet to pay this invoice, and the payment may have been sent. It is kept over a
// reload and in other tabs, so that nobody is asked to pay twice.
const KEY = 'started:' + location.pathname
let memory = false
const started = (v) => {
  if (v !== undefined) memory = v
  try {
    if (v !== undefined) v ? localStorage.setItem(KEY, '1') : localStorage.removeItem(KEY)
    return memory || localStorage.getItem(KEY) !== null
  } catch { return memory }
}
let payable = !$('how').hidden
let open = true
let sentText = 'A payment was started in this browser and may have been sent. Please do not pay again: this page changes when the payment arrives. If it does not, contact the shop.'
const show = () => {
  $('how').hidden = !payable || started()
  $('sent').hidden = !open || !started()
  $('sent').textContent = sentText
}
const refresh = async () => {
  const r = await fetch(location.pathname + '/status').catch(() => null)
  if (!r || !r.ok) return
  const s = await r.json()
  $('status').textContent = s.text
  payable = s.payable
  open = s.status === 'open'
  if (!open) clearInterval(timer)
  show()
}
const timer = setInterval(refresh, 4000)
show()

const PROBLEMS = {
  NOT_INSTALLED: 'No Sotto extension was found in this browser. You can pay with the link below.',
  UPDATE_REQUIRED: 'Your Sotto extension is too old for this button. Update it, or pay with the link below.',
  REJECTED: 'You did not confirm. Nothing was sent.',
  PENDING: 'A Sotto window of this site is already open. Please look there.',
  RATE_LIMITED: 'Too many tries. Please wait a moment.',
}
const button = $('wallet')
if (button) button.onclick = async () => {
  button.disabled = true
  $('problem').textContent = ''
  const maybe = sentText
  try {
    const { connectSotto } = await import('../sotto-dapp.js')
    const sotto = await connectSotto()
    await refresh() // the invoice may have ended while the window was open
    if (!payable || started()) return
    started(true) // BEFORE the request: a tab that is closed now does not know how it ended
    sentText = 'Please confirm the payment in the Sotto window.'
    show()
    try {
      await sotto.requestPayment({ to: $('link').textContent, token: button.dataset.token, amount: $('amount').textContent, label: button.dataset.label })
      sentText = 'Your payment was sent. Waiting until the shop sees it. This can take some minutes.'
    } catch (e) {
      sentText = maybe
      if (e.sent !== false) return // OUTCOME_UNKNOWN: it may have been sent, so never offer to pay again
      started(false)
      throw e
    }
  } catch (e) {
    $('problem').textContent = PROBLEMS[e.code] || 'The wallet could not pay. Nothing was sent. You can pay with the link below.'
  } finally {
    button.disabled = false
    show()
  }
}
`
const hashOf = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`
/** only this style, this script and (for the button) the one file of the SDK; never inside another site's frame */
export const pagePolicy = (dappUrl?: string) =>
  `default-src 'none'; style-src ${hashOf(STYLE)}; script-src ${hashOf(SCRIPT)}${dappUrl ? ` ${dappUrl}` : ''}; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`

export function page(i: Invoice, o: { button: boolean }): string {
  const e = escapeHtml
  const symbol = i.symbol === 'WHYPE' ? 'HYPE' : i.symbol
  const label = i.label ?? 'Payment'
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Payment</title><style>${STYLE}</style></head><body>
<h1>${e(label)}</h1>
<p id="status" role="status">${e(statusOf(i).text)}</p>
<p id="sent" role="status" hidden></p>
<div id="how"${payable(i) ? '' : ' hidden'}>
<p>Send <strong><span id="amount">${e(i.amountDue)}</span> ${e(symbol)}</strong> <button type="button" data-copy="amount">Copy amount</button></p>
${o.button ? `<p><button type="button" id="wallet" data-token="${e(symbol)}" data-label="${e(label)}">Pay with Sotto</button></p>\n<p id="problem" role="alert"></p>\n` : ''}<p>Send exactly this amount, to the last digit. The digits after ${e(i.amount)} identify your order; another amount cannot be matched to it.</p>
<p>${o.button ? 'Without the button: open' : 'Open'} the private send in your Sotto wallet and paste this link as the recipient. If the wallet does not fill in the token and the amount, enter them yourself.</p>
<textarea id="link" readonly aria-label="Payment link">${e(i.link)}</textarea>
<p><button type="button" data-copy="link">Copy link</button></p>
<p>Pay once, before ${e(new Date(i.expiresAt).toUTCString())}. After that it can take some minutes until this page shows your payment.</p>
</div>
<script>${SCRIPT}</script></body></html>`
}
