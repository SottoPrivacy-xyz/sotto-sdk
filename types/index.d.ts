/**
 * @sottoprivacy/sdk — private balances, sends, swaps, quick meme trades, withdrawals, perps on Hyperliquid from fresh
 * accounts and client-side orders on Elysium. Keys and proofs stay in your process.
 *
 *   import { Sotto } from '@sottoprivacy/sdk'
 *   const sotto = await Sotto.connect({ seed: process.env.SOTTO_SEED! })
 *   await sotto.buy('0x…meme', '0.1')
 */
import { Sotto } from './sotto.js';
import { connect } from './connect.js';
export { Sotto, connect };
export type { Backend, WalletLike, CoreLike, PerpsLike, HyperEvmLike, SottoOptions, RetryOptions, OrderInput, PreparedHandle, PrepareApi, QuickApi, TicketApi, PerpsApi, HyperEvmApi, LaunchApi, AuditorKeys } from './sotto.js';
export { checkRecipient } from './sotto.js';
export type { ConnectOptions, SignerLike } from './connect.js';
export { watchPayments, PaymentWatcher, type WatchOptions, type WatchEvents } from './watch.js';
export type { IncomingKeys } from './incomingKeys.js';
export { PaymentsApi, type Finality, type IncomingPayment, type PaymentsStartOptions } from './payments.js';
export { InvoicesApi, type Invoice, type InvoiceInput, type InvoiceStatus } from './invoices.js';
export { parsePaymentRequest, type PaymentRequest } from './paymentRequest.js';
export { PayoutsApi, PayoutRun, type PayoutInput, type PayoutItem, type PayoutItemState, type PayoutItemStatus, type PayoutStatus } from './payouts.js';
export { BuilderApi, type BuilderOptions, type BuilderFee, type BuilderBalance, type BuilderSettlement } from './builder.js';
export type { DurableKVStore } from './persist.js';
export { SottoError, toSottoError, RETRYABLE, type SottoErrorCode } from './errors.js';
export type { TokenRef, Amount, Services, Timing, ActionResult, Balance, WithdrawResult, Quote, SottoEvents } from './types.js';
export { MAINNET, PUBLIC_SERVICES, type NetworkPreset } from './network.js';
export { artifactFiles } from './artifacts.js';
export { secretFromEnv, scrubEnv, checkSecret, encryptKeystore, decryptKeystore, type Secret, type SottoKeystore } from './keys.js';
export { OrderEngine, OrderError, ORDER_DEFAULTS, ORDERS_RUN_NOTE, describeOrder, randomSplit, scheduleSlots, validateSpec, walletPriceFeed, walletExecutor, type Order, type OrderSpec, type OrderKind, type OrderStatus, type OrderEvent, type OrderEngineOptions, type PriceFeed, type OrderExecutor, type Fill, type LimitBuySpec, type ExitSpec, type DcaSpec, type TwapSpec, type SnipeSpec, type WithdrawWavesSpec, } from './internal/wallet-core/orders.js';
export { findNewLaunches, isLaunchTradable, LAUNCH_SOURCES, type Launch, type LaunchTradability } from './internal/sdk/index.js';
export { MemoryStore, webStorageStore, type KVStore } from './internal/sdk/index.js';
