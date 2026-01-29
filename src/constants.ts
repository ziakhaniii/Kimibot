import BN from "bn.js";

export type BigintIsh = BN | string | number;

export enum Rounding {
  ROUND_DOWN,
  ROUND_HALF_UP,
  ROUND_UP,
}

// Cetus Protocol Constants
export const TICK_INDEX_BITS = 32;
export const LIQUIDITY_BITS = 128;
export const Q128 = new BN(2).pow(new BN(128));
export const BPS = new BN(10000);
export const ZERO = new BN(0);

// Retry configuration
export const REBALANCE_RETRIES = Number(process.env.REBALANCE_RETRIES ?? 3);

// Cetus Mainnet Configuration
export const CETUS_CONFIG = {
  // Package ID for Cetus CLMM
  packageId:
    "0x1eabed72c53feb3805120a081dc15963c204dc8d091542592abaf7a35689b2fb",
  // Pools object ID
  poolsId:
    "0xf699e7f2276f5c9a75944b37a0c5b5d9ddfd2471bf6242483b03ab2887d198d0",
  // Global config object ID
  globalConfigId:
    "0xdaa46292632c3c4d8f31f23ea0f9b36a28ff3677e9684980e4438403a67a3d8f",
  // Global vault object ID
  globalVaultId:
    "0xce7bceef26d3ad1f6d9b6f13a953f053e6ed3ca77907516481ce99ae8e588f2b",
  // Admin cap object ID
  adminCapId:
    "0x89c1a321291d15ddae5a086c9abc533dff697fde3d89e0ca836c41af73e36a75",
  // Partner ID (for referral tracking)
  partnerId:
    "0x0000000000000000000000000000000000000000000000000000000000000000",
};

// Cetus Router Configuration
export const CETUS_ROUTER_CONFIG = {
  // Router package ID
  routerPackageId:
    "0x1eabed72c53feb3805120a081dc15963c204dc8d091542592abaf7a35689b2fb",
  // Default slippage tolerance (0.5%)
  defaultSlippage: 0.005,
  // Maximum price impact (5%)
  maxPriceImpact: 0.05,
};

// Object type for Cetus Position NFT
export const CETUS_POSITION_OBJECT_TYPE =
  "0x1eabed72c53feb3805120a081dc15963c204dc8d091542592abaf7a35689b2fb::position::Position";

// Object type for Cetus Pool
export const CETUS_POOL_OBJECT_TYPE =
  "0x1eabed72c53feb3805120a081dc15963c204dc8d091542592abaf7a35689b2fb::pool::Pool";

// Pyth Price Feed Configuration (Mainnet)
export const PYTH_PRICE_FEEDS: Record<string, string> = {
  // SUI/USD
  "0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI":
    "0x23d7315113f5b1d3ba7a83604c44b1d35e1a49abb74bc7a9510cbab8595c1ff1",
  // USDC/USD
  "0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf::coin::COIN":
    "0xeaa020c61cc479712813461ce153894a96a6c00b21ed0cfc2798d1f9a9e9c94a",
  // USDT/USD
  "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e43a454480f6a4bc5::coin::COIN":
    "0x2f95862b045670cd22bee3114c39763a4a08ebc6957cd891f2b8d82b638147d7",
  // WETH/USD
  "0xaf8cd5edc19c4512f4259f0bee101a40d41ebed738ade5874359610ef8eeced5::coin::COIN":
    "0x9d4294bbcd1174d6f2003ec365831e64cc31d9f6f15a2b85399db8d5000960f6",
  // WBTC/USD
  "0x027792d9fed7f9844eb4839566001bb6f6cb4804f66aa2e6f4ebe50ef8065a57::coin::COIN":
    "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72c659b5b7998245c27417",
  // CETUS/USD
  "0x06864a6f921804860930db6ddbe2e16acdf8504495ea7481637a1c8b9a8fe54b::cetus::CETUS":
    "0xe7730c0b3038b0c83df44e1c6a9c9e0a6a9e8d6f5c4b3a2918765432109876543",
};

// Pyth Hermes API Configuration
export const PYTH_CONFIG = {
  hermesApiUrl: "https://hermes.pyth.network",
  priceUpdateTTL: 60000, // 60 seconds
};

// Cache Configuration
export const CACHE_CONFIG = {
  // Price cache TTL in milliseconds
  PRICE_TTL: 30000, // 30 seconds
  // Pool cache TTL
  POOL_TTL: 60000, // 60 seconds
  // Position cache TTL
  POSITION_TTL: 30000, // 30 seconds
};

// Token decimals cache
export const TOKEN_DECIMALS: Record<string, number> = {
  "0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI": 9,
  "0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf::coin::COIN": 6, // USDC
  "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e43a454480f6a4bc5::coin::COIN": 6, // USDT
  "0xaf8cd5edc19c4512f4259f0bee101a40d41ebed738ade5874359610ef8eeced5::coin::COIN": 8, // WETH
  "0x027792d9fed7f9844eb4839566001bb6f6cb4804f66aa2e6f4ebe50ef8065a57::coin::COIN": 8, // WBTC
  "0x06864a6f921804860930db6ddbe2e16acdf8504495ea7481637a1c8b9a8fe54b::cetus::CETUS": 9,
};

// Common token symbols for display
export const TOKEN_SYMBOLS: Record<string, string> = {
  "0x0000000000000000000000000000000000000000000000000000000000000002::sui::SUI": "SUI",
  "0x5d4b302506645c37ff133b98c4b50a5ae14841659738d6d733d59d0d217a93bf::coin::COIN": "USDC",
  "0xc060006111016b8a020ad5b33834984a437aaa7d3c74c18e43a454480f6a4bc5::coin::COIN": "USDT",
  "0xaf8cd5edc19c4512f4259f0bee101a40d41ebed738ade5874359610ef8eeced5::coin::COIN": "WETH",
  "0x027792d9fed7f9844eb4839566001bb6f6cb4804f66aa2e6f4ebe50ef8065a57::coin::COIN": "WBTC",
  "0x06864a6f921804860930db6ddbe2e16acdf8504495ea7481637a1c8b9a8fe54b::cetus::CETUS": "CETUS",
};
