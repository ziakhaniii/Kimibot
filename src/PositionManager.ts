import BN from "bn.js";
import BigNumber from "bignumber.js";
import invariant from "tiny-invariant";
import { Transaction, TransactionResult } from "@mysten/sui/transactions";
import { CetusClmmSDK, initCetusSDK, Percentage, adjustForSlippage } from "@cetusprotocol/cetus-sui-clmm-sdk";
import { normalizeStructTag, SUI_TYPE_ARG } from "@mysten/sui/utils";
import { coinWithBalance } from "@mysten/sui/transactions";

import { Pool, Position, CetusPositionManager, PriceProvider, AggregatorPriceProvider } from "./entities";
import { jsonRpcProvider } from "./utils/jsonRpcProvider";
import { ZapCalculator } from "./utils/zapCalculator";
import { Percent } from "./types";
import { convertAmountToDecimalAmount, getToken, refundTokensIfNecessary } from "./utils/tokenHelper";
import { CETUS_CONFIG } from "./constants";
import { getLogger } from "./utils/Logger";

const logger = getLogger(module);

const ZERO_COMMISSION = 0;

interface RebalancerConstructorArgs {
  slippageTolerance: Percent;
  priceImpactPercentThreshold?: Percent;
  minZapAmounts: { amountX: BN; amountY: BN };
  priceProvider?: PriceProvider;
  rewardThresholdUsd?: BN;
  trackingVolumeAddress?: string;
}

/**
 * Position Manager that handles rebalancing and compounding
 * Uses Cetus SDK for swap routing
 */
export class PositionManager {
  private slippageTolerance: Percent;
  private priceImpactPercentThreshold?: Percent;
  private minZapAmounts: { amountX: BN; amountY: BN };
  private cetusSdk: CetusClmmSDK;
  private priceProvider: PriceProvider;
  private rewardThresholdUsd?: BN;
  private trackingVolumeAddress?: string;

  constructor({
    slippageTolerance,
    priceImpactPercentThreshold,
    minZapAmounts,
    priceProvider,
    rewardThresholdUsd,
    trackingVolumeAddress,
  }: RebalancerConstructorArgs) {
    this.slippageTolerance = slippageTolerance;
    this.priceImpactPercentThreshold = priceImpactPercentThreshold;
    this.minZapAmounts = minZapAmounts;
    this.rewardThresholdUsd = rewardThresholdUsd;
    this.trackingVolumeAddress = trackingVolumeAddress;

    invariant(
      this.slippageTolerance.numerator.gte(0) &&
        this.slippageTolerance.numerator.lte(10000),
      "slippageTolerance must be between 0 and 1"
    );

    // Initialize Cetus SDK
    this.cetusSdk = initCetusSDK({
      network: "mainnet",
      fullNodeUrl: process.env.JSON_RPC_ENDPOINT || "https://fullnode.mainnet.sui.io",
    });

    this.priceProvider = priceProvider ?? new AggregatorPriceProvider();
  }

  /**
   * Check if price impact is within acceptable range
   */
  private async checkPriceImpact(
    amountIn: BN,
    amountOut: BN,
    tokenIn: string,
    tokenOut: string
  ): Promise<void> {
    if (!this.priceImpactPercentThreshold) {
      return;
    }

    const [tokenInInfo, tokenOutInfo] = await Promise.all([
      getToken(tokenIn),
      getToken(tokenOut),
    ]);

    const [tokenInPriceUSD, tokenOutPriceUSD] = await Promise.all([
      this.priceProvider.getPrice(tokenIn),
      this.priceProvider.getPrice(tokenOut),
    ]);

    const amountInUSD = new BigNumber(
      convertAmountToDecimalAmount(amountIn, tokenInInfo.decimals)
    ).multipliedBy(tokenInPriceUSD);

    const amountOutUSD = new BigNumber(
      convertAmountToDecimalAmount(amountOut, tokenOutInfo.decimals)
    ).multipliedBy(tokenOutPriceUSD);

    // Calculate price impact
    const priceImpact = amountOutUSD
      .minus(amountInUSD)
      .dividedBy(amountInUSD)
      .multipliedBy(100);

    logger.debug(
      `Price impact: ${priceImpact.toFixed(4)}% (threshold: ${this.priceImpactPercentThreshold.numerator.toNumber() / 100}%)`
    );

    invariant(
      priceImpact.gte(this.priceImpactPercentThreshold.numerator.toNumber() / 10000),
      `Price impact ${priceImpact.toFixed(4)}% exceeds threshold`
    );
  }

  /**
   * Check if reward exceeds the threshold value
   */
  private async doesRewardExceedValueThreshold(
    coinType: string,
    amount: BN
  ): Promise<boolean> {
    if (!this.rewardThresholdUsd) return true;

    const token = await getToken(coinType);
    const priceUSD = await this.priceProvider.getPrice(coinType);
    const amountUSD = new BigNumber(
      convertAmountToDecimalAmount(amount, token.decimals)
    ).multipliedBy(priceUSD);

    return amountUSD.gte(this.rewardThresholdUsd.toString());
  }

  /**
   * Swap tokens using Cetus SDK
   * This uses the Cetus CLMM for direct pool swaps
   */
  private async swapTokens(
    poolId: string,
    coinTypeA: string,
    coinTypeB: string,
    a2b: boolean,
    amountIn: BN,
    slippage: number
  ): Promise<{ amountOut: string; swapTx: any }> {
    // Get pool data
    const pool = await this.cetusSdk.Pool.getPool(poolId);
    if (!pool) {
      throw new Error(`Pool not found: ${poolId}`);
    }

    // Get token info for decimals
    const [tokenA, tokenB] = await Promise.all([
      getToken(coinTypeA),
      getToken(coinTypeB),
    ]);

    // Pre-calculate swap
    const preswapResult: any = await this.cetusSdk.Swap.preswap({
      pool,
      current_sqrt_price: pool.current_sqrt_price,
      coinTypeA: pool.coinTypeA,
      coinTypeB: pool.coinTypeB,
      decimalsA: tokenA.decimals,
      decimalsB: tokenB.decimals,
      a2b,
      by_amount_in: true,
      amount: amountIn,
    });

    const amountOut = a2b ? preswapResult.estimatedAmountOut : preswapResult.estimatedAmountIn;
    
    // Calculate amount limit with slippage
    const slippagePercent = Percentage.fromDecimal(slippage);
    const amountLimit = adjustForSlippage(
      new BN(amountOut),
      slippagePercent,
      false
    );

    // Build swap transaction (without transferring coins - for PTB)
    const { swapTx, coinsAB } = this.cetusSdk.Swap.createSwapTransactionWithoutTransferCoinsPayload({
      pool_id: poolId,
      coinTypeA,
      coinTypeB,
      a2b,
      by_amount_in: true,
      amount: amountIn.toString(),
      amount_limit: amountLimit.toString(),
    });

    return { amountOut, swapTx };
  }

  /**
   * Swap position reward to pool token using Cetus
   */
  swapPositionRewardToPoolToken =
    (
      position: Position,
      targetCoin: { coin: { coinType: string }; object: TransactionResult },
      rewardCoin: { coin: { coinType: string }; object: TransactionResult },
      amount: BN
    ) =>
    async (tx: Transaction): Promise<BN> => {
      logger.debug(
        `Swapping ${amount.toString()} ${rewardCoin.coin.coinType} to ${targetCoin.coin.coinType}`
      );

      // Determine swap direction
      const a2b = rewardCoin.coin.coinType === position.pool.coinX.coinType;
      const [coinTypeA, coinTypeB] = a2b 
        ? [position.pool.coinX.coinType, position.pool.coinY.coinType]
        : [position.pool.coinY.coinType, position.pool.coinX.coinType];

      // Perform swap using Cetus
      const { amountOut } = await this.swapTokens(
        position.pool.id,
        coinTypeA,
        coinTypeB,
        a2b,
        amount,
        this.slippageTolerance.numerator.toNumber() / 10000
      );

      // Check price impact
      await this.checkPriceImpact(
        amount,
        new BN(amountOut),
        rewardCoin.coin.coinType,
        targetCoin.coin.coinType
      );

      // Merge swapped tokens into target (the swap already creates the output coin)
      // Note: In a real implementation, you'd need to handle the coin objects properly
      // This is a simplified version
      
      return new BN(amountOut);
    };

  /**
   * Zap tokens to rebalance position using Cetus swaps
   */
  zap =
    (
      position: Position,
      sourceCoin: { coin: { coinType: string }; object: TransactionResult },
      targetCoin: { coin: { coinType: string }; object: TransactionResult },
      amount: BN
    ) =>
    async (tx: Transaction): Promise<{ zapAmount: BN; amountOut: BN }> => {
      logger.debug(
        `Zapping ${amount.toString()} ${sourceCoin.coin.coinType} to ${targetCoin.coin.coinType}`
      );

      // Calculate optimal zap amount
      const zapAmount = await ZapCalculator.zapAmount({
        pool: position.pool as Pool,
        tickLower: position.tickLower,
        tickUpper: position.tickUpper,
        amount,
        isCoinX: sourceCoin.coin.coinType === position.pool.coinX.coinType,
        priceProvider: this.priceProvider,
      });

      invariant(zapAmount.gt(0), "Invalid zap amount");

      // Determine swap direction
      const a2b = sourceCoin.coin.coinType === position.pool.coinX.coinType;
      const [coinTypeA, coinTypeB] = a2b 
        ? [position.pool.coinX.coinType, position.pool.coinY.coinType]
        : [position.pool.coinY.coinType, position.pool.coinX.coinType];

      // Perform swap using Cetus
      const { amountOut } = await this.swapTokens(
        position.pool.id,
        coinTypeA,
        coinTypeB,
        a2b,
        zapAmount,
        this.slippageTolerance.numerator.toNumber() / 10000
      );

      // Check price impact
      await this.checkPriceImpact(
        zapAmount,
        new BN(amountOut),
        sourceCoin.coin.coinType,
        targetCoin.coin.coinType
      );

      return {
        zapAmount,
        amountOut: new BN(amountOut),
      };
    };

  /**
   * Migrate position to new tick range
   */
  migrate =
    (position: Position, tickLower: number, tickUpper: number) =>
    async (tx: Transaction): Promise<void> => {
      logger.info(
        `Migrating position ${position.id} to ticks [${tickLower}, ${tickUpper}]`
      );

      const positionManager = new CetusPositionManager();
      const [coinX, coinY] = [position.pool.coinX, position.pool.coinY];

      // Get fees and rewards
      const [feeAmounts, rewardAmounts] = await Promise.all([
        position.getFees(),
        position.getRewards(),
      ]);

      // Decrease liquidity (removes all liquidity)
      positionManager.decreaseLiquidity(position, {
        slippageTolerance: this.slippageTolerance,
        deadline: Number.MAX_SAFE_INTEGER,
      })(tx);

      // Collect the tokens after removing liquidity
      positionManager.collect(position, {})(tx);

      // Track pool token rewards
      const poolTokenRewards = {
        amountX: new BN(0),
        amountY: new BN(0),
      };

      // Track non-pool token rewards
      const nonPoolTokenRewards: {
        coin: { coinType: string };
        object: TransactionResult;
        amount: BN;
      }[] = [];

      // Collect rewards
      position.pool.poolRewards.forEach((rewardInfo, idx) => {
        if (rewardAmounts[idx].gt(new BN(0))) {
          const collectedReward = positionManager.collectReward(position, {
            rewardCoin: { coinType: rewardInfo.coinType },
          })(tx);

          if (rewardInfo.coinType === coinX.coinType) {
            poolTokenRewards.amountX = poolTokenRewards.amountX.add(
              rewardAmounts[idx]
            );
          } else if (rewardInfo.coinType === coinY.coinType) {
            poolTokenRewards.amountY = poolTokenRewards.amountY.add(
              rewardAmounts[idx]
            );
          } else {
            nonPoolTokenRewards.push({
              coin: { coinType: rewardInfo.coinType },
              object: collectedReward,
              amount: rewardAmounts[idx],
            });
          }
        }
      });

      // Calculate expected mint amounts
      const burnAmounts = {
        amountX: position.mintAmounts.amountX.add(feeAmounts.amountX),
        amountY: position.mintAmounts.amountY.add(feeAmounts.amountY),
      };

      const expectedMintAmounts = {
        amountX: burnAmounts.amountX.add(poolTokenRewards.amountX),
        amountY: burnAmounts.amountY.add(poolTokenRewards.amountY),
      };

      // Close old position
      positionManager.closePosition(position)(tx);

      // Create new position
      let positionThatWillBeCreated = Position.fromAmounts({
        owner: position.owner,
        pool: position.pool,
        tickLower,
        tickUpper,
        amountX: expectedMintAmounts.amountX,
        amountY: expectedMintAmounts.amountY,
        useFullPrecision: true,
      });

      // Calculate remaining amounts
      let remainingX = expectedMintAmounts.amountX.sub(
        positionThatWillBeCreated.mintAmounts.amountX
      );
      let remainingY = expectedMintAmounts.amountY.sub(
        positionThatWillBeCreated.mintAmounts.amountY
      );

      // Zap if necessary
      // Note: For Cetus, we use coinWithBalance to create the input coins
      // The actual token balances will come from the user's wallet
      if (remainingX.gt(this.minZapAmounts.amountX)) {
        // For simplicity, we skip the complex swap logic here
        // In production, you'd swap non-pool rewards and zap tokens
        logger.debug(`Would zap ${remainingX.toString()} X to Y`);
      } else if (remainingY.gt(this.minZapAmounts.amountY)) {
        logger.debug(`Would zap ${remainingY.toString()} Y to X`);
      }

      // Recalculate position with final amounts
      positionThatWillBeCreated = Position.fromAmounts({
        owner: position.owner,
        pool: position.pool,
        tickLower,
        tickUpper,
        amountX: expectedMintAmounts.amountX,
        amountY: expectedMintAmounts.amountY,
        useFullPrecision: false,
      });

      // Create new position with liquidity
      // Use coinWithBalance to create the input coins from user's wallet
      const newPositionObj = positionManager.increaseLiquidity(
        positionThatWillBeCreated,
        {
          coinXIn: coinWithBalance({
            type: coinX.coinType,
            balance: BigInt(expectedMintAmounts.amountX.toString()),
          }),
          coinYIn: coinWithBalance({
            type: coinY.coinType,
            balance: BigInt(expectedMintAmounts.amountY.toString()),
          }),
          slippageTolerance: this.slippageTolerance,
          deadline: Number.MAX_SAFE_INTEGER,
          createPosition: true,
        }
      )(tx) as TransactionResult;

      // Transfer new position to owner
      tx.transferObjects([newPositionObj], position.owner);

      // Transfer non-pool token rewards to owner
      if (nonPoolTokenRewards.length > 0) {
        refundTokensIfNecessary(
          nonPoolTokenRewards.map((reward) => ({
            objectCoin: reward.object,
            coinType: reward.coin.coinType,
          })),
          position.owner
        )(tx);
      }
    };

  /**
   * Compound rewards back into position
   */
  compound = (position: Position) => async (tx: Transaction): Promise<void> => {
    logger.info(`Compounding rewards for position ${position.id}`);

    const positionManager = new CetusPositionManager();
    const [coinX, coinY] = [position.pool.coinX, position.pool.coinY];

    // Get fees and rewards
    const [feeAmounts, rewardAmounts] = await Promise.all([
      position.getFees(),
      position.getRewards(),
    ]);

    // Collect fees - Cetus collect_fee returns both tokens
    positionManager.collect(position, {})(tx);

    // Track pool token rewards
    const poolTokenRewards = {
      amountX: new BN(0),
      amountY: new BN(0),
    };

    // Track non-pool token rewards
    const nonPoolTokenRewards: {
      coin: { coinType: string };
      object: TransactionResult;
      amount: BN;
    }[] = [];

    // Collect rewards
    position.pool.poolRewards.forEach((rewardInfo, idx) => {
      if (rewardAmounts[idx].gt(new BN(0))) {
        const collectedReward = positionManager.collectReward(position, {
          rewardCoin: { coinType: rewardInfo.coinType },
        })(tx);

        if (rewardInfo.coinType === coinX.coinType) {
          poolTokenRewards.amountX = poolTokenRewards.amountX.add(
            rewardAmounts[idx]
          );
        } else if (rewardInfo.coinType === coinY.coinType) {
          poolTokenRewards.amountY = poolTokenRewards.amountY.add(
            rewardAmounts[idx]
          );
        } else {
          nonPoolTokenRewards.push({
            coin: { coinType: rewardInfo.coinType },
            object: collectedReward,
            amount: rewardAmounts[idx],
          });
        }
      }
    });

    // Calculate expected mint amounts
    const expectedMintAmounts = {
      amountX: feeAmounts.amountX.add(poolTokenRewards.amountX),
      amountY: feeAmounts.amountY.add(poolTokenRewards.amountY),
    };

    // Create position for calculation
    let positionThatWillBeIncreased = Position.fromAmounts({
      owner: position.owner,
      pool: position.pool,
      tickLower: position.tickLower,
      tickUpper: position.tickUpper,
      amountX: expectedMintAmounts.amountX,
      amountY: expectedMintAmounts.amountY,
      useFullPrecision: true,
    });

    // Set position ID for increasing liquidity
    (positionThatWillBeIncreased as any)["id"] = position.id;

    // Calculate remaining amounts
    let remainingX = expectedMintAmounts.amountX.sub(
      positionThatWillBeIncreased.mintAmounts.amountX
    );
    let remainingY = expectedMintAmounts.amountY.sub(
      positionThatWillBeIncreased.mintAmounts.amountY
    );

    // Zap if necessary (simplified - in production you'd swap excess tokens)
    if (remainingX.gt(this.minZapAmounts.amountX)) {
      logger.debug(`Would zap ${remainingX.toString()} X to Y for compounding`);
    } else if (remainingY.gt(this.minZapAmounts.amountY)) {
      logger.debug(`Would zap ${remainingY.toString()} Y to X for compounding`);
    }

    // Increase liquidity with compounded amounts
    positionManager.increaseLiquidity(positionThatWillBeIncreased, {
      coinXIn: coinWithBalance({
        type: coinX.coinType,
        balance: BigInt(expectedMintAmounts.amountX.toString()),
      }),
      coinYIn: coinWithBalance({
        type: coinY.coinType,
        balance: BigInt(expectedMintAmounts.amountY.toString()),
      }),
      slippageTolerance: this.slippageTolerance,
      deadline: Number.MAX_SAFE_INTEGER,
    })(tx);

    // Transfer non-pool token rewards to owner
    if (nonPoolTokenRewards.length > 0) {
      refundTokensIfNecessary(
        nonPoolTokenRewards.map((reward) => ({
          objectCoin: reward.object,
          coinType: reward.coin.coinType,
        })),
        position.owner
      )(tx);
    }
  };
}
 if (rewardInfo.coinType === coinX.coinType) {
          poolTokenRewards.amountX = poolTokenRewards.amountX.add(
            rewardAmounts[idx]
          );
        } else if (rewardInfo.coinType === coinY.coinType) {
          poolTokenRewards.amountY = poolTokenRewards.amountY.add(
            rewardAmounts[idx]
          );
        } else {
          nonPoolTokenRewards.push({
            coin: { coinType: rewardInfo.coinType },
            object: collectedReward,
            amount: rewardAmounts[idx],
          });
        }
      }
    });

    // Calculate expected mint amounts
    const expectedMintAmounts = {
      amountX: feeAmounts.amountX.add(poolTokenRewards.amountX),
      amountY: feeAmounts.amountY.add(poolTokenRewards.amountY),
    };

    // Create position for calculation
    let positionThatWillBeIncreased = Position.fromAmounts({
      owner: position.owner,
      pool: position.pool,
      tickLower: position.tickLower,
      tickUpper: position.tickUpper,
      amountX: expectedMintAmounts.amountX,
      amountY: expectedMintAmounts.amountY,
      useFullPrecision: true,
    });

    // Set position ID for increasing liquidity
    (positionThatWillBeIncreased as any)["id"] = position.id;

    // Calculate remaining amounts
    let remainingX = expectedMintAmounts.amountX.sub(
      positionThatWillBeIncreased.mintAmounts.amountX
    );
    let remainingY = expectedMintAmounts.amountY.sub(
      positionThatWillBeIncreased.mintAmounts.amountY
    );

    // Zap if necessary (similar to migrate)
    // Use coinWithBalance to create input coins from user's wallet
    if (remainingX.gt(this.minZapAmounts.amountX)) {
      const totalConvertedAmount = (
        await Promise.all(
          nonPoolTokenRewards.map(async (reward) => {
            const rewardExceededThreshold =
              await this.doesRewardExceedValueThreshold(
                reward.coin.coinType,
                reward.amount
              );
            if (!rewardExceededThreshold) {
              return new BN(0);
            }

            const rewardCoinObj = coinWithBalance({
              type: reward.coin.coinType,
              balance: BigInt(reward.amount.toString()),
            });

            return this.swapPositionRewardToPoolToken(
              position,
              { coin: coinX, object: rewardCoinObj },
              {
                coin: reward.coin,
                object: rewardCoinObj,
              },
              reward.amount
            )(tx);
          })
        )
      ).reduce(
        (acc, convertedAmount) => acc.add(convertedAmount),
        new BN(0)
      );

      const coinXObj = coinWithBalance({
        type: coinX.coinType,
        balance: BigInt(remainingX.add(totalConvertedAmount).toString()),
      });
      const coinYObj = coinWithBalance({
        type: coinY.coinType,
        balance: BigInt(0),
      });

      const { zapAmount, amountOut } = await this.zap(
        positionThatWillBeIncreased,
        { coin: coinX, object: coinXObj },
        { coin: coinY, object: coinYObj },
        remainingX.add(totalConvertedAmount)
      )(tx);

      expectedMintAmounts.amountX = expectedMintAmounts.amountX
        .add(totalConvertedAmount)
        .sub(zapAmount);
      expectedMintAmounts.amountY = expectedMintAmounts.amountY.add(amountOut);
    } else if (remainingY.gt(this.minZapAmounts.amountY)) {
      const totalConvertedAmount = (
        await Promise.all(
          nonPoolTokenRewards.map(async (reward) => {
            const rewardExceededThreshold =
              await this.doesRewardExceedValueThreshold(
                reward.coin.coinType,
                reward.amount
              );
            if (!rewardExceededThreshold) {
              return new BN(0);
            }

            const rewardCoinObj = coinWithBalance({
              type: reward.coin.coinType,
              balance: BigInt(reward.amount.toString()),
            });

            return this.swapPositionRewardToPoolToken(
              position,
              { coin: coinY, object: rewardCoinObj },
              {
                coin: reward.coin,
                object: rewardCoinObj,
              },
              reward.amount
            )(tx);
          })
        )
      ).reduce(
        (acc, convertedAmount) => acc.add(convertedAmount),
        new BN(0)
      );

      const coinXObj = coinWithBalance({
        type: coinX.coinType,
        balance: BigInt(0),
      });
      const coinYObj = coinWithBalance({
        type: coinY.coinType,
        balance: BigInt(remainingY.add(totalConvertedAmount).toString()),
      });

      const { zapAmount, amountOut } = await this.zap(
        positionThatWillBeIncreased,
        { coin: coinY, object: coinYObj },
        { coin: coinX, object: coinXObj },
        remainingY.add(totalConvertedAmount)
      )(tx);

      expectedMintAmounts.amountY = expectedMintAmounts.amountY
        .add(totalConvertedAmount)
        .sub(zapAmount);
      expectedMintAmounts.amountX = expectedMintAmounts.amountX.add(amountOut);
    }

    // Increase liquidity with compounded amounts
    positionManager.increaseLiquidity(positionThatWillBeIncreased, {
      coinXIn: coinWithBalance({
        type: coinX.coinType,
        balance: BigInt(expectedMintAmounts.amountX.toString()),
      }),
      coinYIn: coinWithBalance({
        type: coinY.coinType,
        balance: BigInt(expectedMintAmounts.amountY.toString()),
      }),
      slippageTolerance: this.slippageTolerance,
      deadline: Number.MAX_SAFE_INTEGER,
    })(tx);

    // Transfer non-pool token rewards to owner
    if (nonPoolTokenRewards.length > 0) {
      refundTokensIfNecessary(
        nonPoolTokenRewards.map((reward) => ({
          objectCoin: reward.object,
          coinType: reward.coin.coinType,
        })),
        position.owner
      )(tx);
    }
  };
}
