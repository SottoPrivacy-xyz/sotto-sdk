/**
 * Pinned Hyperliquid asset ids (security review M-6: the extension reads Hyperliquid through our own proxy,
 * services/hl-proxy; a compromised proxy could answer `metaAndAssetCtxs` with a reordered universe so that "ETH" in the
 * UI signs an order for asset 0 = BTC). Asset ids on Hyperliquid are append-only (a delisted coin keeps its index),
 * so the ids of the markets the product lists can be shipped with the SDK and every loaded market list is checked
 * against them. Coins that are not pinned are pinned on first sight per session (`HlTrader`, `loadMarkets({ previous })`).
 *
 * Source: real mainnet `perpDexs` / `metaAndAssetCtxs` / `spotMetaAndAssetCtxs` answers of 2026-11-30
 * (packages/sdk/test/fixtures-hl-markets.json); HYPE perp = 159. Testnet ids differ and are NOT pinned (empty table):
 * on testnet only the first-sight pinning applies.
 */
import type { HlMarket, HlMarkets } from './hlTrading.js';
export interface PinnedMarket {
    /** Hyperliquid coin id ('BTC', 'xyz:TSLA', '@107') */
    coin: string;
    /** the display name the SDK derives for it ('BTC', 'TSLA', 'HYPE/USDC') */
    name: string;
    assetId: number;
}
export declare const HL_PINNED_MARKETS: {
    readonly mainnet: readonly PinnedMarket[];
    readonly testnet: readonly PinnedMarket[];
};
export declare const pinnedMarkets: (mainnet: boolean) => readonly PinnedMarket[];
export declare class HlMarketPinError extends Error {
    constructor(message: string);
}
/** the pin of a coin id on this network, if any */
export declare function pinOf(coin: string, mainnet: boolean): PinnedMarket | undefined;
/** throws HlMarketPinError if `m` contradicts the shipped pin of its coin */
export declare function assertPinnedMarket(m: Pick<HlMarket, 'coin' | 'name' | 'assetId'>, mainnet: boolean): void;
/**
 * Check a freshly loaded market list: every pinned coin that is present has its pinned asset id and display name, a
 * pinned display name resolves to the pinned market, and (with `previous`) no coin changed its asset id since the
 * previous load. A pinned coin missing from the list is not an error (it simply cannot be traded).
 */
export declare function verifyMarketPins(markets: HlMarkets, o: {
    mainnet: boolean;
    previous?: HlMarkets;
}): void;
