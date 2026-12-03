/**
 * @sotto/sdk — private balances, sends, swaps, quick meme trades, withdrawals, perps on Hyperliquid from fresh
 * accounts and client-side orders on Elysium. Keys and proofs stay in your process.
 *
 *   import { Sotto } from '@sotto/sdk'
 *   const sotto = await Sotto.connect({ seed: process.env.SOTTO_SEED! })
 *   await sotto.buy('0x…meme', '0.1')
 */
import { Sotto } from './sotto';
import { connect } from './connect';
export { Sotto, connect };
export type { Backend, WalletLike, CoreLike, PerpsLike, HyperEvmLike, SottoOptions, RetryOptions, OrderInput, PreparedHandle, PrepareApi, QuickApi, TicketApi, PerpsApi, HyperEvmApi, LaunchApi, AuditorKeys } from './sotto';
export { checkRecipient } from './sotto';
export type { ConnectOptions, SignerLike } from './connect';
export { SottoError, toSottoError, RETRYABLE, type SottoErrorCode } from './errors';
export type { TokenRef, Amount, Services, Timing, ActionResult, Balance, WithdrawResult, Quote, SottoEvents } from './types';
export { MAINNET, PUBLIC_SERVICES, type NetworkPreset } from './network';
export { artifactFiles } from './artifacts';
export { secretFromEnv, scrubEnv, checkSecret, encryptKeystore, decryptKeystore, type Secret, type SottoKeystore } from './keys';
export { OrderEngine, OrderError, ORDER_DEFAULTS, ORDERS_RUN_NOTE, describeOrder, randomSplit, scheduleSlots, validateSpec, walletPriceFeed, walletExecutor, type Order, type OrderSpec, type OrderKind, type OrderStatus, type OrderEvent, type OrderEngineOptions, type PriceFeed, type OrderExecutor, type Fill, type LimitBuySpec, type ExitSpec, type DcaSpec, type TwapSpec, type SnipeSpec, type WithdrawWavesSpec, } from './internal/wallet-core/orders';
export { findNewLaunches, isLaunchTradable, LAUNCH_SOURCES, type Launch, type LaunchTradability } from './internal/sdk/index';
export { MemoryStore, webStorageStore, type KVStore } from './internal/sdk/index';
