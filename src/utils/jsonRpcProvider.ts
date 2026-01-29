import { SuiClient } from "@mysten/sui/client";

// Create Sui client instance
export const jsonRpcProvider = new SuiClient({
  url: process.env.JSON_RPC_ENDPOINT || "https://fullnode.mainnet.sui.io:443",
});

export default jsonRpcProvider;
