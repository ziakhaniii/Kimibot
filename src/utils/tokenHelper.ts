import { Transaction, TransactionResult } from "@mysten/sui/transactions";
import BN from "bn.js";
import BigNumber from "bignumber.js";
import { normalizeStructTag, SUI_TYPE_ARG } from "@mysten/sui/utils";
import { TOKEN_DECIMALS, TOKEN_SYMBOLS } from "../constants";
import { TokenInfo } from "../types";
import { jsonRpcProvider } from "./jsonRpcProvider";
import { getCachedValue, setCachedValue } from "./cache";
import { getLogger } from "./Logger";

const logger = getLogger(module);

// Token metadata cache
const tokenMetadataCache = new Map<string, TokenInfo>();

/**
 * Get token information including decimals
 */
export async function getToken(coinType: string): Promise<TokenInfo> {
  const normalizedType = normalizeStructTag(coinType);

  // Check cache first
  const cached = tokenMetadataCache.get(normalizedType);
  if (cached) {
    return cached;
  }

  // Check hardcoded decimals
  if (TOKEN_DECIMALS[normalizedType]) {
    const token: TokenInfo = {
      coinType: normalizedType,
      decimals: TOKEN_DECIMALS[normalizedType],
      symbol: TOKEN_SYMBOLS[normalizedType],
    };
    tokenMetadataCache.set(normalizedType, token);
    return token;
  }

  // Fetch from chain
  try {
    const coinMetadata = await jsonRpcProvider.getCoinMetadata({
      coinType: normalizedType,
    });

    const token: TokenInfo = {
      coinType: normalizedType,
      decimals: coinMetadata?.decimals || 0,
      symbol: coinMetadata?.symbol,
      name: coinMetadata?.name,
    };

    tokenMetadataCache.set(normalizedType, token);
    return token;
  } catch (error) {
    logger.warn(`Failed to fetch token metadata for ${normalizedType}`, error);
    // Return default
    return {
      coinType: normalizedType,
      decimals: 9, // Default to 9 for most Sui tokens
    };
  }
}

/**
 * Convert amount to decimal amount (human readable)
 */
export function convertAmountToDecimalAmount(
  amount: BN | string | number,
  decimals: number
): string {
  const amountBN = new BigNumber(amount.toString());
  const divisor = new BigNumber(10).pow(decimals);
  return amountBN.div(divisor).toString();
}

/**
 * Convert decimal amount to raw amount
 */
export function convertDecimalAmountToAmount(
  decimalAmount: string | number,
  decimals: number
): BN {
  const amountBN = new BigNumber(decimalAmount.toString());
  const multiplier = new BigNumber(10).pow(decimals);
  return new BN(amountBN.times(multiplier).toFixed(0));
}

/**
 * Refund tokens to owner if they weren't fully used
 */
export function refundTokensIfNecessary(
  tokens: { objectCoin: TransactionResult; coinType: string }[],
  owner: string
) {
  return (tx: Transaction) => {
    for (const token of tokens) {
      tx.transferObjects([token.objectCoin], owner);
    }
  };
}

/**
 * Check if a coin type is SUI
 */
export function isSuiCoin(coinType: string): boolean {
  return normalizeStructTag(coinType) === normalizeStructTag(SUI_TYPE_ARG);
}

/**
 * Get token symbol for display
 */
export function getTokenSymbol(coinType: string): string {
  const normalizedType = normalizeStructTag(coinType);
  return TOKEN_SYMBOLS[normalizedType] || normalizedType.slice(-8);
}

/**
 * Format amount for display
 */
export function formatAmount(
  amount: BN | string | number,
  coinType: string
): string {
  const token = tokenMetadataCache.get(normalizeStructTag(coinType));
  const decimals = token?.decimals || 9;
  const decimalAmount = convertAmountToDecimalAmount(amount, decimals);
  const symbol = getTokenSymbol(coinType);
  return `${decimalAmount} ${symbol}`;
}
