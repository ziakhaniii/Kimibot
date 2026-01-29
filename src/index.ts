import { config } from "dotenv";
import { Worker } from "./Worker";
import { Percent } from "./types";
import { BPS } from "./constants";
import { removeTrailingZeros } from "./utils/stringUtils";
import { getLogger } from "./utils/Logger";

const logger = getLogger(module);

// Load environment variables
config();

/**
 * Validate required environment variables
 */
function validateConfig(): void {
  const required = [
    "TARGET_POOL",
    "PRIVATE_KEY",
    "BPRICE_PERCENT",
    "TPRICE_PERCENT",
    "SLIPPAGE_TOLERANCE",
  ];

  const missing = required.filter((key) => !process.env[key]);

  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

/**
 * Main function
 */
async function main() {
  try {
    validateConfig();

    // Parse configuration
    const workerOptions = {
      poolId: process.env.TARGET_POOL!,
      bPricePercent: new Percent(
        Number(process.env.BPRICE_PERCENT),
        BPS
      ),
      tPricePercent: new Percent(
        Number(process.env.TPRICE_PERCENT),
        BPS
      ),
      slippageTolerance: new Percent(
        Number(process.env.SLIPPAGE_TOLERANCE),
        BPS
      ),
      priceImpactPercentThreshold: process.env.PRICE_IMPACT_PERCENT_THRESHOLD
        ? new Percent(Number(process.env.PRICE_IMPACT_PERCENT_THRESHOLD), BPS)
        : undefined,
      minZapAmount: {
        amountX: Number(process.env.MIN_ZAP_AMOUNT_X ?? 10000),
        amountY: Number(process.env.MIN_ZAP_AMOUNT_Y ?? 10000),
      },
      multiplier: Number(process.env.MULTIPLIER ?? 1),
      rewardThresholdUsd: process.env.REWARD_THRESHOLD_USD
        ? Number(process.env.REWARD_THRESHOLD_USD)
        : 1,
      compoundRewardsScheduleMs: Number(
        process.env.COMPOUND_REWARDS_SCHEDULE_MS ?? 3600000
      ),
      trackingVolumeAddress: process.env.TRACKING_VOLUME_ADDRESS,
    };

    const privateKey = process.env.PRIVATE_KEY!;

    // Log configuration
    logger.info("Starting Cetus Rebalancer Bot");
    logger.info(
      `Configuration: ${JSON.stringify({
        poolId: workerOptions.poolId,
        bPricePercent:
          removeTrailingZeros(
            workerOptions.bPricePercent.toFixed(4, {
              decimalSeparator: ".",
              groupSeparator: "",
            })
          ) + "%",
        tPricePercent:
          removeTrailingZeros(
            workerOptions.tPricePercent.toFixed(4, {
              decimalSeparator: ".",
              groupSeparator: "",
            })
          ) + "%",
        slippageTolerance:
          removeTrailingZeros(
            workerOptions.slippageTolerance.toFixed(2, {
              decimalSeparator: ".",
              groupSeparator: "",
            })
          ) + "%",
        priceImpactPercentThreshold: workerOptions.priceImpactPercentThreshold
          ? removeTrailingZeros(
              workerOptions.priceImpactPercentThreshold.toFixed(2, {
                decimalSeparator: ".",
                groupSeparator: "",
              })
            ) + "%"
          : "disabled",
        multiplier: workerOptions.multiplier,
        rewardThresholdUsd: workerOptions.rewardThresholdUsd,
        compoundRewardsScheduleMs: workerOptions.compoundRewardsScheduleMs,
      })}`
    );

    // Create and start worker
    const worker = new Worker(workerOptions, privateKey);

    // Handle graceful shutdown
    process.on("SIGINT", () => {
      logger.info("Received SIGINT, shutting down...");
      worker.stop();
      process.exit(0);
    });

    process.on("SIGTERM", () => {
      logger.info("Received SIGTERM, shutting down...");
      worker.stop();
      process.exit(0);
    });

    worker.start();
  } catch (error) {
    logger.error("Failed to start bot:", error);
    process.exit(1);
  }
}

// Run main
main();
