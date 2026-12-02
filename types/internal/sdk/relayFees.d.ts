/**
 * Gas table and fee buckets shared by the relayer (pricing, gas limits) and the wallet (independent fee cap).
 * One source of truth: if a contract change makes a transaction more expensive, raise the number here and both
 * sides follow.
 */
/**
 * gas units of the multi-asset vault by fee kind (optimized UltraHonk verifier, one 4-leaf update of the depth-32 tree;
 * a swap also inserts its shielded output), ~10% over the forge tx gas (21k + calldata + execution,
 * test/SottoVault.t.sol test_gasBreakdown). Depth 23 -> 32 (security review MEDIUM-3) added ~34k gas per level per
 * tree update: transfer 2.97M -> 3.28M, withdraw 3.05M -> 3.36M, swap 3.94M -> 4.50M.
 */
export declare const VAULT_GAS: Record<string, bigint>;
/** gas units of the legacy per-token pools (2-input Groth16 proofs); measured on Elysium: transfer ~1.18M, withdraw ~1.25M */
export declare const LEGACY_POOL_GAS: Record<string, bigint>;
/** a withdrawal with a gas drop also pays a plain 21k transfer carrying the drop */
export declare const GAS_DROP_TRANSFER_GAS = 21000n;
/**
 * Gas-drop size in gas units (the drop is GAS_DROP_UNITS x gas price, rounded up the fee ladder): enough for the fresh
 * address to make ONE later deposit ("make private") on its own. A deposit takes ~1.22M gas (approve + vault deposit);
 * 1.3M x 1.5 margin = 1.95M, x2 because a wallet must hold gas limit x max fee per gas (= 2 x base fee) before it can
 * send. At 0.5 gwei: 3.9M x 0.5 gwei = 0.00195 -> 0.002 HYPE. (Was 1M = 0.0007 HYPE, too little for a deposit;
 * final mainnet run 2026-12-02.) The relayer's default (GAS_DROP_UNITS env) and the wallet's fee cap
 * (FEE_CAP_DEFAULTS.gasDropUnits) both use this number, so they stay consistent.
 */
export declare const GAS_DROP_UNITS = 3900000n;
/** fees are rounded UP to the next value of this ladder (times a power of ten): 1, 1.5, 2, 3, 5, 7 */
export declare const FEE_LADDER: bigint[];
/** round `x` up to the fee ladder (so everybody pays the same fee for the same kind while gas stays in a bucket) */
export declare function bucketUp(x: bigint): bigint;
