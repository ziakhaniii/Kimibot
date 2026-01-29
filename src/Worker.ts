import { decodeSuiPrivateKey } from "@mysten/sui/cryptography";
import { Ed25519Keypair } from "@mysten/sui/keypairs/ed25519";
import { Transaction } from "@mysten/sui/transactions";
import BN from "bn.js";
import invariant from "tiny-invariant";

import { Position, Pool, CetusPositionProvider, IPositionProvider } from "./entities";
import { jsonRpcProvider } from "./utils/jsonRpcProvider";
import { closestActiveRange, isOutOfRange } from "./utils/poolHelper";
import { PositionManager } from "./PositionManager";
import { PriceRange } from "./utils/PriceRange";
import { CachingSuiTransactionExecutor } from "./sui-tx-execution/CachingSuiTransactionExecutor";
import { CETUS_POSITION_OBJECT_TYPE } from "./constants";
import { Percent } from "./types";
import { getLogger } from "./utils/Logger";
import { sleep } from "./utils/stringUtils";

const logger = getLogger(module);

export type WorkerOptions = {
  poolId: string;
  bPricePercent: Percent;
  tPricePercent: Percent;
  slippageTolerance: Percent;
  priceImpactPercentThreshold?: Percent;
  minZapAmount: { amountX: BigInt | number; amountY: BigInt | number };
  multiplier: number;
  rewardThresholdUsd: number;
  compoundRewardsScheduleMs: number;
  trackingVolumeAddress?: string;
};

/**
 * Worker that monitors and rebalances CLMM positions
 */
export class Worker {
  private isStarted = false;
  private nextTickTimer = 5000; // 5 seconds between checks
  private processingTimeout = 300000; // 5 minute timeout
  private lastCompoundRewardAt: number;

  private poolId: string;
  private signer: Ed25519Keypair;
  private bPricePercent: Percent;
  private tPricePercent: Percent;
  private positionManager: PositionManager;
  private multiplier: number;
  private compoundRewardsScheduleMs: number;
  private txExecutor: CachingSuiTransactionExecutor;

  private position: Position;
  private positionProvider: IPositionProvider;

  constructor(options: WorkerOptions, privateKey: string) {
    this.poolId = options.poolId;
    this.signer = Ed25519Keypair.fromSecretKey(
      decodeSuiPrivateKey(privateKey).secretKey
    );
    this.bPricePercent = options.bPricePercent;
    this.tPricePercent = options.tPricePercent;
    this.positionManager = new PositionManager({
      slippageTolerance: options.slippageTolerance,
      priceImpactPercentThreshold: options.priceImpactPercentThreshold,
      minZapAmounts: {
        amountX: new BN(options.minZapAmount.amountX.toString()),
        amountY: new BN(options.minZapAmount.amountY.toString()),
      },
      rewardThresholdUsd: !isNaN(options.rewardThresholdUsd)
        ? new BN(options.rewardThresholdUsd)
        : undefined,
      trackingVolumeAddress: options.trackingVolumeAddress,
    });
    this.multiplier = options.multiplier;
    this.compoundRewardsScheduleMs = options.compoundRewardsScheduleMs;
    this.txExecutor = new CachingSuiTransactionExecutor({
      client: jsonRpcProvider,
    });
    this.positionProvider = new CetusPositionProvider();
  }

  /**
   * Start the worker
   */
  public start(): void {
    if (this.isStarted) return;
    this.isStarted = true;
    this.lastCompoundRewardAt = Date.now();
    
    logger.info("Starting Cetus rebalancer worker...");
    this.onTick();
  }

  /**
   * Stop the worker
   */
  public stop(): void {
    this.isStarted = false;
    logger.info("Stopping worker...");
  }

  /**
   * Main tick handler
   */
  private onTick(): void {
    if (!this.isStarted) return;

    const timer = setTimeout(() => {
      logger.error("Worker timeout, restarting...");
      process.exit(1);
    }, this.processingTimeout);

    this.doProcess()
      .then(() => {
        clearTimeout(timer);
        if (this.isStarted) {
          setTimeout(() => this.onTick(), this.nextTickTimer);
        }
      })
      .catch((err) => {
        clearTimeout(timer);
        logger.error("Worker error:", err);
        if (this.isStarted) {
          setTimeout(() => this.onTick(), this.nextTickTimer);
        }
      });
  }

  /**
   * Main processing loop
   */
  private async doProcess() {
    await this.synchronize();

    logger.info(
      `Tracking position: ${JSON.stringify({
        id: this.position.id,
        tickLower: this.position.tickLower,
        tickUpper: this.position.tickUpper,
        liquidity: this.position.liquidity.toString(),
        isInRange: this.position.isInRange,
      })}`
    );

    await this.rebalanceIfNecessary();
    await this.compoundIfNecessary();
  }

  /**
   * Synchronize position data
   */
  private async synchronize() {
    if (!this.position) {
      logger.info(`Fetching initial position for pool ${this.poolId}`);
      this.position = await this.positionProvider.getLargestPosition(
        this.signer.toSuiAddress(),
        this.poolId
      );
    } else {
      this.position = await this.positionProvider.getPositionById(
        this.position.id
      );
    }
  }

  /**
   * Rebalance position if price is out of range
   */
  private async rebalanceIfNecessary() {
    const pool = this.position.pool;
    const activeTicks = closestActiveRange(pool, this.multiplier);
    const activePriceRange = new PriceRange(
      activeTicks[0],
      activeTicks[1],
      this.bPricePercent,
      this.tPricePercent
    );

    let [targetTickLower, targetTickUpper] = isOutOfRange(
      this.position,
      this.multiplier
    )
      ? [activeTicks[0], activeTicks[1]]
      : [this.position.tickLower, this.position.tickUpper];

    const currentSqrtPriceX64 = new BN(pool.sqrtPriceX64.toString());

    // Adjust range based on price position
    if (currentSqrtPriceX64.lt(activePriceRange.bPriceLower)) {
      targetTickLower = activeTicks[0] - pool.tickSpacing;
      targetTickUpper = activeTicks[1];
    } else if (currentSqrtPriceX64.gt(activePriceRange.bPriceUpper)) {
      targetTickLower = activeTicks[0];
      targetTickUpper = activeTicks[1] + pool.tickSpacing;
    }

    // Check if rebalance is needed
    if (
      targetTickLower !== this.position.tickLower ||
      targetTickUpper !== this.position.tickUpper
    ) {
      logger.info(
        `Rebalancing needed: current ticks [${this.position.tickLower}, ${this.position.tickUpper}] -> target ticks [${targetTickLower}, ${targetTickUpper}]`
      );

      const newPositionId = await this.executeRebalance(
        this.position,
        targetTickLower,
        targetTickUpper
      );

      this.lastCompoundRewardAt = Date.now();

      if (newPositionId) {
        await sleep(5000); // Wait for position to be created
        this.position = await this.positionProvider.getPositionById(
          newPositionId
        );
        logger.info(`Rebalanced to new position: ${newPositionId}`);
      }
    } else {
      logger.debug("No rebalance needed - position in optimal range");
    }
  }

  /**
   * Compound rewards if schedule is met
   */
  private async compoundIfNecessary() {
    const pool = this.position.pool;

    // Don't compound if price is in range (let fees accumulate)
    if (
      pool.tickCurrent >= this.position.tickLower &&
      pool.tickCurrent <= this.position.tickUpper
    ) {
      logger.debug("Skipping compound: price still in range");
      return;
    }

    const elapsedTimeMs = Date.now() - this.lastCompoundRewardAt;

    if (
      !isNaN(this.compoundRewardsScheduleMs) &&
      elapsedTimeMs > this.compoundRewardsScheduleMs
    ) {
      logger.info("Compounding rewards...");
      await this.executeCompound(this.position);
      this.lastCompoundRewardAt = Date.now();
    }
  }

  /**
   * Execute rebalance transaction
   */
  private async executeRebalance(
    position: Position,
    tickLower: number,
    tickUpper: number
  ): Promise<string | undefined> {
    const tx = new Transaction();
    
    await this.positionManager.migrate(position, tickLower, tickUpper)(tx);

    logger.info("Executing rebalance transaction...");

    const res = await jsonRpcProvider.signAndExecuteTransaction({
      transaction: tx,
      signer: this.signer,
      options: { showEffects: true, showObjectChanges: true },
    });

    invariant(res.effects?.status?.status === "success", "Rebalance transaction failed");

    logger.info(`Rebalance successful: ${res.digest}`);

    // Find new position ID
    const newPositionId = res.objectChanges?.find(
      (o) =>
        o.type === "created" && o.objectType === CETUS_POSITION_OBJECT_TYPE
    )?.["objectId"];

    return newPositionId;
  }

  /**
   * Execute compound transaction
   */
  private async executeCompound(position: Position) {
    const tx = new Transaction();
    
    await this.positionManager.compound(position)(tx);

    logger.info("Executing compound transaction...");

    const res = await jsonRpcProvider.signAndExecuteTransaction({
      transaction: tx,
      signer: this.signer,
      options: { showEffects: true },
    });

    invariant(res.effects?.status?.status === "success", "Compound transaction failed");

    logger.info(`Compound successful: ${res.digest}`);
  }
}
